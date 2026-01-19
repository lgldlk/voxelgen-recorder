import * as THREE from 'three';

import { AppSettings } from '../../../types';

export interface EffectConfig {
  id: AppSettings['visualStyle'];
  label: string;
  description: string;

  // Voxelization Settings
  usesGrid: boolean; // true = strict grid (classic), false = loose sampling (point clouds)
  densityMultiplier: number; // 1 = standard, higher = denser point clouds
  randomizeSize: boolean; // vary point sizes (sparkle effect)

  // Rendering Settings
  vertexShader?: string;
  fragmentShader?: string;
  blending: THREE.Blending;
  depthWrite: boolean;
  transparent: boolean;

  // Uniforms Generator (optional custom uniforms per effect)
  getUniforms?: (settings: AppSettings) => { [uniform: string]: THREE.IUniform };
}

// --- Shaders ---

const SPARKLE_VERTEX_SHADER = `
  attribute float noise;
  attribute float normalizedY;
  attribute float pSize;
  
  uniform float uTime;
  uniform float uProgress;
  uniform float uSize;
  
  varying float vAlpha;

  void main() {
    // "Sparkle" logic - shimmer based on time and noise
    float shimmer = sin(uTime * 3.0 + noise * 10.0) * 0.2 + 0.8; 
    
    float threshold = uProgress * 1.5 - 0.25;
    float noiseFactor = noise; 
    
    // Reveal logic
    float state = smoothstep(normalizedY + noiseFactor * 0.4 - 0.15, normalizedY + noiseFactor * 0.4, threshold);
    
    vAlpha = state * shimmer;
    
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    
    // Size calculation: Base size * random variation * projection scaling
    float finalSize = uSize * pSize * 0.6; 
    
    gl_PointSize = finalSize * (300.0 / -mvPosition.z);
    gl_PointSize *= smoothstep(0.0, 0.1, state); 
    
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FLOW_VERTEX_SHADER = `
  attribute float noise;
  attribute float normalizedY;
  attribute float pSize;
  
  uniform float uTime;
  uniform float uSize;
  
  varying float vAlpha;

  // --- Ashima Simplex Noise 3D ---
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
    const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

    // First corner
    vec3 i  = floor(v + dot(v, C.yyy) );
    vec3 x0 = v - i + dot(i, C.xxx) ;

    // Other corners
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min( g.xyz, l.zxy );
    vec3 i2 = max( g.xyz, l.zxy );

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy; 
    vec3 x3 = x0 - D.yyy;      

    // Permutations
    i = mod289(i); 
    vec4 p = permute( permute( permute( 
               i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
             + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
             + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));

    float n_ = 0.142857142857; // 1.0/7.0
    vec3  ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * n_ * n_);  

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_ );    

    vec4 x = x_ *ns.x + ns.yyyy;
    vec4 y = y_ *ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4( x.xy, y.xy );
    vec4 b1 = vec4( x.zw, y.zw );

    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;

    vec3 p0 = vec3(a0.xy,h.x);
    vec3 p1 = vec3(a0.zw,h.y);
    vec3 p2 = vec3(a1.xy,h.z);
    vec3 p3 = vec3(a1.zw,h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1), 
                                  dot(p2,x2), dot(p3,x3) ) );
  }

  void main() {
    // Slower, elegant time base
    float t = uTime * 0.2;
    
    // Layer 1: "Drift" - Low frequency, larger coherent movement
    float driftFreq = 0.5;
    vec3 drift = vec3(
        snoise(vec3(position.xyz * driftFreq + t)),
        snoise(vec3(position.xyz * driftFreq + t + 100.0)),
        snoise(vec3(position.xyz * driftFreq + t + 200.0))
    ) * 0.12; // Subtle sway

    // Layer 2: "Flutter" - High frequency, local micro-movement
    float flutterFreq = 3.5;
    float flutterTime = uTime * 0.8;
    vec3 flutter = vec3(
        snoise(vec3(position.xyz * flutterFreq + flutterTime)),
        snoise(vec3(position.xyz * flutterFreq + flutterTime + 100.0)),
        snoise(vec3(position.xyz * flutterFreq + flutterTime + 200.0))
    ) * 0.04; // Very small internal buzzing

    // Combine for organic feel
    vec3 offset = drift + flutter;
    vec3 pos = position + offset;
    
    // Alpha Shimmer Logic: "Caustics" style
    // We want slow moving bands of light + high freq sparkles
    float lightBand = snoise(vec3(position.xyz * 1.5 + t * 0.5)); // Broad changes
    float sparkle = snoise(vec3(position.xyz * 6.0 + uTime * 1.5)); // Fast sparkles
    
    // Combine: Base visibility + (LightBand masked by Sparkle)
    float shimmer = smoothstep(0.0, 1.0, lightBand * 0.5 + 0.5);
    float sparkleFactor = smoothstep(0.4, 0.9, sparkle * 0.5 + 0.5);
    
    vAlpha = 0.5 + 0.5 * shimmer * sparkleFactor; // Min alpha 0.5, Max 1.0

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    
    // Size Breathing: Subtle scaling based on position and time
    float breathe = 1.0 + 0.2 * sin(t * 3.0 + position.y * 2.0 + position.x);
    float organicSize = uSize * pSize * breathe;
    
    // Perspective sizing
    gl_PointSize = organicSize * (300.0 / -mvPosition.z);
    
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STANDARD_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.01) discard;

    // "Hot" particle look: Center is bright white, edges fade to color
    vec2 center = gl_PointCoord - 0.5;
    float dist = length(center);
    if (dist > 0.5) discard;
    
    // Sharper falloff
    float strength = 1.0 - (dist * 2.0);
    strength = pow(strength, 2.0); 
    
    gl_FragColor = vec4(uColor, strength * vAlpha); 
  }
`;

// --- Configurations ---

export const effects: Record<AppSettings['visualStyle'], EffectConfig> = {
  classic: {
    id: 'classic',
    label: 'Classic Voxel',
    description: 'Standard rigid voxel grid construction',
    usesGrid: true,
    densityMultiplier: 3,
    randomizeSize: false,
    blending: THREE.NormalBlending,
    depthWrite: true,
    transparent: false,
  },
  'point-transition': {
    id: 'point-transition',
    label: 'Point Cloud',
    description: 'High density shimmering point cloud generation',
    usesGrid: false,
    densityMultiplier: 15, // Higher density for points
    randomizeSize: true, // Sparkle size variation
    vertexShader: SPARKLE_VERTEX_SHADER,
    fragmentShader: STANDARD_FRAGMENT_SHADER,
    blending: THREE.AdditiveBlending,
    depthWrite: false, // Essential for additive particles
    transparent: true,
    getUniforms: (settings) => ({
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(settings.scanColor) },
      uSize: { value: settings.particleSize * 0.15 * 50.0 },
    }),
  },
  flow: {
    id: 'flow',
    label: 'Flow Field',
    description: 'Fluid noise-based particle movement',
    usesGrid: false,
    densityMultiplier: 15,
    randomizeSize: true,
    vertexShader: FLOW_VERTEX_SHADER,
    fragmentShader: STANDARD_FRAGMENT_SHADER,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    getUniforms: (settings) => ({
      uTime: { value: 0 },
      // uProgress not strictly needed for flow but good to have for interface consistency if we add reveal later
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(settings.scanColor) },
      uSize: { value: settings.particleSize * 0.15 * 50.0 },
    }),
  },
};

export const getEffectConfig = (style: AppSettings['visualStyle']) => {
  return effects[style] || effects['classic'];
};
