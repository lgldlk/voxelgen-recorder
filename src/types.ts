export interface AppSettings {
  particleCount: number;
  particleSize: number;
  scanSpeed: number;
  scanColor: string;
  bloomStrength: number;
  visualStyle: 'classic' | 'point-transition' | 'flow';
  recordingFormat: 'webm' | 'hevc';
}

export interface RecorderState {
  isRecording: boolean;
  progress: number; // 0 to 1
  frameCount: number;
}
