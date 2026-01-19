'use client';

import { Activity, Grid, Layers, Maximize, Square, Upload, Video, Zap } from 'lucide-react';
import React from 'react';

import { AppSettings } from '../../../types';
import styles from '../styles/ControlPanel.module.css';

interface ControlPanelProps {
  settings: AppSettings;
  onSettingsChange: (settings: AppSettings) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isRecording: boolean;
  toggleRecording: () => void;
  hasModel: boolean;
  recordingProgress: number;
}

const ControlPanel: React.FC<ControlPanelProps> = ({
  settings,
  onSettingsChange,
  onFileChange,
  isRecording,
  toggleRecording,
  hasModel,
  recordingProgress,
}) => {
  const handleChange = (key: keyof AppSettings, value: number | string) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  return (
    <div
      className={`card ${styles.panel}`}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Layers size={18} /> Voxel Assembler
        </h2>
        <span className={styles.version}>v1.2</span>
      </div>

      {/* Style Tabs */}
      <div className={styles.section}>
        <div className={styles.tabContainer}>
          <button
            onClick={() => handleChange('visualStyle', 'classic')}
            className={`${styles.tabButton} ${settings.visualStyle === 'classic' ? styles.activeTab : styles.inactiveTab}`}
          >
            Classic Voxel
          </button>
          <button
            onClick={() => handleChange('visualStyle', 'point-transition')}
            className={`${styles.tabButton} ${settings.visualStyle === 'point-transition' ? styles.activeTab : styles.inactiveTab}`}
          >
            Point Transition
          </button>
          <button
            onClick={() => handleChange('visualStyle', 'flow')}
            className={`${styles.tabButton} ${settings.visualStyle === 'flow' ? styles.activeTab : styles.inactiveTab}`}
          >
            Flow
          </button>
        </div>
      </div>

      {/* File Input */}
      <div className={styles.section}>
        <span className={styles.label}>Source Model</span>
        <label className={styles.fileInputLabel}>
          <Upload size={16} />
          <span>{hasModel ? 'Change GLB File' : 'Upload GLB / GLTF'}</span>
          <input
            type='file'
            accept='.glb,.gltf'
            className='hidden'
            onChange={onFileChange}
            disabled={isRecording}
          />
        </label>
      </div>

      {/* Sliders */}
      <div className={styles.section}>
        {/* Count */}
        <div className={styles.section}>
          <div className={styles.row}>
            <span className={styles.label}>
              <Maximize size={12} /> Max Voxels
            </span>
            <span className={styles.value}>{settings.particleCount}</span>
          </div>
          <input
            type='range'
            min='1000'
            max='30000'
            step='1000'
            value={settings.particleCount}
            onChange={(e) => handleChange('particleCount', parseInt(e.target.value))}
            className={styles.slider}
          />
        </div>

        {/* Size */}
        <div className={styles.section}>
          <div className={styles.row}>
            <span className={styles.label}>
              <Grid size={12} /> Grid Size
            </span>
            <span className={styles.value}>{settings.particleSize.toFixed(2)}</span>
          </div>
          <input
            type='range'
            min='0.02'
            max='0.3'
            step='0.01'
            value={settings.particleSize}
            onChange={(e) => handleChange('particleSize', parseFloat(e.target.value))}
            className={styles.slider}
          />
        </div>

        {/* Speed */}
        <div className={styles.section}>
          <div className={styles.row}>
            <span className={styles.label}>
              <Activity size={12} /> Build Speed
            </span>
            <span className={styles.value}>{settings.scanSpeed.toFixed(1)}x</span>
          </div>
          <input
            type='range'
            min='0.1'
            max='5'
            step='0.1'
            value={settings.scanSpeed}
            onChange={(e) => handleChange('scanSpeed', parseFloat(e.target.value))}
            className={styles.slider}
          />
        </div>

        {/* Color */}
        <div className={styles.section}>
          <div className={styles.row}>
            <span className={styles.label}>
              <Zap size={12} /> Color
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type='color'
              value={settings.scanColor}
              onChange={(e) => handleChange('scanColor', e.target.value)}
              className={styles.colorInput}
            />
            <span className={`${styles.value} self-center`}>{settings.scanColor}</span>
          </div>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.row}>
          <span className={styles.label}>
            <Video size={12} /> Format
          </span>
        </div>
        <div className={styles.tabContainer}>
          <button
            onClick={() => handleChange('recordingFormat', 'webm')}
            className={`${styles.tabButton} ${settings.recordingFormat === 'webm' ? styles.activeTab : styles.inactiveTab}`}
          >
            WebM
          </button>
          <button
            onClick={() => handleChange('recordingFormat', 'hevc')}
            className={`${styles.tabButton} ${settings.recordingFormat === 'hevc' ? styles.activeTab : styles.inactiveTab}`}
          >
            HEVC (iOS)
          </button>
        </div>
      </div>

      <div className={styles.separator}></div>

      {/* Action Buttons */}
      <div className={styles.section}>
        <button
          onClick={toggleRecording}
          disabled={!hasModel}
          className={`${isRecording ? 'btn-primary' : 'btn-outline'} ${styles.actionButton}`}
          style={{ opacity: !hasModel ? 0.5 : 1, cursor: !hasModel ? 'not-allowed' : 'pointer' }}
        >
          {isRecording ? (
            <>
              <Square size={18} fill='currentColor' /> Stop Recording
            </>
          ) : (
            <>
              <Video size={18} /> Start Recording (WebM)
            </>
          )}
        </button>

        {isRecording && (
          <div className={styles.section}>
            <div className={styles.row}>
              <span className={styles.label}>Building...</span>
              <span className={styles.value}>{Math.round(recordingProgress * 100)}%</span>
            </div>
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${recordingProgress * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Info */}
      {!isRecording && hasModel && (
        <div className={styles.recordingInfo}>
          Output: {settings.recordingFormat === 'hevc' ? 'HEVC (H.265)' : 'WebM'} with Alpha Channel
          @ 60fps
        </div>
      )}
    </div>
  );
};

export default ControlPanel;
