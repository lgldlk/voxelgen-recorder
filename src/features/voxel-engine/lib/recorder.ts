export class WebMRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stream: MediaStream | null = null;

  constructor() {
    this.chunks = [];
  }

  async start(canvas: HTMLCanvasElement, fps: number) {
    this.chunks = [];

    // Capture stream at designated FPS
    this.stream = canvas.captureStream(fps);

    // Prefer VP9 for transparency, fallback to default if unavailable
    const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

    let selectedMimeType = '';
    for (const type of mimeTypes) {
      if (MediaRecorder.isTypeSupported(type)) {
        selectedMimeType = type;
        break;
      }
    }

    if (!selectedMimeType) {
      throw new Error('No supported WebM mime type found');
    }

    console.log(`WebMRecorder: Using mimeType: ${selectedMimeType}`);

    this.mediaRecorder = new MediaRecorder(this.stream, {
      mimeType: selectedMimeType,
      videoBitsPerSecond: 10_000_000, // 10 Mbps
    });

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    this.mediaRecorder.start();
    console.log('WebMRecorder: Started');
  }

  // capture is no-op in MediaRecorder as it pulls from stream automatically
  // kept for interface compatibility if needed, or can be removed
  capture() {}

  async finalize(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject(new Error('Recorder not started'));
        return;
      }

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.mediaRecorder?.mimeType || 'video/webm' });
        console.log(`WebMRecorder: Finalized. Total size: ${blob.size}`);

        // Stop all tracks to release camera/canvas
        if (this.stream) {
          this.stream.getTracks().forEach((track) => track.stop());
        }

        resolve(blob);
      };

      if (this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop();
      } else {
        // If already stopped, manual trigger
        this.mediaRecorder.onstop(new Event('stop'));
      }
    });
  }
}
