/**
 * High-contrast linear-HDR Surface, Ring, and sunlit Fresnel Atmosphere shaders (v1.1).
 * Implements our 12 cinema-grade techniques inside the unified `AsciiPostEffect` lens:
 *  - Flow-map dual-phase advection (Jupiter Great Red Spot + lightning, Saturn hexagon,
 *    Venus Y-chevron clouds, Neptune Great Dark Spot + methane cirrus).
 *  - Multi-octave ridged fractals & domain-warped turbulence.
 *  - Height/slope/latitude/temperature texture splatting (Mars polar CO2 caps & basalt canyons,
 *    Io / 55 Cancri e magma fissures, TRAPPIST-1e / Proxima b eyeball worlds, rayed craters).
 *  - Distance-attenuated vertex displacement (Mars, Moon, Mercury, Ceres, Vesta, Pluto,
 *    55 Cancri e, TRAPPIST-1e, Proxima b).
 *  - Alpha-masked sharp ring ringlets (Saturn, Uranus, Neptune Adams ring) & torn cloud edges.
 *  - Analytical Cavity AO, analytical soft eclipse shadows (Galilean moons on Jupiter &
 *    lunar eclipse on Earth), wrap-lighting Subsurface Scattering, edge wear & cheap planetshine.
 *  - TRUE linear `#030508` void shadow & ALL 4 `logdepthbuf` chunks included.
 */

import * as THREE from 'three';
import type { SurfaceArchetype } from '../../core/celestialRegistry';
import type { VisualPreset } from '../../core/preferences';
import {
  CELESTIAL_PALETTE_GLSL,
  NOCTURNAL_VOID_HEX,
  getCelestialPalette,
  type CelestialPalette,
} from './celestialPalette';
import {
  ASCII_CELL_HEIGHT_PX,
  ASCII_CELL_WIDTH_PX,
  presetToShaderMode,
} from './glyphAtlas';

export const ASCII_MAX_LUMINANCE = 0.92;
export const UV_SEAM_DERIV_LIMIT = 0.08;

/** Per-body procedural feature selector passed to `uBodyFeatureId`. */
export const BODY_FEATURE_ID = {
  none: 0,
  jupiter: 1,
  saturn: 2,
  venus: 3,
  neptune: 4,
  mars: 5,
  lavaWorld: 6, // Io, 55 Cancri e, TRAPPIST-1b, WASP-12b
  eyeballWorld: 7, // TRAPPIST-1e, Proxima b
  crateredRayed: 8, // Moon, Mercury, Ceres, Vesta
  icyWorld: 9, // Europa, Enceladus, Triton, Pluto
} as const;

export function bodyIdToFeatureId(bodyId?: string): number {
  switch (bodyId) {
    case 'jupiter':
      return BODY_FEATURE_ID.jupiter;
    case 'saturn':
      return BODY_FEATURE_ID.saturn;
    case 'venus':
      return BODY_FEATURE_ID.venus;
    case 'neptune':
      return BODY_FEATURE_ID.neptune;
    case 'mars':
      return BODY_FEATURE_ID.mars;
    case 'io':
    case '55-cancri-e':
    case 'trappist-1b':
    case 'wasp-12b':
      return BODY_FEATURE_ID.lavaWorld;
    case 'trappist-1e':
    case 'proxima-b':
      return BODY_FEATURE_ID.eyeballWorld;
    case 'moon':
    case 'mercury':
    case 'ceres':
    case 'vesta':
      return BODY_FEATURE_ID.crateredRayed;
    case 'europa':
    case 'enceladus':
    case 'triton':
    case 'pluto':
      return BODY_FEATURE_ID.icyWorld;
    default:
      return BODY_FEATURE_ID.none;
  }
}

export function archetypeToShaderId(archetype?: SurfaceArchetype): number {
  switch (archetype) {
    case 'earth-ocean':
      return 0;
    case 'rocky-cratered':
      return 1;
    case 'martian-canyon':
      return 2;
    case 'icy-fractured':
      return 3;
    case 'volcanic-lava':
      return 4;
    case 'hycean-ocean':
      return 5;
    case 'gas-banded':
      return 6;
    case 'hazy-amber':
      return 7;
    default:
      return 1;
  }
}

export interface PresetAsciiTuning {
  mode: number;
  ambientFloor: number;
  contrast: number;
  glyphBoost: number;
  cellBgFill: number;
  maxLuminance: number;
}

export function getPresetAsciiTuning(preset: VisualPreset): PresetAsciiTuning {
  const mode = presetToShaderMode(preset);
  if (preset === 'tactical-radar') {
    return {
      mode,
      ambientFloor: 0.0,
      contrast: 1.32,
      glyphBoost: 1.15,
      cellBgFill: 0.0,
      maxLuminance: ASCII_MAX_LUMINANCE,
    };
  }
  if (preset === 'subtle-glyphs') {
    return {
      mode,
      ambientFloor: 0.0,
      contrast: 1.12,
      glyphBoost: 0.72,
      cellBgFill: 0.0,
      maxLuminance: ASCII_MAX_LUMINANCE,
    };
  }
  return {
    mode,
    ambientFloor: 0.0,
    contrast: 1.42,
    glyphBoost: 1.24,
    cellBgFill: 0.0,
    maxLuminance: ASCII_MAX_LUMINANCE,
  };
}

export interface AsciiSurfaceOptions {
  atlas: THREE.Texture;
  baseColor: string;
  palette?: CelestialPalette;
  archetype?: SurfaceArchetype;
  track?: 0 | 1 | 2;
  cellScale?: number;
  dpr?: number;
  detectOcean?: boolean;
  isGas?: boolean;
  asciiIntensity?: number;
  preset?: VisualPreset;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  side?: THREE.Side;
  displaceMars?: boolean;
  displaceMode?: 0 | 1 | 2;
  bodyFeatureId?: number;
  shadowFill?: number;
  sssStrength?: number;
  edgeWearStrength?: number;
  aoStrength?: number;
  flowSpeed?: number;
  alphaMask?: boolean;
}

export interface AsciiSurfaceHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uAtlas: { value: THREE.Texture };
    uMap: { value: THREE.Texture | null };
    uHasMap: { value: number };
    uSpecularMap: { value: THREE.Texture | null };
    uHasSpecularMap: { value: number };
    uNightMap: { value: THREE.Texture | null };
    uHasNightMap: { value: number };
    uBaseColor: { value: THREE.Color };
    uShadowTint: { value: THREE.Color };
    uMidTint: { value: THREE.Color };
    uHighlightTint: { value: THREE.Color };
    uOceanShadowTint: { value: THREE.Color };
    uOceanMidTint: { value: THREE.Color };
    uOceanHighlightTint: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uAsciiIntensity: { value: number };
    uDpr: { value: number };
    uCellSizeCss: { value: THREE.Vector2 };
    uCellScale: { value: number };
    uCameraDistRatio: { value: number };
    uTrack: { value: number };
    uArchetype: { value: number };
    uDetectOcean: { value: number };
    uIsGas: { value: number };
    uPreset: { value: number };
    uAmbientFloor: { value: number };
    uCellBgFill: { value: number };
    uOpacity: { value: number };
    uMaxLuminance: { value: number };
    uDisplaceMars: { value: number };
    uDisplaceMode: { value: number };
    uBodyFeatureId: { value: number };
    uShadowFill: { value: number };
    uMoonShadowPos: { value: THREE.Vector4[] };
    uMoonShadowCount: { value: number };
    uPlanetshineDir: { value: THREE.Vector3 };
    uPlanetshineColor: { value: THREE.Color };
    uSssStrength: { value: number };
    uEdgeWearStrength: { value: number };
    uAoStrength: { value: number };
    uFlowSpeed: { value: number };
    uAlphaMask: { value: number };
  };
}

const ASCII_SURFACE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

uniform float uDisplaceMars;
uniform float uDisplaceMode;
uniform float uCameraDistRatio;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;
varying float vMarsRelief;

float vHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(vHash31(i), vHash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(vHash31(i + vec3(0.0, 1.0, 0.0)), vHash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(vHash31(i + vec3(0.0, 0.0, 1.0)), vHash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(vHash31(i + vec3(0.0, 1.0, 1.0)), vHash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

void main() {
  vUv = uv;
  vec3 pDir = normalize(position);
  vLocalDir = pDir;

  vec3 displaced = position;
  vec3 modNormal = normal;
  float relief = 0.0;
  // Smoothly attenuate vertex displacement at huge distances so sub-pixel silhouettes never shimmer
  float dispAtten = clamp(smoothstep(42.0, 6.0, uCameraDistRatio), 0.15, 1.0);

  if (uDisplaceMars > 0.5 || (uDisplaceMode > 0.5 && uDisplaceMode < 1.5)) {
    // 1. Olympus Mons giant shield volcano (18.65°N, -133.8°W / 226.2°E)
    vec3 olympusDir = normalize(vec3(-0.6558, 0.3198, 0.6839));
    float dOlympus = acos(clamp(dot(pDir, olympusDir), -1.0, 1.0));
    float shield = exp(-pow(dOlympus / 0.145, 2.2));
    float flank = exp(-pow(dOlympus / 0.24, 1.8)) * 0.35;
    float caldera = exp(-pow(dOlympus / 0.026, 2.0)) * 0.36;
    float olympusH = (shield * 0.072 + flank * 0.028 - caldera * 0.024);

    // 2. Tharsis Montes ridge line just SE of Olympus Mons
    vec3 tharsisDir = normalize(vec3(-0.46, 0.08, 0.88));
    float dTharsis = acos(clamp(dot(pDir, tharsisDir), -1.0, 1.0));
    float tharsisH = exp(-pow(dTharsis / 0.22, 2.0)) * 0.022;

    // 3. Valles Marineris grand equatorial rift canyon (-13.9°S, -59.2°W / 300.8°E)
    float lat = asin(clamp(pDir.y, -1.0, 1.0));
    float lon = atan(-pDir.z, pDir.x);
    float dLat = lat - (-0.2426);
    float dLon = lon - (-1.0332);
    float canyonLen = exp(-pow(dLon / 0.34, 4.0));
    float canyonWid = exp(-pow(dLat / 0.045, 2.0));
    float canyonH = -0.044 * canyonLen * canyonWid;

    // 4. Harmonic micro-relief
    float undul = 0.008 * sin(pDir.x * 13.0) * cos(pDir.z * 11.0) * sin(pDir.y * 9.0);

    relief = (olympusH + tharsisH + canyonH + undul) * dispAtten;
    displaced = position * (1.0 + relief);

    vec3 tOly = pDir - olympusDir * dot(pDir, olympusDir);
    float tLen = length(tOly);
    if (tLen > 0.0005 && dOlympus < 0.32) {
      vec3 slopeDir = tOly / tLen;
      float slope = (shield * 0.85 - caldera * 1.45) * sign(dOlympus - 0.022);
      modNormal = normalize(normal - slopeDir * slope * 0.55 * dispAtten);
    }
    if (canyonLen > 0.1 && abs(dLat) < 0.12) {
      modNormal = normalize(modNormal + vec3(0.0, dLat > 0.0 ? -1.0 : 1.0, 0.0) * (canyonLen * canyonWid * 0.55 * dispAtten));
    }
  } else if (uDisplaceMode > 1.5) {
    // Cratered basins, scarps & rocky ridges (Moon, Mercury, Ceres, Vesta, Pluto, rocky exoplanets)
    float n1 = vNoise3(pDir * 3.8);
    float n2 = vNoise3(pDir * 8.4 + 2.3);
    float basin = smoothstep(0.28, 0.62, n1) - 0.52;
    float crater = (1.0 - abs(n2 * 2.0 - 1.0)) * 0.5 - 0.25;
    float majorRim = exp(-pow(abs(acos(clamp(dot(pDir, normalize(vec3(0.24, -0.68, 0.69))), -1.0, 1.0)) - 0.22) / 0.06, 2.0)) * 0.026;
    float majorFloor = -exp(-pow(acos(clamp(dot(pDir, normalize(vec3(0.24, -0.68, 0.69))), -1.0, 1.0)) / 0.18, 2.2)) * 0.030;
    relief = (basin * 0.032 + crater * 0.018 + majorRim + majorFloor) * dispAtten;
    displaced = position * (1.0 + relief);
    float dN = vNoise3((pDir + vec3(0.04, 0.0, 0.0)) * 5.2) - vNoise3((pDir - vec3(0.04, 0.0, 0.0)) * 5.2);
    float dB = vNoise3((pDir + vec3(0.0, 0.04, 0.0)) * 5.2) - vNoise3((pDir - vec3(0.0, 0.04, 0.0)) * 5.2);
    modNormal = normalize(normal - vec3(dN, dB, 0.0) * 0.22 * dispAtten);
  }

  vMarsRelief = relief;
  vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * modNormal);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
  #include <logdepthbuf_vertex>
}
`;

const ASCII_SURFACE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform sampler2D uMap;
uniform float uHasMap;
uniform sampler2D uSpecularMap;
uniform float uHasSpecularMap;
uniform sampler2D uNightMap;
uniform float uHasNightMap;
uniform vec3 uBaseColor;
uniform vec3 uShadowTint;
uniform vec3 uMidTint;
uniform vec3 uHighlightTint;
uniform vec3 uOceanShadowTint;
uniform vec3 uOceanMidTint;
uniform vec3 uOceanHighlightTint;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;
uniform float uCellScale;
uniform float uCameraDistRatio;
uniform float uTrack;
uniform float uArchetype;
uniform float uDetectOcean;
uniform float uIsGas;
uniform float uPreset;
uniform float uAmbientFloor;
uniform float uCellBgFill;
uniform float uOpacity;
uniform float uMaxLuminance;
uniform float uDisplaceMars;
uniform float uDisplaceMode;
uniform float uBodyFeatureId;
uniform float uShadowFill;
uniform vec4 uMoonShadowPos[4];
uniform float uMoonShadowCount;
uniform vec3 uPlanetshineDir;
uniform vec3 uPlanetshineColor;
uniform float uSssStrength;
uniform float uEdgeWearStrength;
uniform float uAoStrength;
uniform float uFlowSpeed;
uniform float uAlphaMask;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;
varying float vMarsRelief;

${CELESTIAL_PALETTE_GLSL}

const vec3 VOID_LINEAR = vec3(0.0009, 0.0015, 0.0024);

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm3(vec3 p) {
  float val = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    val += amp * noise3(p);
    p *= 2.12;
    amp *= 0.48;
  }
  return val;
}

float ridgedFbm3(vec3 p) {
  float val = 0.0;
  float amp = 0.54;
  float weight = 1.0;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
    n *= n * weight;
    weight = clamp(n * 1.8, 0.2, 1.0);
    val += n * amp;
    p *= 2.15;
    amp *= 0.5;
  }
  return val;
}

// Dual-phase non-looping flow-map UV advection
vec2 flowAdvect(vec2 uv, vec2 flow, float speed, float time) {
  float p0 = fract(time * speed);
  float p1 = fract(p0 + 0.5);
  float w = abs(p0 * 2.0 - 1.0);
  return mix(uv + flow * (p0 - 0.5), uv + flow * (p1 - 0.5), w);
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 pDir = normalize(vLocalDir);
  float absLat = abs(pDir.y);
  float lon = atan(-pDir.z, pDir.x);

  float procHeight = 0.5;
  float cavityAO = 1.0;
  float lavaMask = 0.0;
  float procOcean = 0.0;
  float procBoost = 0.0;
  vec3 splatTint = vec3(0.0);
  float splatMix = 0.0;
  float lightningEm = 0.0;
  float rayedRim = 0.0;

  // Multi-octave fBM + ridged multifractal + domain-warped turbulence
  if (uArchetype > 0.5) {
    float eps = 0.022;
    float hBase = 0.5;
    float bumpStrength = 0.65;
    if (uArchetype < 1.5) {
      // rocky-cratered (Moon, Mercury, Ceres, Vesta, asteroids)
      float craters = abs(noise3(pDir * 9.5) * 2.0 - 1.0);
      float micro = noise3(pDir * 24.0);
      float ridge = ridgedFbm3(pDir * 4.8);
      float rim = smoothstep(0.16, 0.44, craters);
      hBase = ridge * 0.42 + rim * 0.36 + micro * 0.22;
      cavityAO = mix(1.0, smoothstep(0.08, 0.66, hBase), uAoStrength);
      rayedRim = smoothstep(0.68, 0.94, rim * ridge) * 0.35;
      procBoost = (hBase - 0.5) * 0.78;
      bumpStrength = 0.88;
    } else if (uArchetype < 2.5) {
      // martian-canyon (Mars, Makemake, Sedna, Kepler-186f)
      float warp = fbm3(pDir * 2.9 + vec3(0.8, -0.4, 0.3));
      float ridge = ridgedFbm3(pDir * 4.4 + warp * 0.9);
      float fine = fbm3(pDir * 12.0);
      hBase = ridge * 0.60 + fine * 0.40;
      cavityAO = mix(1.0, smoothstep(0.05, 0.68, hBase), uAoStrength);
      procBoost = (hBase - 0.46) * 0.82;
      bumpStrength = 0.92;
    } else if (uArchetype < 3.5) {
      // icy-fractured (Europa, Enceladus, Pluto, Eris, Triton)
      float warp = fbm3(pDir * 4.2);
      float crack = 1.0 - abs(noise3(pDir * 13.0 + warp * 1.8) * 2.0 - 1.0);
      float crackMask = smoothstep(0.74, 0.96, crack);
      hBase = fbm3(pDir * 3.8) * 0.5 + (1.0 - crackMask) * 0.5;
      cavityAO = mix(1.0, 1.0 - crackMask * 0.52, uAoStrength);
      procBoost = (hBase - 0.45) * 0.65;
      bumpStrength = 0.76;
    } else if (uArchetype < 4.5) {
      // volcanic-lava (Io, 55 Cancri e, TRAPPIST-1b, WASP-12b)
      float warp = fbm3(pDir * 3.2 + vec3(uTime * 0.015 * uFlowSpeed));
      float fissure = abs(fbm3(pDir * 5.8 + warp * 1.1 + vec3(uTime * 0.012 * uFlowSpeed)) * 2.0 - 1.0);
      lavaMask = 1.0 - smoothstep(0.05, 0.25, fissure);
      float obsidian = ridgedFbm3(pDir * 6.5);
      hBase = obsidian * 0.76 + (1.0 - lavaMask) * 0.24;
      cavityAO = mix(1.0, smoothstep(0.12, 0.72, hBase), uAoStrength * 0.85);
      procBoost = (hBase - 0.48) * 0.62;
      bumpStrength = 0.72;
    } else if (uArchetype < 5.5) {
      // hycean-ocean (TRAPPIST-1e, Kepler-452b, Kepler-22b, K2-18 b)
      float warp = fbm3(pDir * 2.4);
      float cont = fbm3(pDir * 3.1 + warp * 0.6);
      procOcean = 1.0 - smoothstep(0.45, 0.55, cont);
      hBase = cont * 0.68 + ridgedFbm3(pDir * 9.5) * 0.32;
      cavityAO = mix(1.0, mix(1.0, smoothstep(0.12, 0.75, hBase), 1.0 - procOcean), uAoStrength * 0.7);
      procBoost = (hBase - 0.48) * 0.58;
      bumpStrength = 0.58;
    } else if (uArchetype < 6.5) {
      // gas-banded (Jupiter, Saturn, Uranus, Neptune, HD 189733 b, 51 Pegasi b)
      float zonal = sin(pDir.y * 22.0) * 0.025;
      float warp = fbm3(pDir * 3.4 + vec3(uTime * 0.018 * uFlowSpeed + zonal * 4.0, 0.0, 0.0));
      hBase = 0.5 + 0.36 * sin(pDir.y * 24.0 + warp * 5.8) + 0.14 * sin(pDir.y * 54.0 - warp * 3.2);
      procBoost = (hBase - 0.5) * 0.58;
      bumpStrength = 0.18;
    } else {
      // hazy-amber (Venus, Titan)
      float swirl = fbm3(pDir * 3.8 + vec3(uTime * 0.012 * uFlowSpeed, -uTime * 0.008 * uFlowSpeed, 0.0));
      hBase = 0.5 + 0.28 * sin(pDir.y * 12.0 + swirl * 4.8) + 0.22 * swirl;
      procBoost = (hBase - 0.5) * 0.48;
      bumpStrength = 0.16;
    }
    procHeight = clamp(hBase, 0.0, 1.0);

    float closeMix = clamp(smoothstep(9.0, 1.5, uCameraDistRatio), 0.38, 1.0);
    float dN = (fbm3((pDir + vec3(eps, 0.0, 0.0)) * 7.5) - fbm3((pDir - vec3(eps, 0.0, 0.0)) * 7.5));
    float dB = (fbm3((pDir + vec3(0.0, eps, 0.0)) * 7.5) - fbm3((pDir - vec3(0.0, eps, 0.0)) * 7.5));
    vec3 refA = abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tang = normalize(cross(refA, N));
    vec3 bitang = normalize(cross(N, tang));
    N = normalize(N - (tang * dN + bitang * dB) * (bumpStrength * closeMix));
  }

  // Flow-map UV advection for super-rotating clouds & giant storms
  vec2 uvSmooth = vUv;
  if (uIsGas > 0.5) {
    float jetSpeed = sin(pDir.y * 18.0) * 0.032 + 0.018;
    float swirlNoise = fbm3(pDir * 4.5 + vec3(uTime * 0.015 * uFlowSpeed, 0.0, 0.0)) - 0.5;
    vec2 flow = vec2(jetSpeed + swirlNoise * 0.018, swirlNoise * 0.009);
    uvSmooth = flowAdvect(vUv, flow, 0.065 * uFlowSpeed, uTime);
    uvSmooth.x = fract(uvSmooth.x + uTime * 0.004 * uFlowSpeed * (0.6 + 0.8 * absLat));
    uvSmooth.y = clamp(uvSmooth.y, 0.001, 0.999);
  }

  // Body-specific iconic landmarks & procedural texture splatting
  if (uBodyFeatureId > 0.5 && uBodyFeatureId < 1.5) {
    // JUPITER: Swirling Great Red Spot vortex + counter-flowing jets + brief night lightning flashes
    vec2 grsDelta = vec2(lon - 0.45, pDir.y - (-0.36));
    grsDelta.x /= 0.24;
    grsDelta.y /= 0.115;
    float grsR = length(grsDelta);
    if (grsR < 1.35) {
      float swirlAng = atan(grsDelta.y, grsDelta.x) + (1.35 - grsR) * 4.6 - uTime * 0.32;
      float ring = 0.55 + 0.45 * sin(grsR * 16.0 + swirlAng * 2.0);
      float eyeMask = smoothstep(1.22, 0.15, grsR);
      splatTint = mix(vec3(0.68, 0.26, 0.16), vec3(0.92, 0.48, 0.28), ring);
      splatMix = eyeMask * 0.68;
    }
    // Brief HDR storm lightning flashes strictly inside Jupiter's unlit night hemisphere
    float cell = floor(lon * 8.0) * 13.7 + floor(pDir.y * 10.0) * 29.1;
    float flash = pow(max(0.0, sin(uTime * 6.5 + cell) * sin(uTime * 11.3 + cell * 2.1)), 18.0);
    lightningEm = flash * step(0.18, 1.0 - absLat) * 2.1;
  } else if (uBodyFeatureId > 1.5 && uBodyFeatureId < 2.5) {
    // SATURN: Iconic North Pole Hexagonal Jet Vortex
    if (pDir.y > 0.86) {
      float rPole = length(pDir.xz);
      float hexWave = 1.0 + 0.085 * cos(lon * 6.0 + uTime * 0.14);
      float hexRing = exp(-pow((rPole * hexWave - 0.29) * 18.0, 2.0));
      float innerEye = smoothstep(0.14, 0.0, rPole);
      splatTint = mix(vec3(0.32, 0.48, 0.62), vec3(0.72, 0.80, 0.72), innerEye);
      splatMix = clamp((hexRing * 0.72 + innerEye * 0.58) * smoothstep(0.86, 0.92, pDir.y), 0.0, 0.85);
    }
  } else if (uBodyFeatureId > 2.5 && uBodyFeatureId < 3.5) {
    // VENUS: Golden-sulfuric Y-shaped chevron super-rotating clouds
    float chev = sin((lon + uTime * 0.035) * 2.0 + absLat * 3.8);
    float band = smoothstep(0.1, 0.85, 0.5 + 0.5 * chev);
    splatTint = mix(vec3(0.56, 0.40, 0.20), vec3(0.95, 0.82, 0.52), band);
    splatMix = 0.34;
  } else if (uBodyFeatureId > 3.5 && uBodyFeatureId < 4.5) {
    // NEPTUNE: Great Dark Spot + high-altitude bright methane cirrus streaks
    vec2 gds = vec2((lon + 0.6) / 0.22, (pDir.y + 0.34) / 0.11);
    float gdsMask = smoothstep(1.1, 0.2, length(gds));
    float cirrus = smoothstep(0.72, 0.90, fbm3(vec3(lon * 2.8 - uTime * 0.03, pDir.y * 14.0, 1.4)));
    splatTint = mix(vec3(0.06, 0.14, 0.44), vec3(0.78, 0.92, 1.0), cirrus);
    splatMix = max(gdsMask * 0.65, cirrus * 0.52);
  } else if (uBodyFeatureId > 4.5 && uBodyFeatureId < 5.5) {
    // MARS: Polar CO2 ice caps (|lat| > 78°), dark basalt canyon floors, drifting amber dust veil
    float capNoise = fbm3(pDir * 9.0) * 0.06;
    float iceCap = smoothstep(0.945, 0.978, absLat + capNoise);
    float basaltFloor = smoothstep(-0.008, -0.028, vMarsRelief) * (1.0 - iceCap);
    float dustVeil = smoothstep(0.56, 0.86, fbm3(pDir * 3.6 + vec3(uTime * 0.015, 0.0, 0.0))) * (1.0 - iceCap) * 0.35;
    vec3 marsTint = mix(vec3(0.78, 0.48, 0.26), vec3(0.18, 0.14, 0.14), basaltFloor);
    marsTint = mix(marsTint, vec3(0.94, 0.93, 0.90), iceCap);
    splatTint = marsTint;
    splatMix = clamp(max(max(iceCap * 0.88, basaltFloor * 0.62), dustVeil), 0.0, 0.9);
  } else if (uBodyFeatureId > 5.5 && uBodyFeatureId < 6.5) {
    // IO & 55 CANCRI E: dark obsidian/basalt ridges framing HDR molten fissures
    splatTint = vec3(0.12, 0.08, 0.07);
    splatMix = (1.0 - lavaMask) * 0.35;
  } else if (uBodyFeatureId > 6.5 && uBodyFeatureId < 7.5) {
    // TRAPPIST-1e & Proxima b: Tidally locked eyeball-world splatting
    float sunAlign = dot(pDir, normalize(vec3(0.92, 0.12, 0.36)));
    float eyeSea = smoothstep(0.18, 0.62, sunAlign);
    float twilightRing = exp(-pow((sunAlign - 0.12) * 5.2, 2.0));
    float nightIce = smoothstep(0.08, -0.35, sunAlign);
    vec3 eyeCol = mix(vec3(0.84, 0.92, 0.98) * nightIce, vec3(0.12, 0.48, 0.68), eyeSea);
    eyeCol = mix(eyeCol, vec3(0.18, 0.72, 0.62), twilightRing * 0.82);
    splatTint = eyeCol;
    splatMix = clamp(max(max(nightIce * 0.72, eyeSea * 0.68), twilightRing * 0.78), 0.0, 0.82);
  }

  vec3 procBase = mix(uShadowTint, uHighlightTint, procHeight);
  vec3 rawSmooth = uHasMap > 0.5 ? texture2D(uMap, uvSmooth).rgb : procBase;

  float oceanMask = procOcean;
  if (uDetectOcean > 0.5) {
    float chromaBlue = smoothstep(0.02, 0.12, rawSmooth.b - max(rawSmooth.r * 1.10, rawSmooth.g * 0.94))
      * smoothstep(0.03, 0.18, rawSmooth.b);
    if (uHasSpecularMap > 0.5) {
      float specVal = texture2D(uSpecularMap, uvSmooth).r;
      oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.72);
    } else {
      oceanMask = max(oceanMask, chromaBlue);
    }
  }

  float rawLum = dot(rawSmooth, vec3(0.299, 0.587, 0.114));
  float contrastLum = clamp(smoothstep(0.04, 0.86, rawLum + procBoost * 0.35), 0.0, 1.0);
  vec3 graded = gradeToCelestialPalette(
    rawSmooth, contrastLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );
  vec3 albedo = uHasMap > 0.5 ? mix(graded, rawSmooth * 1.08, 0.42) : graded;
  if (splatMix > 0.01) {
    albedo = mix(albedo, splatTint, splatMix);
  }
  if (uDisplaceMars > 0.5) {
    float ridgeTint = clamp(vMarsRelief * 7.5, -0.35, 0.45);
    albedo = clamp(albedo * (1.0 + ridgeTint * 0.65) + vec3(0.08, 0.04, 0.02) * max(0.0, ridgeTint), 0.0, 1.0);
  }
  if (rayedRim > 0.01 && uBodyFeatureId > 7.5 && uBodyFeatureId < 8.5) {
    albedo = mix(albedo, vec3(0.92, 0.95, 0.98), rayedRim);
  }

  // Analytical soft eclipse shadows (Galilean moons on Jupiter, Moon on Earth)
  float eclipseShadow = 1.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uMoonShadowCount) break;
    vec4 ms = uMoonShadowPos[i];
    vec3 toMoon = ms.xyz - vWorldPos;
    float proj = dot(toMoon, L);
    if (proj > 0.0) {
      float perp = length(toMoon - L * proj);
      float pen = smoothstep(ms.w * 0.55, ms.w * 1.65, perp);
      eclipseShadow *= mix(0.10, 1.0, pen);
    }
  }

  // Soft terminator penumbra + Analytical Cavity AO
  float ndotlRaw = dot(N, L);
  float litMask = smoothstep(-0.06, 0.18, ndotlRaw);
  float ndotl = smoothstep(-0.05, 0.92, ndotlRaw) * eclipseShadow;
  float dayLit = max(ndotlRaw, 0.0) * eclipseShadow;

  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 42.0) * oceanMask * dayLit * 0.62;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  float rimWrap = fresnel * smoothstep(0.02, 0.62, ndotlRaw) * 0.22 * eclipseShadow;
  float darkRim = fresnel * (1.0 - litMask) * uShadowFill * 2.1;

  // Lightweight Wrap-Lighting Subsurface Scattering (Europa, Enceladus, Triton, Pluto, Titan, Venus)
  vec3 sssGlow = vec3(0.0);
  if (uSssStrength > 0.005) {
    float wrap = max(0.0, (ndotlRaw + 0.48) / 1.48);
    float backScatter = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
    sssGlow = mix(uMidTint, uHighlightTint, 0.72) * (wrap * 0.18 + backScatter * 0.42 * fresnel) * uSssStrength * eclipseShadow;
  }

  // Procedural curvature / Fresnel mineral edge wear (Sculta .glb NEOs, comets, ridges)
  vec3 edgeWearCol = vec3(0.0);
  if (uEdgeWearStrength > 0.005) {
    float ridgeMask = smoothstep(0.54, 0.86, procHeight) * smoothstep(0.25, 0.88, fresnel);
    edgeWearCol = mix(uHighlightTint, vec3(0.95, 0.96, 1.0), 0.5) * ridgeMask * uEdgeWearStrength * (0.28 + 0.72 * dayLit);
  }

  // Cheap 1-line analytical Planetshine / Earthshine bounce (no heavy GI!)
  float shineN = max(dot(N, normalize(uPlanetshineDir)), 0.0);
  vec3 planetshine = albedo * uPlanetshineColor * shineN * (1.0 - litMask * 0.65);

  float terminatorBand = exp(-pow((ndotlRaw - 0.02) * 8.0, 2.0));
  vec3 terminatorTint = (uDetectOcean > 0.5 || (uArchetype > 4.5 && uArchetype < 5.5))
    ? vec3(0.68, 0.34, 0.14) * terminatorBand * 0.12
    : vec3(0.0);

  float landPop = mix(1.24, 0.92, oceanMask);
  vec3 litRgb = albedo * (pow(ndotl, 0.95) * 0.92 * landPop * cavityAO)
    + uHighlightTint * rimWrap
    + vec3(0.75, 0.88, 1.0) * oceanSpec
    + sssGlow
    + edgeWearCol
    + terminatorTint;

  // Clamp solid lit diffuse strictly <= uMaxLuminance (0.92) so Bloom only halos true HDR emitters
  float maxCh = max(litRgb.r, max(litRgb.g, litRgb.b));
  if (maxCh > uMaxLuminance) {
    litRgb *= uMaxLuminance / maxCh;
  }

  vec3 darkFill = VOID_LINEAR
    + albedo * uShadowFill * cavityAO
    + planetshine
    + mix(uMidTint, vec3(0.45, 0.62, 0.85), 0.45) * darkRim;
  vec3 finalColor = mix(darkFill, litRgb, litMask);

  // Brief night-side storm lightning flashes on Jupiter (HDR > 1.0!)
  if (lightningEm > 0.05) {
    finalColor += vec3(0.72, 0.88, 1.45) * lightningEm * (1.0 - litMask);
  }

  // Glowing molten lava fissures (Io, 55 Cancri e, TRAPPIST-1b, WASP-12b) — HDR > 1.25
  if (lavaMask > 0.02) {
    float pulse = 0.84 + 0.16 * sin(uTime * 1.9 + pDir.x * 14.0 + pDir.z * 9.0);
    finalColor += vec3(1.92, 0.66, 0.14) * pow(lavaMask, 1.12) * pulse;
  }

  // Earth golden night-side city lights (HDR > 1.15)
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.08, -0.18, ndotlRaw);
    vec3 cityRaw = texture2D(uNightMap, uvSmooth).rgb;
    float cityLum = clamp(dot(cityRaw, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
    float cityPeak = smoothstep(0.08, 0.72, cityLum);
    vec3 goldCity = mix(vec3(1.05, 0.62, 0.18), vec3(1.75, 1.24, 0.58), cityPeak) * cityPeak;
    finalColor += goldCity * nightFactor;
  }

  float finalAlpha = uOpacity;
  if (uHasMap > 0.5 && uOpacity < 0.999) {
    float texA = texture2D(uMap, uvSmooth).a;
    // Alpha-masked torn atmospheric cloud edges for crisp silhouettes
    if (uAlphaMask > 0.5) {
      float edgeNoise = fbm3(pDir * 9.0 + vec3(uTime * 0.01));
      if (texA * (0.65 + 0.55 * edgeNoise) < 0.16) discard;
      texA = smoothstep(0.14, 0.62, texA);
    }
    finalAlpha *= texA;
  }

  gl_FragColor = vec4(finalColor, finalAlpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAsciiSurfaceMaterial(options: AsciiSurfaceOptions): AsciiSurfaceHandle {
  const tuning = getPresetAsciiTuning(options.preset ?? 'dark-ascii-rpg');
  const palette = options.palette ?? getCelestialPalette('asteroid');
  const displaceMode = options.displaceMode ?? (options.displaceMars ? 1 : 0);
  const uniforms: AsciiSurfaceHandle['uniforms'] = {
    uAtlas: { value: options.atlas },
    uMap: { value: null },
    uHasMap: { value: 0 },
    uSpecularMap: { value: null },
    uHasSpecularMap: { value: 0 },
    uNightMap: { value: null },
    uHasNightMap: { value: 0 },
    uBaseColor: { value: new THREE.Color(options.baseColor) },
    uShadowTint: { value: new THREE.Color(palette.shadowTint) },
    uMidTint: { value: new THREE.Color(palette.midTint) },
    uHighlightTint: { value: new THREE.Color(palette.highlightTint) },
    uOceanShadowTint: { value: new THREE.Color('#091926') },
    uOceanMidTint: { value: new THREE.Color(palette.oceanMidTint ?? '#4a8eb8') },
    uOceanHighlightTint: { value: new THREE.Color(palette.oceanHighlightTint ?? '#c4e8fa') },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: options.asciiIntensity ?? 0.72 },
    uDpr: { value: options.dpr ?? 1.0 },
    uCellSizeCss: { value: new THREE.Vector2(ASCII_CELL_WIDTH_PX, ASCII_CELL_HEIGHT_PX) },
    uCellScale: { value: options.cellScale ?? 1.0 },
    uCameraDistRatio: { value: 3.0 },
    uTrack: { value: options.track ?? 0 },
    uArchetype: { value: archetypeToShaderId(options.archetype) },
    uDetectOcean: { value: options.detectOcean ? 1 : 0 },
    uIsGas: { value: options.isGas ? 1 : 0 },
    uPreset: { value: tuning.mode },
    uAmbientFloor: { value: tuning.ambientFloor },
    uCellBgFill: { value: tuning.cellBgFill },
    uOpacity: { value: options.opacity ?? 1 },
    uMaxLuminance: { value: tuning.maxLuminance },
    uDisplaceMars: { value: options.displaceMars ? 1 : 0 },
    uDisplaceMode: { value: displaceMode },
    uBodyFeatureId: { value: options.bodyFeatureId ?? 0 },
    uShadowFill: { value: options.shadowFill ?? 0.032 },
    uMoonShadowPos: {
      value: [
        new THREE.Vector4(0, 0, 0, 1),
        new THREE.Vector4(0, 0, 0, 1),
        new THREE.Vector4(0, 0, 0, 1),
        new THREE.Vector4(0, 0, 0, 1),
      ],
    },
    uMoonShadowCount: { value: 0 },
    uPlanetshineDir: { value: new THREE.Vector3(0, -1, 0) },
    uPlanetshineColor: { value: new THREE.Color(0x000000) },
    uSssStrength: { value: options.sssStrength ?? 0 },
    uEdgeWearStrength: { value: options.edgeWearStrength ?? 0 },
    uAoStrength: { value: options.aoStrength ?? 0.62 },
    uFlowSpeed: { value: options.flowSpeed ?? 1.0 },
    uAlphaMask: { value: options.alphaMask ? 1 : 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ASCII_SURFACE_VERT,
    fragmentShader: ASCII_SURFACE_FRAG,
    transparent: options.transparent ?? false,
    depthWrite: options.depthWrite ?? true,
    side: options.side ?? THREE.FrontSide,
  });

  return { material, uniforms };
}

export interface AsciiRingHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uAtlas: { value: THREE.Texture };
    uMap: { value: THREE.Texture | null };
    uHasMap: { value: number };
    uShadowTint: { value: THREE.Color };
    uMidTint: { value: THREE.Color };
    uHighlightTint: { value: THREE.Color };
    uSunDirLocal: { value: THREE.Vector3 };
    uTime: { value: number };
    uAsciiIntensity: { value: number };
    uDpr: { value: number };
    uCellSizeCss: { value: THREE.Vector2 };
    uCellScale: { value: number };
    uPreset: { value: number };
    uInnerRadius: { value: number };
    uOuterRadius: { value: number };
    uMaxLuminance: { value: number };
    uRingStyle: { value: number }; // 0 = Saturn, 1 = Uranus, 2 = Neptune (Adams ring arcs)
  };
}

const ASCII_RING_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  vUv = uv;
  vLocalPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const ASCII_RING_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uShadowTint;
uniform vec3 uMidTint;
uniform vec3 uHighlightTint;
uniform vec3 uSunDirLocal;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;
uniform float uCellScale;
uniform float uPreset;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uMaxLuminance;
uniform float uRingStyle;

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  float r = length(vLocalPos.xy);
  float rNorm = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
  float phi = atan(vLocalPos.y, vLocalPos.x);

  float bandC = smoothstep(0.0, 0.08, rNorm) * (1.0 - smoothstep(0.18, 0.23, rNorm)) * 0.34;
  float bandB = smoothstep(0.19, 0.24, rNorm) * (1.0 - smoothstep(0.545, 0.565, rNorm)) * 0.96;
  float cassiniGap = 1.0 - smoothstep(0.012, 0.036, abs(rNorm - 0.585));
  float bandA = smoothstep(0.605, 0.632, rNorm) * (1.0 - smoothstep(0.93, 0.975, rNorm)) * 0.72;
  float enckeGap = 1.0 - smoothstep(0.004, 0.012, abs(rNorm - 0.848));
  float ringF = exp(-pow((rNorm - 0.985) * 95.0, 2.0)) * 0.32;

  float fineRinglets = 0.76
    + 0.16 * sin(rNorm * 145.0)
    + 0.10 * sin(rNorm * 320.0 + 1.2)
    + 0.05 * sin(rNorm * 610.0);

  // Crisp alpha-masked ringlet microstructure
  float procAlpha = clamp(
    ((bandC + bandB + bandA) * fineRinglets + ringF)
    * (1.0 - cassiniGap * 0.94)
    * (1.0 - enckeGap * 0.86),
    0.0,
    1.0
  );

  if (uRingStyle > 0.5 && uRingStyle < 1.5) {
    // Uranus: razor-sharp icy narrow ringlets
    float epsRing = exp(-pow((rNorm - 0.84) * 58.0, 2.0)) * 0.88;
    float midRings = smoothstep(0.45, 0.88, sin(rNorm * 92.0) * 0.5 + 0.5) * 0.42;
    procAlpha = clamp(max(epsRing, midRings) * smoothstep(0.02, 0.09, rNorm) * smoothstep(1.0, 0.92, rNorm), 0.0, 1.0);
  } else if (uRingStyle >= 1.5) {
    // Neptune: faint Le Verrier ring + brighter icy Adams ring with Libertad/Egalité arcs
    float leVerrier = exp(-pow((rNorm - 0.28) * 44.0, 2.0)) * 0.26;
    float adamsArc = 0.45 + 0.55 * smoothstep(0.15, 0.88, sin(phi * 3.0 + 0.7));
    float adams = exp(-pow((rNorm - 0.86) * 52.0, 2.0)) * 0.72 * adamsArc;
    procAlpha = clamp(leVerrier + adams, 0.0, 1.0);
  }

  vec4 tex = uHasMap > 0.5
    ? texture2D(uMap, vec2(rNorm, 0.5))
    : vec4(0.92, 0.86, 0.72, procAlpha);

  float alpha = uHasMap > 0.5
    ? clamp(mix(procAlpha, tex.a, 0.45) * (1.0 - cassiniGap * 0.92) * (1.0 - enckeGap * 0.84), 0.0, 1.0)
    : procAlpha;

  // Sharp alpha-cutoff for crisp ringlets & divisions
  if (alpha < 0.045) discard;

  // Analytical soft penumbra shadow cast by planet unit sphere onto ring plane
  vec3 p = vLocalPos;
  vec3 L = normalize(uSunDirLocal);
  float proj = dot(p, L);
  float shadow = 1.0;
  if (proj < 0.0) {
    vec3 closest = p - L * proj;
    shadow = smoothstep(0.95, 1.06, length(closest));
  }
  float lit = mix(0.012, 1.0, shadow);

  float rawLum = clamp(mix(dot(tex.rgb, vec3(0.299, 0.587, 0.114)), procAlpha, 0.35), 0.0, 1.0);
  vec3 gradedCol = rawLum < 0.5
    ? mix(uShadowTint, uMidTint, rawLum * 2.0)
    : mix(uMidTint, uHighlightTint, (rawLum - 0.5) * 2.0);
  vec3 ringColor = mix(gradedCol, tex.rgb * 1.08, uHasMap > 0.5 ? 0.36 : 0.0);

  vec3 finalColor = ringColor * lit * (0.86 + 0.14 * fineRinglets);
  float maxC = max(finalColor.r, max(finalColor.g, finalColor.b));
  if (maxC > uMaxLuminance) finalColor *= uMaxLuminance / maxC;

  gl_FragColor = vec4(finalColor, alpha * 0.92);
  #include <logdepthbuf_fragment>
}
`;

export function createAsciiRingMaterial(
  atlas: THREE.Texture,
  innerRadius: number,
  outerRadius: number,
  preset: VisualPreset,
  asciiIntensity: number,
  dpr = 1.0,
  palette: CelestialPalette = getCelestialPalette('saturn-ring'),
  ringStyle: 0 | 1 | 2 = 0,
): AsciiRingHandle {
  const tuning = getPresetAsciiTuning(preset);
  const uniforms: AsciiRingHandle['uniforms'] = {
    uAtlas: { value: atlas },
    uMap: { value: null },
    uHasMap: { value: 0 },
    uShadowTint: { value: new THREE.Color(palette.shadowTint) },
    uMidTint: { value: new THREE.Color(palette.midTint) },
    uHighlightTint: { value: new THREE.Color(palette.highlightTint) },
    uSunDirLocal: { value: new THREE.Vector3(1, 0.1, 0.3).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: asciiIntensity },
    uDpr: { value: dpr },
    uCellSizeCss: { value: new THREE.Vector2(ASCII_CELL_WIDTH_PX, ASCII_CELL_HEIGHT_PX) },
    uCellScale: { value: 1.0 },
    uPreset: { value: tuning.mode },
    uInnerRadius: { value: innerRadius },
    uOuterRadius: { value: outerRadius },
    uMaxLuminance: { value: 0.90 },
    uRingStyle: { value: ringStyle },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ASCII_RING_VERT,
    fragmentShader: ASCII_RING_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}

export interface AtmosphereHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uIntensity: { value: number };
    uPower: { value: number };
  };
}

const ATMO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const ATMO_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uColor;
uniform vec3 uSunDir;
uniform float uIntensity;
uniform float uPower;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float rim = pow(facing, uPower);
  float sunWrap = smoothstep(-0.04, 0.56, dot(N, L));
  float alpha = rim * sunWrap * uIntensity;
  if (alpha < 0.005) discard;

  vec3 glow = uColor * alpha * 0.92;
  gl_FragColor = vec4(glow, alpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAtmosphereMaterial(
  colorHex: string = NOCTURNAL_VOID_HEX,
  intensity = 0.72,
  power = 3.2,
): AtmosphereHandle {
  const uniforms: AtmosphereHandle['uniforms'] = {
    uColor: { value: new THREE.Color(colorHex) },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uIntensity: { value: intensity },
    uPower: { value: power },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ATMO_VERT,
    fragmentShader: ATMO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  return { material, uniforms };
}
