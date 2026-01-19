import * as THREE from 'three';
import { mergeBufferGeometries, MeshSurfaceSampler } from 'three-stdlib';

import { AppSettings } from '../../../types';
import { getEffectConfig } from '../config/effects';

export interface VoxelizedData {
  mesh: THREE.InstancedMesh;
  particlesData: { y: number; normalizedY: number; noise: number }[];
  positions: Float32Array;
  currentScales: Float32Array;
  pointsMesh?: THREE.Points;
  dummy: THREE.Object3D;
}

export const voxelizeModel = (
  sceneRoot: THREE.Group,
  settings: AppSettings,
): VoxelizedData | null => {
  const geometries: THREE.BufferGeometry[] = [];

  sceneRoot.updateMatrixWorld(true);
  sceneRoot.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      let geom = mesh.geometry.clone();
      geom.applyMatrix4(mesh.matrixWorld);

      // Sanitize geometry:
      // 1. Convert to non-indexed to ensure structure consistency
      if (geom.index) {
        geom = geom.toNonIndexed();
      }

      // 2. Remove all attributes except 'position' to prevent merge mismatches
      // (some meshes might have uv/normal/color, others might not)
      for (const name in geom.attributes) {
        if (name !== 'position') {
          geom.deleteAttribute(name);
        }
      }

      geometries.push(geom);
    }
  });

  if (geometries.length === 0) {
    console.warn('No geometries found in model');
    return null;
  }

  try {
    const mergedGeometry = mergeBufferGeometries(geometries);

    mergedGeometry.computeBoundingBox();
    const size = new THREE.Vector3();
    mergedGeometry.boundingBox!.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);

    console.log('Voxelizer: Merged Geometry Bounds:', size, 'Max Dim:', maxDim);

    if (maxDim === 0) {
      console.error('Voxelizer: Model has 0 size. Check input geometry.');
      return null;
    }

    const targetSize = 5.0;
    const scaleFactor = targetSize / maxDim;
    mergedGeometry.scale(scaleFactor, scaleFactor, scaleFactor);
    mergedGeometry.center(); // Centers at (0,0,0)

    // Fix: Shift geometry up so the bottom rests on y=0
    // This prevents the bottom half from being 'underground' and cut off by shaders or the floor plane
    const centeredBox = new THREE.Box3().setFromObject(new THREE.Mesh(mergedGeometry));
    const height = centeredBox.max.y - centeredBox.min.y;
    mergedGeometry.translate(0, height / 2, 0);

    const tempMesh = new THREE.Mesh(mergedGeometry, new THREE.MeshBasicMaterial());
    const sampler = new MeshSurfaceSampler(tempMesh).build();

    const config = getEffectConfig(settings.visualStyle);

    // Higher density for point transition to match the "sparkle" reference
    const densityMultiplier = config.densityMultiplier;
    const sampleCount = settings.particleCount * densityMultiplier;
    const gridSize = settings.particleSize;

    const voxelMap = new Map<string, THREE.Vector3>();
    const tempVec = new THREE.Vector3();
    const tempNormal = new THREE.Vector3();

    // Store separate arrays for point transition to avoid map overhead if we want pure random points
    // But map is useful for standard voxel logic.
    // Let's stick to map for consistency but keyed by index for points as done before.

    // For point transition, we also want size variation stored
    const sizes: number[] = [];

    for (let i = 0; i < sampleCount; i++) {
      // Relax limit for point transition to allow dense clouds
      const limit = !config.usesGrid ? settings.particleCount * 5 : settings.particleCount;
      if (voxelMap.size > limit) break;

      sampler.sample(tempVec, tempNormal);

      if (!config.usesGrid) {
        const key = `p_${i}`;
        voxelMap.set(key, new THREE.Vector3(tempVec.x, tempVec.y, tempVec.z));

        // Random size variation logic
        if (config.randomizeSize) {
          const r = Math.random();
          const sizeMod = r > 0.9 ? 1.5 + Math.random() : 0.5 + Math.random() * 0.5;
          sizes.push(sizeMod);
        } else {
          sizes.push(1.0);
        }
      } else {
        // Standard Voxel Grid Snapping
        const x = Math.round(tempVec.x / gridSize) * gridSize;
        const y = Math.round(tempVec.y / gridSize) * gridSize;
        const z = Math.round(tempVec.z / gridSize) * gridSize;

        const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;

        if (!voxelMap.has(key)) {
          voxelMap.set(key, new THREE.Vector3(x, y, z));
          sizes.push(1.0); // Standard voxels are uniform
        }
      }
    }

    console.log(`Voxelizer: Generated ${voxelMap.size} unique voxels from ${sampleCount} samples.`);

    if (voxelMap.size === 0) {
      console.warn('Voxelizer: No voxels generated. Mesh might be too thin or sampling failed.');
    }

    const finalCount = voxelMap.size;

    // Make geometry slightly larger than grid to close gaps for a solid look
    const geometry = new THREE.BoxGeometry(gridSize * 1.05, gridSize * 1.05, gridSize * 1.05);

    // Updated material for truer colors
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(settings.scanColor),
      roughness: 0.5, // Smooth plastic look
      metalness: 0.0, // No metalness to ensure white looks white without env map
      emissive: new THREE.Color(settings.scanColor),
      emissiveIntensity: 0.1, // Slight glow to help the color pop
      transparent: false,
      opacity: 1.0,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.InstancedMesh(geometry, material, finalCount);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    let minY = Infinity;
    let maxY = -Infinity;
    voxelMap.forEach((v) => {
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    });
    const rangeY = maxY - minY || 1;

    const particlesData: { y: number; normalizedY: number; noise: number }[] = [];
    const positions = new Float32Array(finalCount * 3);
    const currentScales = new Float32Array(finalCount).fill(0);
    const dummy = new THREE.Object3D();

    let i = 0;
    voxelMap.forEach((pos) => {
      dummy.position.copy(pos);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      particlesData.push({
        y: pos.y,
        normalizedY: (pos.y - minY) / rangeY,
        noise: Math.random() * 0.4,
      });

      positions[i * 3] = pos.x;
      positions[i * 3 + 1] = pos.y;
      positions[i * 3 + 2] = pos.z;
      i++;
    });

    mesh.instanceMatrix.needsUpdate = true;

    // Create Points (Dot representation)
    let pointsMesh: THREE.Points | undefined;
    if (!config.usesGrid || config.id !== 'classic') {
      // Always generate points unless strictly forbidden, or if config calls for it
      const pointsGeometry = new THREE.BufferGeometry();
      pointsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const noises = new Float32Array(finalCount);
      const normalizedYs = new Float32Array(finalCount);
      const pSizes = new Float32Array(finalCount);

      for (let k = 0; k < finalCount; k++) {
        noises[k] = particlesData[k].noise;
        normalizedYs[k] = particlesData[k].normalizedY;
        pSizes[k] = sizes[k] !== undefined ? sizes[k] : 1.0;
      }

      pointsGeometry.setAttribute('noise', new THREE.BufferAttribute(noises, 1));
      pointsGeometry.setAttribute('normalizedY', new THREE.BufferAttribute(normalizedYs, 1));
      pointsGeometry.setAttribute('pSize', new THREE.BufferAttribute(pSizes, 1));

      const pointsMaterial = new THREE.PointsMaterial({
        color: settings.scanColor,
        size: gridSize * 0.15,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      });

      pointsMesh = new THREE.Points(pointsGeometry, pointsMaterial);
    }

    return {
      mesh,
      particlesData,
      positions,
      currentScales,
      pointsMesh,
      dummy,
    };
  } catch (error) {
    console.error('Voxelization failed:', error);
    return null;
  }
};
