'use client';

import dynamic from 'next/dynamic';
import React, { useState } from 'react';

import ControlPanel from '../features/controls/components/ControlPanel';

const VoxelStage = dynamic(() => import('../features/voxel-engine/components/VoxelStage'), {
  ssr: false,
  loading: () => (
    <div className='absolute inset-0 flex items-center justify-center bg-white/50 backdrop-blur-sm z-40'>
      <div className='text-center'>
        <div className='w-16 h-16 border-4 border-black border-t-transparent rounded-full animate-spin mx-auto mb-4'></div>
        <p className='uppercase tracking-widest text-xs font-bold'>Initializing Engine...</p>
      </div>
    </div>
  ),
});
import { ASSETS } from '../config/assets';
import { DEFAULT_SETTINGS } from '../config/constants';
import { AppSettings } from '../types';

export default function Home() {
  const [fileUrl, setFileUrl] = useState<string | null>(ASSETS.leatherJacket);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingProgress, setRecordingProgress] = useState(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const url = URL.createObjectURL(e.target.files[0]);
      setFileUrl(url);
    }
  };

  const toggleRecording = () => {
    if (!fileUrl) return;
    setIsRecording(!isRecording);
  };

  return (
    <main className='relative w-full h-screen bg-(--bg-background) overflow-hidden'>
      {/* 3D Canvas Area - Full Screen Content */}
      <div className='absolute inset-0 z-0'>
        <VoxelStage
          fileUrl={fileUrl}
          settings={settings}
          isRecording={isRecording}
          onRecordingProgress={setRecordingProgress}
          onRecordingComplete={() => {
            setIsRecording(false);
            setRecordingProgress(0);
          }}
        />

        {/* Empty State / Instruction Overlay in Canvas Area */}
        {!fileUrl && (
          <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
            <div className='text-center card shadow-none bg-white border-2 border-black p-8 pointer-events-auto'>
              <h1 className='text-3xl font-bold mb-2 uppercase tracking-tighter'>VoxelGen</h1>
              <p className='uppercase tracking-widest text-xs font-bold'>Upload .GLB to Start</p>
            </div>
          </div>
        )}
      </div>

      <div className='absolute top-4 left-4 w-80 max-h-[calc(100vh-2rem)] flex flex-col z-20'>
        <div className='bg-(--bg-surface) backdrop-blur-sm border border-(--border-secondary) rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-full'>
          <div className='overflow-y-auto p-4 custom-scrollbar'>
            <ControlPanel
              settings={settings}
              onSettingsChange={setSettings}
              onFileChange={handleFileChange}
              isRecording={isRecording}
              toggleRecording={toggleRecording}
              hasModel={!!fileUrl}
              recordingProgress={recordingProgress}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
