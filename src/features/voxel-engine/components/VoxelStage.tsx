'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { DRACOLoader, GLTFLoader, OrbitControls, RoomEnvironment } from 'three-stdlib';

import DotLoading from '../../../components/ui/DotLoading';
import { RECORDING_DURATION_FRAMES, RECORDING_FPS } from '../../../config/constants';
import { AppSettings } from '../../../types';
import { getEffectConfig } from '../config/effects';
import { HEVCRecorder } from '../lib/hevc-recorder';
import { WebMRecorder } from '../lib/recorder';
import { voxelizeModel } from '../lib/voxelizer';

interface VoxelStageProps {
  fileUrl: string | null;
  settings: AppSettings;
  isRecording: boolean;
  onRecordingProgress: (progress: number) => void;
  onRecordingComplete: () => void;
}

const VoxelStage: React.FC<VoxelStageProps> = ({
  fileUrl,
  settings,
  isRecording,
  onRecordingProgress,
  onRecordingComplete,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const pointsRef = useRef<THREE.Points | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const recorderRef = useRef<WebMRecorder | HEVCRecorder | null>(null);

  // Animation state Refs
  const requestRef = useRef<number>(0);
  const timeRef = useRef<number>(0);
  const recordingStartTimeRef = useRef<number>(0);
  const dummyRef = useRef<THREE.Object3D>(new THREE.Object3D());

  // Data storage Refs
  const particlesDataRef = useRef<{ y: number; normalizedY: number; noise: number }[]>([]);
  const currentScalesRef = useRef<Float32Array | null>(null);
  const originalPositionsRef = useRef<Float32Array | null>(null);

  // Sync Props to Refs to use them inside the persistent animation loop
  const isRecordingRef = useRef(isRecording);
  const settingsRef = useRef(settings);
  const onRecordingProgressRef = useRef(onRecordingProgress);
  const onRecordingCompleteRef = useRef(onRecordingComplete);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    onRecordingProgressRef.current = onRecordingProgress;
  }, [onRecordingProgress]);
  useEffect(() => {
    onRecordingCompleteRef.current = onRecordingComplete;
  }, [onRecordingComplete]);

  // Helper functions defined before effects
  const cleanupMesh = React.useCallback(() => {
    if (sceneRef.current) {
      if (meshRef.current) {
        sceneRef.current.remove(meshRef.current);
        meshRef.current.geometry.dispose();
        if ((meshRef.current.material as THREE.Material).dispose)
          (meshRef.current.material as THREE.Material).dispose();
        meshRef.current = null;
      }

      if (pointsRef.current) {
        sceneRef.current.remove(pointsRef.current);
        pointsRef.current.geometry.dispose();
        if ((pointsRef.current.material as THREE.Material).dispose)
          (pointsRef.current.material as THREE.Material).dispose();
        pointsRef.current = null;
      }
    }
  }, []);

  const handleVoxelize = React.useCallback(
    (sceneRoot: THREE.Group) => {
      if (!sceneRef.current) return;

      cleanupMesh();

      const data = voxelizeModel(sceneRoot, settings);
      if (!data) {
        console.warn(
          'Voxelization failed (null data returned). Check model attributes or console errors.',
        );
        return;
      }

      const { mesh, particlesData, positions, currentScales, pointsMesh } = data;

      // Logic: If Effect Config provides shaders, use Points with ShaderMaterial
      // Otherwise use Standard Cubes (Classic)

      const config = getEffectConfig(settings.visualStyle);

      if (config.vertexShader && config.fragmentShader && pointsMesh) {
        // Replace material with ShaderMaterial for performance and custom animation
        pointsMesh.material = new THREE.ShaderMaterial({
          uniforms: config.getUniforms ? config.getUniforms(settings) : {},
          vertexShader: config.vertexShader,
          fragmentShader: config.fragmentShader,
          transparent: config.transparent,
          depthWrite: config.depthWrite,
          blending: config.blending,
        });

        sceneRef.current.add(pointsMesh);
        pointsRef.current = pointsMesh;

        // Do NOT add mesh (cubes)
        meshRef.current = null; // Ensure we don't try to animate it
      } else {
        // Standard Cube Logic
        sceneRef.current.add(mesh);
        meshRef.current = mesh;

        // Allow points as secondary overlay if needed, but usually not for 'voxel' style
        if (pointsMesh && config.id !== 'classic') {
          // Changed check slightly
          sceneRef.current.add(pointsMesh);
          pointsRef.current = pointsMesh;
        }
      }

      particlesDataRef.current = particlesData;
      originalPositionsRef.current = positions;
      currentScalesRef.current = currentScales;

      // Reset animation time when new voxel data is ready and displayed
      timeRef.current = 0;
    },
    [settings, cleanupMesh],
  );

  // Initialize Three.js
  useEffect(() => {
    if (!containerRef.current) return;

    // Clear any existing children to prevent duplicate canvases
    while (containerRef.current.firstChild) {
      containerRef.current.removeChild(containerRef.current.firstChild);
    }

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(window.devicePixelRatio);

    // Ensure even dimensions for video encoding stability
    const width = window.innerWidth - (window.innerWidth % 2);
    const height = window.innerHeight - (window.innerHeight % 2);
    renderer.setSize(width, height);

    // Requested Dark Gray Background
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.5; // Boost exposure to make white look white
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';

    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(5, 4, 8);
    cameraRef.current = camera;

    // --- STAGE LIGHTING SETUP ---
    // 1. Environment (IBL) & Base
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const roomEnvironment = new (RoomEnvironment as any)();
    scene.environment = pmremGenerator.fromScene(roomEnvironment).texture;
    // roomEnvironment.dispose(); // Keep if we want to reuse logic, or dispose if static. Sticking to simple setup.

    // 2. Main Key Light (Spotlight) - Warmer, bright sun-like
    const keyLight = new THREE.SpotLight(0xffffee, 2.0); // Reduced intensity slightly due to IBL
    keyLight.position.set(10, 20, 10); // Moved closer for better shadow angle
    keyLight.angle = Math.PI / 6;
    keyLight.penumbra = 0.5;
    keyLight.decay = 2;
    keyLight.distance = 200;

    // Shadow properties
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 4096; // Higher resolution shadows
    keyLight.shadow.mapSize.height = 4096;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 200;
    keyLight.shadow.bias = -0.0001; // Adjusted bias
    keyLight.shadow.radius = 4; // Softer shadows (PCFSoftShadowMap)
    scene.add(keyLight);

    // 3. Rim/Back Light - Cool blueish to separate from background
    const rimLight = new THREE.SpotLight(0xddeeff, 4.0);
    rimLight.position.set(-15, 10, -15);
    rimLight.lookAt(0, 0, 0);
    rimLight.angle = Math.PI / 4;
    rimLight.penumbra = 1;
    scene.add(rimLight);

    // 4. Fill Light - Soft front fill
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.5); // Reduced fill as IBL handles ambient
    fillLight.position.set(-10, 0, 10);
    scene.add(fillLight);

    // 5. Shadow Catcher Plane
    // Invisible plane that catches shadows to ground the model
    const shadowGeo = new THREE.PlaneGeometry(200, 200);
    const shadowMat = new THREE.ShadowMaterial({
      opacity: 0.3,
      transparent: true,
      color: 0x000000,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.01; // Slightly below zero to avoid z-fighting with model bottom
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = false;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;
  }, []);

  // Handle Resize with ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !rendererRef.current || !cameraRef.current) return;

    const resizeObserver = new ResizeObserver((entries) => {
      // Prevent resizing during recording to avoid "Frame size differs" error in WebMRecorder
      if (isRecordingRef.current) return;

      for (const entry of entries) {
        const { width, height } = entry.contentRect;

        // Ensure even dimensions for video encoding compatibility
        const w = Math.floor(width) - (Math.floor(width) % 2);
        const h = Math.floor(height) - (Math.floor(height) % 2);

        if (cameraRef.current && rendererRef.current) {
          cameraRef.current.aspect = w / h;
          cameraRef.current.updateProjectionMatrix();
          rendererRef.current.setSize(w, h);
        }
      }
    });

    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      if (rendererRef.current) {
        rendererRef.current.dispose();
      }
      // Note: We don't remove the child here because React might do it,
      // but if we need strict cleanup:
      if (
        container &&
        rendererRef.current &&
        rendererRef.current.domElement.parentNode === container
      ) {
        container.removeChild(rendererRef.current.domElement);
      }
      cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // Handle Recording State Changes (Start/Stop)
  useEffect(() => {
    const handleRecording = async () => {
      if (isRecording) {
        console.log('Starting recording...');
        recordingStartTimeRef.current = performance.now();
        timeRef.current = 0;

        // Initialize Recorder
        if (settings.recordingFormat === 'hevc') {
          recorderRef.current = new HEVCRecorder();
        } else {
          recorderRef.current = new WebMRecorder();
        }

        if (rendererRef.current) {
          await recorderRef.current.start(rendererRef.current.domElement, RECORDING_FPS);
        }

        // Reset scales for recording start
        if (currentScalesRef.current) {
          currentScalesRef.current.fill(0);
          // Force an immediate update of the mesh to clear it visually
          if (meshRef.current) {
            const dummy = dummyRef.current;
            const count = meshRef.current.count;
            dummy.scale.set(0, 0, 0);
            dummy.updateMatrix();
            for (let i = 0; i < count; i++) {
              meshRef.current.setMatrixAt(i, dummy.matrix);
            }
            meshRef.current.instanceMatrix.needsUpdate = true;
          }
        }

        // Reset point shader uniforms
        if (pointsRef.current && pointsRef.current.material instanceof THREE.ShaderMaterial) {
          pointsRef.current.material.uniforms.uProgress.value = 0;
        }
      } else {
        if (recorderRef.current) {
          console.log('Saving recording...');
          const recorder = recorderRef.current;
          recorderRef.current = null;

          try {
            const blob = await recorder.finalize();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const ext = settings.recordingFormat === 'hevc' ? 'mp4' : 'webm';
            a.download = `voxel-assembly-${Date.now()}.${ext}`;
            a.click();
            URL.revokeObjectURL(url);
          } catch (e) {
            console.error('Error saving recording:', e);
          }
        }
      }
    };

    handleRecording();
  }, [isRecording, settings.recordingFormat]); // Added recordingFormat dependency

  // Error handling state
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Loading state
  const [isLoading, setIsLoading] = React.useState(false);

  // Load Model & Voxelize
  useEffect(() => {
    if (!fileUrl || !sceneRef.current) return;

    const loadModel = async () => {
      setErrorMsg(null); // Clear previous errors
      setIsLoading(true);

      const loader = new GLTFLoader();

      // Setup Draco Loader for compressed models (locally hosted in /public/draco)
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('/draco/');
      dracoLoader.setDecoderConfig({ type: 'js' });
      loader.setDRACOLoader(dracoLoader);

      loader.load(
        fileUrl,
        (gltf) => {
          handleVoxelize(gltf.scene);
          dracoLoader.dispose();
          setIsLoading(false);
        },
        undefined, // Removed unused xhr parameter
        (error) => {
          console.error('Error loading GLTF:', error);
          setErrorMsg(`Failed to load model: ${error.message || 'Unknown error'}`);
          dracoLoader.dispose();
          setIsLoading(false);
        },
      );
    };

    loadModel();

    return () => {
      cleanupMesh();
    };
  }, [
    fileUrl,
    settings.particleCount,
    settings.particleSize,
    settings.visualStyle,
    handleVoxelize,
    cleanupMesh,
  ]); // Added dependencies

  // Update material properties directly (color and emissive)
  useEffect(() => {
    if (meshRef.current) {
      const mat = meshRef.current.material as THREE.MeshStandardMaterial;
      mat.color.set(settings.scanColor);
      mat.emissive.set(settings.scanColor);
    }
    if (pointsRef.current) {
      if (pointsRef.current.material instanceof THREE.ShaderMaterial) {
        pointsRef.current.material.uniforms.uColor.value.set(settings.scanColor);
      } else {
        (pointsRef.current.material as THREE.PointsMaterial).color.set(settings.scanColor);
      }
    }
  }, [settings.scanColor]);

  // --- Main Animation Loop ---
  useEffect(() => {
    const animate = () => {
      requestRef.current = requestAnimationFrame(animate);

      const mesh = meshRef.current;
      const points = pointsRef.current;
      const particlesData = particlesDataRef.current;
      const currentScales = currentScalesRef.current;
      const positions = originalPositionsRef.current;
      const dummy = dummyRef.current;
      const isRecording = isRecordingRef.current;
      const settings = settingsRef.current;

      // Time management
      const now = performance.now();
      // Use a default delta for first frame if needed, though usually requestAnimationFrame is smooth enough
      // We use fixed 60fps delta assumption for simplicity or calculate real delta
      // For consistent recording speed, we should rely on elapsed time

      let progress = 0;
      const delta = 0.016;

      if (isRecording) {
        const elapsedSeconds = (now - recordingStartTimeRef.current) / 1000;
        const totalDuration = RECORDING_DURATION_FRAMES / RECORDING_FPS;

        const rawProgress = elapsedSeconds / totalDuration;
        const displayProgress = Math.min(rawProgress, 1);

        if (onRecordingProgressRef.current) {
          onRecordingProgressRef.current(displayProgress);
        }

        // Match the logic: when recording, we want to complete the animation faster (1.5x)
        // to ensure it finishes within the recording window
        progress = rawProgress * 1.5;

        // Advancing time for shaders
        // We can just use elapsedSeconds
        timeRef.current = elapsedSeconds;

        if (elapsedSeconds >= totalDuration) {
          if (onRecordingCompleteRef.current) {
            onRecordingCompleteRef.current();
          }
        }
      } else {
        timeRef.current += delta * settings.scanSpeed * 0.5;
        const loopLength = 3;
        const t = (timeRef.current % (loopLength * 1.5)) / loopLength;
        progress = t;
      }

      // ... shader updates ...
      if (points && points.material instanceof THREE.ShaderMaterial) {
        points.material.uniforms.uTime.value = timeRef.current;
        points.material.uniforms.uProgress.value = progress;
      }

      // ... mesh updates ...
      if (mesh && particlesData && currentScales && positions) {
        // ... same logic using 'progress' ...
        let needsUpdate = false;
        for (let i = 0; i < particlesData.length; i++) {
          const { normalizedY, noise } = particlesData[i];
          const threshold = progress - noise;
          const targetScale = threshold > normalizedY ? 1 : 0;

          if (Math.abs(currentScales[i] - targetScale) > 0.001) {
            const speed = 0.15; // tuning for smooth transition
            currentScales[i] += (targetScale - currentScales[i]) * speed;
            if (currentScales[i] < 0.001) currentScales[i] = 0;
            if (currentScales[i] > 0.999) currentScales[i] = 1;

            const px = positions[i * 3];
            const py = positions[i * 3 + 1];
            const pz = positions[i * 3 + 2];

            dummy.position.set(px, py, pz);
            const s = currentScales[i];
            dummy.scale.set(s, s, s);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            needsUpdate = true;
          }
        }
        if (needsUpdate) {
          mesh.instanceMatrix.needsUpdate = true;
        }
      }

      if (controlsRef.current) {
        controlsRef.current.update();
      }

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
        // No manual capture call needed for MediaRecorder
      }
    };

    // Start Loop
    requestRef.current = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(requestRef.current);
  }, []); // Empty dependency array = Runs once on mount

  return (
    <div
      ref={containerRef}
      className='w-full h-full relative overflow-hidden'
      style={{ backgroundColor: '#333333' }}
    >
      {errorMsg && (
        <div className='absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-50 pointer-events-none'>
          <div className='bg-red-500/90 text-white px-6 py-4 rounded-xl shadow-2xl backdrop-blur-sm max-w-md text-center'>
            <h3 className='font-bold text-lg mb-1'>Model Loading Error</h3>
            <p className='text-sm'>{errorMsg}</p>
          </div>
        </div>
      )}
      {isLoading && (
        <div className='absolute inset-0 flex items-center justify-center z-40 bg-white/50 backdrop-blur-sm'>
          <DotLoading />
        </div>
      )}
    </div>
  );
};

export default VoxelStage;
