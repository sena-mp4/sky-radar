/**
 * High-contrast linear-HDR Surface, Ring, and sunlit Fresnel Atmosphere shaders.
 * Designed for the Unified Full-Screen `AsciiPostEffect` lens:
 *  - ZERO per-object cell snapping or UV blockiness (razor-sharp at 0% ASCII AND 100% ASCII).
 *  - TRUE linear `#030508` void shadow (`vec3(0.0009, 0.0015, 0.0024)`), eliminating teal/navy
 *    wash on unlit night hemispheres of Saturn, Mars, Earth, and every world.
 *  - Rich GPU multi-octave procedural surface relief (craters, canyons, lava fissures,
 *    ice fractures, hycean oceans, gas bands) with crisp normal perturbation.
 *  - Warm HDR golden night city lights on Earth (`> 1.1` linear) and glowing lava fissures
 *    on Io / 55 Cancri e / TRAPPIST-1b / WASP-12b.
 *  - Razor-sharp analytical Saturn/Uranus rings (C/B/Cassini/A/Encke divisions + planet shadow).
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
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
  shadowFill?: number;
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
    uShadowFill: { value: number };
  };
}

const ASCII_SURFACE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

uniform float uDisplaceMars;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;
varying float vMarsRelief;

void main() {
  vUv = uv;
  vec3 pDir = normalize(position);
  vLocalDir = pDir;

  vec3 displaced = position;
  vec3 modNormal = normal;
  float relief = 0.0;

  if (uDisplaceMars > 0.5) {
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
    float dLat = lat - (-0.2426); // -13.9°
    float dLon = lon - (-1.0332); // -59.2°
    float canyonLen = exp(-pow(dLon / 0.34, 4.0));
    float canyonWid = exp(-pow(dLat / 0.045, 2.0));
    float canyonH = -0.044 * canyonLen * canyonWid;

    // 4. Subtle planetary harmonic relief micro-undulation
    float undul = 0.008 * sin(pDir.x * 13.0) * cos(pDir.z * 11.0) * sin(pDir.y * 9.0);

    relief = olympusH + tharsisH + canyonH + undul;
    displaced = position * (1.0 + relief);

    // Tilt vertex normal gently outward along Olympus Mons flanks & inward across canyon walls
    vec3 tOly = pDir - olympusDir * dot(pDir, olympusDir);
    float tLen = length(tOly);
    if (tLen > 0.0005 && dOlympus < 0.32) {
      vec3 slopeDir = tOly / tLen;
      float slope = (shield * 0.85 - caldera * 1.45) * sign(dOlympus - 0.022);
      modNormal = normalize(normal - slopeDir * slope * 0.55);
    }
    if (canyonLen > 0.1 && abs(dLat) < 0.12) {
      modNormal = normalize(modNormal + vec3(0.0, dLat > 0.0 ? -1.0 : 1.0, 0.0) * (canyonLen * canyonWid * 0.55));
    }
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
uniform float uShadowFill;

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

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 pDir = normalize(vLocalDir);

  float procHeight = 0.5;
  float lavaMask = 0.0;
  float procOcean = 0.0;
  float procBoost = 0.0;

  // High-contrast GPU procedural relief detail for Mars, Moon, dwarfs, asteroids, & exoplanets
  if (uArchetype > 0.5) {
    float eps = 0.022;
    float hBase = 0.5;
    float bumpStrength = 0.65;
    if (uArchetype < 1.5) {
      // rocky-cratered (Moon, Mercury, Ceres, asteroids)
      float craters = abs(noise3(pDir * 9.5) * 2.0 - 1.0);
      float micro = noise3(pDir * 24.0);
      float rim = smoothstep(0.16, 0.44, craters);
      hBase = fbm3(pDir * 5.0) * 0.55 + rim * 0.30 + micro * 0.15;
      procBoost = (hBase - 0.5) * 0.72;
      bumpStrength = 0.85;
    } else if (uArchetype < 2.5) {
      // martian-canyon (Mars, Makemake, Sedna, Kepler-186f)
      float ridge = 1.0 - abs(fbm3(pDir * 4.2) * 2.0 - 1.0);
      float fine = fbm3(pDir * 11.5);
      hBase = ridge * 0.58 + fine * 0.42;
      procBoost = (hBase - 0.46) * 0.78;
      bumpStrength = 0.88;
    } else if (uArchetype < 3.5) {
      // icy-fractured (Europa, Enceladus, Pluto, Eris, Triton)
      float crack = 1.0 - abs(noise3(pDir * 13.0 + fbm3(pDir * 4.2) * 1.8) * 2.0 - 1.0);
      hBase = fbm3(pDir * 3.8) * 0.5 + (1.0 - smoothstep(0.74, 0.96, crack)) * 0.5;
      procBoost = (hBase - 0.45) * 0.62;
      bumpStrength = 0.72;
    } else if (uArchetype < 4.5) {
      // volcanic-lava (Io, 55 Cancri e, TRAPPIST-1b, WASP-12b)
      float fissure = abs(fbm3(pDir * 5.6 + vec3(uTime * 0.012)) * 2.0 - 1.0);
      lavaMask = 1.0 - smoothstep(0.05, 0.24, fissure);
      hBase = fbm3(pDir * 5.0) * 0.78 + (1.0 - lavaMask) * 0.22;
      procBoost = (hBase - 0.48) * 0.58;
      bumpStrength = 0.65;
    } else if (uArchetype < 5.5) {
      // hycean-ocean (TRAPPIST-1e, Kepler-452b, Kepler-22b, K2-18 b)
      float cont = fbm3(pDir * 3.1);
      procOcean = 1.0 - smoothstep(0.45, 0.55, cont);
      hBase = cont * 0.68 + fbm3(pDir * 10.0) * 0.32;
      procBoost = (hBase - 0.48) * 0.58;
      bumpStrength = 0.55;
    } else if (uArchetype < 6.5) {
      // gas-banded (Jupiter, Saturn, Uranus, Neptune, HD 189733 b, 51 Pegasi b)
      float warp = fbm3(pDir * 3.4 + vec3(uTime * 0.012, 0.0, 0.0));
      hBase = 0.5 + 0.36 * sin(pDir.y * 24.0 + warp * 5.5) + 0.14 * sin(pDir.y * 54.0 - warp * 3.2);
      procBoost = (hBase - 0.5) * 0.56;
      bumpStrength = 0.18;
    } else {
      // hazy-amber (Venus, Titan)
      float swirl = fbm3(pDir * 3.8 + vec3(uTime * 0.008, -uTime * 0.006, 0.0));
      hBase = 0.5 + 0.28 * sin(pDir.y * 12.0 + swirl * 4.4) + 0.22 * swirl;
      procBoost = (hBase - 0.5) * 0.46;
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

  vec2 uvSmooth = vUv;
  if (uIsGas > 0.5) {
    float drift = uTime * 0.004 * (0.6 + 0.8 * abs(vLocalDir.y));
    uvSmooth.x = fract(uvSmooth.x + drift);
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

  // Boost surface contrast on Earth, Mars, Moon, and sculpted asteroids so silhouettes read razor-sharp
  float rawLum = dot(rawSmooth, vec3(0.299, 0.587, 0.114));
  float contrastLum = clamp(smoothstep(0.04, 0.86, rawLum + procBoost * 0.35), 0.0, 1.0);
  // Blend authentic texture hue with rich nocturnal planetary grading
  vec3 graded = gradeToCelestialPalette(
    rawSmooth, contrastLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );
  vec3 albedo = uHasMap > 0.5 ? mix(graded, rawSmooth * 1.08, 0.42) : graded;

  // Subtle Martian relief tint around Olympus Mons summit / Valles Marineris floor
  if (uDisplaceMars > 0.5) {
    float ridgeTint = clamp(vMarsRelief * 7.5, -0.35, 0.45);
    albedo = clamp(albedo * (1.0 + ridgeTint * 0.65) + vec3(0.08, 0.04, 0.02) * max(0.0, ridgeTint), 0.0, 1.0);
  }

  // Strict Lambert + subtle starlight/silhouette rim so dark-side moons/NEOs/exoplanets remain legible
  float ndotlRaw = dot(N, L);
  float litMask = smoothstep(-0.04, 0.16, ndotlRaw);
  float ndotl = smoothstep(-0.04, 0.92, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);

  // Subtle sunlit limb Fresnel & ocean specular glint
  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 42.0) * oceanMask * dayLit * 0.62;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  float rimWrap = fresnel * smoothstep(0.02, 0.62, ndotlRaw) * 0.22;
  float darkRim = fresnel * (1.0 - litMask) * uShadowFill * 2.1;
  float terminatorBand = exp(-pow((ndotlRaw - 0.02) * 8.0, 2.0));
  vec3 terminatorTint = (uDetectOcean > 0.5 || (uArchetype > 4.5 && uArchetype < 5.5))
    ? vec3(0.68, 0.34, 0.14) * terminatorBand * 0.12
    : vec3(0.0);

  float landPop = mix(1.24, 0.92, oceanMask);
  vec3 litRgb = albedo * (pow(ndotl, 0.95) * 0.92 * landPop)
    + uHighlightTint * rimWrap
    + vec3(0.75, 0.88, 1.0) * oceanSpec
    + terminatorTint;

  // Clamp solid lit diffuse strictly <= uMaxLuminance (0.92) so Bloom only halos true HDR emitters
  float maxCh = max(litRgb.r, max(litRgb.g, litRgb.b));
  if (maxCh > uMaxLuminance) {
    litRgb *= uMaxLuminance / maxCh;
  }

  vec3 darkFill = VOID_LINEAR + albedo * uShadowFill + mix(uMidTint, vec3(0.45, 0.62, 0.85), 0.45) * darkRim;
  vec3 finalColor = mix(darkFill, litRgb, litMask);

  // Glowing molten lava fissures (Io, 55 Cancri e, TRAPPIST-1b, WASP-12b) — HDR > 1.0
  if (lavaMask > 0.02) {
    float pulse = 0.84 + 0.16 * sin(uTime * 1.9 + pDir.x * 14.0 + pDir.z * 9.0);
    finalColor += vec3(1.85, 0.62, 0.12) * pow(lavaMask, 1.15) * pulse;
  }

  // Earth golden night-side city lights (HDR > 1.15 so they ignite crisp warm ASCII + gentle Bloom!)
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
    finalAlpha *= texture2D(uMap, uvSmooth).a;
  }

  gl_FragColor = vec4(finalColor, finalAlpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAsciiSurfaceMaterial(options: AsciiSurfaceOptions): AsciiSurfaceHandle {
  const tuning = getPresetAsciiTuning(options.preset ?? 'dark-ascii-rpg');
  const palette = options.palette ?? getCelestialPalette('asteroid');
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
    uShadowFill: { value: options.shadowFill ?? 0.032 },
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

varying vec2 vUv;
varying vec3 vLocalPos;

void main() {
  // Smooth continuous radial sampling — ZERO Minecraft blockiness at 0% ASCII!
  float r = length(vLocalPos.xy);
  float rNorm = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);

  // Authentic multi-band ring architecture: D-inner fade, translucent C, bright B,
  // crisp Cassini Division (~0.58), A band, razor-sharp Encke Gap (~0.845), subtle F edge
  float bandC = smoothstep(0.0, 0.08, rNorm) * (1.0 - smoothstep(0.18, 0.23, rNorm)) * 0.34;
  float bandB = smoothstep(0.19, 0.24, rNorm) * (1.0 - smoothstep(0.545, 0.565, rNorm)) * 0.96;
  float cassiniGap = 1.0 - smoothstep(0.012, 0.036, abs(rNorm - 0.585));
  float bandA = smoothstep(0.605, 0.632, rNorm) * (1.0 - smoothstep(0.93, 0.975, rNorm)) * 0.72;
  float enckeGap = 1.0 - smoothstep(0.004, 0.012, abs(rNorm - 0.848));
  float ringF = exp(-pow((rNorm - 0.985) * 95.0, 2.0)) * 0.32;

  float fineRinglets = 0.78
    + 0.14 * sin(rNorm * 145.0)
    + 0.08 * sin(rNorm * 320.0 + 1.2)
    + 0.04 * sin(rNorm * 610.0);

  float procAlpha = clamp(
    ((bandC + bandB + bandA) * fineRinglets + ringF)
    * (1.0 - cassiniGap * 0.94)
    * (1.0 - enckeGap * 0.86),
    0.0,
    1.0
  );

  vec4 tex = uHasMap > 0.5
    ? texture2D(uMap, vec2(rNorm, 0.5))
    : vec4(0.92, 0.86, 0.72, procAlpha);

  float alpha = uHasMap > 0.5
    ? clamp(mix(procAlpha, tex.a, 0.45) * (1.0 - cassiniGap * 0.92) * (1.0 - enckeGap * 0.84), 0.0, 1.0)
    : procAlpha;

  if (alpha < 0.025) discard;

  // Analytical shadow cast by planet unit sphere onto ring plane (pure dark void behind planet)
  vec3 p = vLocalPos;
  vec3 L = normalize(uSunDirLocal);
  float proj = dot(p, L);
  float shadow = 1.0;
  if (proj < 0.0) {
    vec3 closest = p - L * proj;
    shadow = smoothstep(0.96, 1.05, length(closest));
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

  // Strictly sunlit atmospheric crescent — zero teal/navy wash on unlit hemisphere!
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float rim = pow(facing, uPower);
  float sunWrap = smoothstep(-0.02, 0.56, dot(N, L));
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
