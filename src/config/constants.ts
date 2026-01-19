import { AppSettings } from '../types';

export const RECORDING_FPS = 60;
export const RECORDING_DURATION_FRAMES = 300; // 5 seconds at 60fps

export const DEFAULT_SETTINGS: AppSettings = {
  particleCount: 50000,
  particleSize: 0.04,
  scanSpeed: 2.0,
  scanColor: '#ffffff', // White for better lighting interaction
  bloomStrength: 0.5,
  visualStyle: 'classic',
  recordingFormat: 'webm',
};
