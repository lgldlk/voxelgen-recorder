# VoxelGen Recorder

VoxelGen Recorder is a browser-based tool designed to voxelize 3D models (GLB format) and record high-quality videos of the results. Built with modern web technologies, it offers a seamless interface for manipulating voxel settings and capturing the output.

## Features

- **3D Model Import**: Easily upload and view `.glb` models.
- **Voxelization Engine**: Transform standard 3D meshes into voxel representations.
- **Video Recording**: Record your voxelized scenes, supporting transparent WebM/HEVC output.
- **Real-time Controls**: Adjust settings dynamically via an intuitive control panel.
- **Modern UI**: Clean, responsive interface built with Tailwind CSS.

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) (App Router)
- **UI Library**: [React 19](https://react.dev/)
- **3D Graphics**: [Three.js](https://threejs.org/) & [React Three Fiber](https://docs.pmnd.rs/react-three-fiber)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Video Processing**: `mp4-muxer`
- **Language**: TypeScript

## Getting Started

### Prerequisites

Ensure you have Node.js installed on your machine.

### Installation

1. Clone the repository:

   ```bash
   git clone <repository-url>
   cd voxelgen-recorder
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

## Usage

### Development

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to use the application.

### Build

To build the application for production:

```bash
npm run build
```

### Start Production Server

```bash
npm start
```

## Project Structure

```
├── src/
│   ├── app/            # Next.js App Router pages
│   ├── components/     # Shared UI components
│   ├── features/       # Feature-based modules (controls, voxel-engine)
│   ├── config/         # Constants and asset configurations
│   └── types.ts        # TypeScript definitions
├── public/             # Static assets (draco decoders, models)
└── ...config files     # Tooling configuration (Tailwind, ESLint, etc.)
```

## Scripts

- `npm run dev`: Runs the app in development mode.
- `npm run build`: Builds the app for production.
- `npm start`: Starts the production server.
- `npm run prepare`: Sets up Husky for git hooks.

## License

[MIT](LICENSE)
