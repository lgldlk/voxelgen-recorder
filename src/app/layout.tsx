import '../styles/globals.css';

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'VoxelGen Recorder | High-Performance Voxel Animation',
  description:
    'Record stunning voxel assembly animations from GLB models. Features HEVC with Alpha support for iOS and professional WebM recording.',
  keywords: ['voxel', 'threejs', 'animation', 'recorder', 'frontend', 'creative coding'],
  openGraph: {
    title: 'VoxelGen Recorder',
    description: 'Professional voxel animation recording tool',
    siteName: 'VoxelGen',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VoxelGen Recorder',
    description: 'Convert GLB to Voxel Animations',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang='en'>
      <body className='antialiased'>{children}</body>
    </html>
  );
}
