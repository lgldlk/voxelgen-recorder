import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export class HEVCRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private width = 0;
  private height = 0;
  private fps = 30; // Default, updated in start

  constructor() {}

  async start(canvas: HTMLCanvasElement, fps: number) {
    this.width = canvas.width;
    this.height = canvas.height;
    this.fps = fps;
    this.chunks = [];

    // Stage 1: Record as WebM (VP9 is preferred for alpha)
    const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

    let selectedMimeType = '';
    for (const type of mimeTypes) {
      if (MediaRecorder.isTypeSupported(type)) {
        selectedMimeType = type;
        break;
      }
    }

    if (!selectedMimeType) {
      throw new Error(
        'WebM recording not supported. Cannot preserve transparency for HEVC transcode.',
      );
    }

    const stream = canvas.captureStream(fps);
    this.mediaRecorder = new MediaRecorder(stream, {
      mimeType: selectedMimeType,
      videoBitsPerSecond: 25_000_000, // High bitrate for source preservation
    });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    this.mediaRecorder.start();
    console.log(`HEVCRecorder: Started (Stage 1: WebM ${selectedMimeType})`);
  }

  async finalize(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('Recorder not started'));
        return;
      }

      this.mediaRecorder.onstop = async () => {
        try {
          const webmBlob = new Blob(this.chunks, {
            type: this.mediaRecorder?.mimeType || 'video/webm',
          });
          console.log(
            `HEVCRecorder: Source WebM captured (${webmBlob.size} bytes). Starting transcode to HEVC...`,
          );

          const hevcBlob = await this.transcodeToHEVC(webmBlob);
          console.log(`HEVCRecorder: Transcoding complete (${hevcBlob.size} bytes).`);

          resolve(hevcBlob);
        } catch (error) {
          console.error('HEVCRecorder: Transcoding failed', error);
          reject(error);
        }
      };

      if (this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      } else {
        // If already stopped, manual trigger
        this.mediaRecorder.onstop(new Event('stop'));
      }
    });
  }

  private async transcodeToHEVC(sourceBlob: Blob): Promise<Blob> {
    const videoUrl = URL.createObjectURL(sourceBlob);
    const video = document.createElement('video');
    video.src = videoUrl;
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous'; // Good practice

    // Wait for metadata
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = (e) => reject(e);
    });

    // Determine Supported HEVC Config
    const codecs = [
      // hvc1 variants (Parameter sets in bitstream - preferred by Apple)
      'hvc1.1.6.L153.B0', // Main Profile, Level 5.1, High Tier
      'hvc1.1.6.L123.B0', // Main Profile, Level 4.1, High Tier
      'hvc1.1.6.L153.00', // Main Profile, Level 5.1, Main Tier
      'hvc1.1.6.L123.00', // Main Profile, Level 4.1, Main Tier
      'hvc1.2.4.L153.B0', // Main 10 Profile, Level 5.1, High Tier
      'hvc1.2.4.L123.B0', // Main 10 Profile, Level 4.1, High Tier
      'hvc1.1.6.L93.B0', // Main Profile, Level 3.1
      'hvc1.1.6.L90.B0', // Main Profile, Level 3.0

      // hev1 variants (Parameter sets in sample entry - alternative)
      'hev1.1.6.L153.B0',
      'hev1.1.6.L123.B0',
      'hev1.1.6.L153.00',
      'hev1.1.6.L123.00',
      'hev1.2.4.L153.B0',
      'hev1.2.4.L123.B0',
      'hev1.1.6.L93.B0',
      'hev1.1.6.L90.B0',
    ];

    let supportedConfig: VideoEncoderConfig | null = null;

    for (const codec of codecs) {
      const config: VideoEncoderConfig = {
        codec,
        width: this.width,
        height: this.height,
        bitrate: 10_000_000,
        framerate: this.fps,
        alpha: 'keep', // Key for transparency
      };

      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          supportedConfig = config;
          console.log(`HEVCRecorder: Found supported HEVC w/ Alpha codec: ${codec}`);
          break;
        }
      } catch {
        // Continue
      }
    }

    if (!supportedConfig) {
      // Fallback: No alpha
      console.warn('HEVCRecorder: HEVC with Alpha not supported, falling back to opaque.');
      supportedConfig = {
        codec: 'hvc1.1.6.L153.B0',
        width: this.width,
        height: this.height,
        bitrate: 10_000_000,
        framerate: this.fps,
      };
    }

    // Initialize Muxer
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        codec: 'hevc' as any,
        width: this.width,
        height: this.height,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    // Initialize Encoder
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => console.error('VideoEncoder error:', e),
    });

    encoder.configure(supportedConfig);

    // Play video and capture frames
    return new Promise<Blob>((resolve, reject) => {
      const startProcessing = async () => {
        let frameCount = 0;

        const processFrame = async () => {
          try {
            if (video.ended) {
              // Cleanup
              await encoder.flush();
              encoder.close();
              muxer.finalize();
              URL.revokeObjectURL(videoUrl);

              const buffer = muxer.target.buffer;
              resolve(new Blob([buffer], { type: 'video/mp4' }));
              return;
            }

            // Create VideoFrame from video element
            const frame = new VideoFrame(video);

            // Encode
            if (encoder.state === 'configured') {
              // Force keyframe every 2 seconds
              const keyFrame = frameCount % (this.fps * 2) === 0;
              encoder.encode(frame, { keyFrame });
            }

            frame.close();
            frameCount++;

            // Next frame
            if (!video.ended) {
              video.requestVideoFrameCallback(processFrame);
            }
          } catch (err) {
            reject(err);
          }
        };

        video.requestVideoFrameCallback(processFrame);
        try {
          await video.play();
        } catch (err) {
          reject(new Error('Failed to play hidden video for transcoding: ' + err));
        }
      };

      startProcessing().catch(reject);
    });
  }
}
