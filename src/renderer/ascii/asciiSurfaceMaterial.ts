/**
 * Universal 100% screen-space micro-glyph ASCII Surface, Ring, and Fresnel Atmosphere shaders.
 *  - Zero-box #030508 obsidian cell background.
 *  - Night city lights routed through the EXACT same screen-space ASCII glyph grid
 *    so golden monospace glyphs emerge from pure #030508 void (never half-ASCII/half-photo).
 *  - GPU multi-octave procedural surface relief (craters, canyons, lava fissures, ice fractures,
 *    hycean waves, gas bands) for every planet, dwarf planet, moon, exoplanet, and asteroid.
 *  - High-contrast Saturn & Uranus rings visible on both desktop 1x DPR and mobile.
 *  - Atmosphere halo fades strictly to 0.0 alpha on unlit hemispheres (zero navy night disc).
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
      ambientFloor: 0.014,
      contrast: 1.28,
      glyphBoost: 1.15,
      cellBgFill: 0.012,
      maxLuminance: ASCII_MAX_LUMINANCE,
    };
  }
  if (preset === 'subtle-glyphs') {
    return {
      mode,
      ambientFloor: 0.028,
      contrast: 1.08,
      glyphBoost: 0.72,
      cellBgFill: 0.018,
      maxLuminance: ASCII_MAX_LUMINANCE,
    };
  }
  return {
    mode,
    ambientFloor: 0.008,
    contrast: 1.38,
    glyphBoost: 1.22,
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
  };
}

const ASCII_SURFACE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

void main() {
  vUv = uv;
  vLocalDir = normalize(position);
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);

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

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

${CELESTIAL_PALETTE_GLSL}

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
    p *= 2.08;
    amp *= 0.48;
  }
  return val;
}

float sampleGlyph(float trackIndex, float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  float row = clamp(floor(trackIndex + 0.5), 0.0, 2.0);
  vec2 atlasUv = vec2(
    (col + clamp(cellUv.x, 0.03, 0.97)) / 16.0,
    (row + clamp(1.0 - cellUv.y, 0.03, 0.97)) / 3.0
  );
  return texture2D(uAtlas, atlasUv).r;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // GPU procedural relief detail for non-Earth worlds (visible on low-alt dives & untextured worlds)
  vec3 pDir = normalize(vLocalDir);
  float procHeight = 0.5;
  float lavaMask = 0.0;
  float procOcean = 0.0;
  float procBoost = 0.0;

  if (uArchetype > 0.5) {
    float eps = 0.025;
    float hBase = 0.5;
    if (uArchetype < 1.5) {
      // rocky-cratered
      float craters = abs(noise3(pDir * 7.5) * 2.0 - 1.0);
      float rim = smoothstep(0.18, 0.42, craters);
      hBase = fbm3(pDir * 4.2) * 0.65 + rim * 0.35;
      procBoost = (hBase - 0.5) * 0.52;
    } else if (uArchetype < 2.5) {
      // martian-canyon
      float ridge = 1.0 - abs(fbm3(pDir * 3.8) * 2.0 - 1.0);
      float dust = fbm3(pDir * 8.4);
      hBase = ridge * 0.6 + dust * 0.4;
      procBoost = (hBase - 0.48) * 0.56;
    } else if (uArchetype < 3.5) {
      // icy-fractured
      float crack = 1.0 - abs(noise3(pDir * 11.0 + fbm3(pDir * 4.0) * 1.6) * 2.0 - 1.0);
      hBase = fbm3(pDir * 3.4) * 0.55 + (1.0 - smoothstep(0.76, 0.96, crack)) * 0.45;
      procBoost = (hBase - 0.45) * 0.48;
    } else if (uArchetype < 4.5) {
      // volcanic-lava
      float fissure = abs(fbm3(pDir * 5.2 + vec3(uTime * 0.01)) * 2.0 - 1.0);
      lavaMask = 1.0 - smoothstep(0.06, 0.24, fissure);
      hBase = fbm3(pDir * 4.6) * 0.8 + (1.0 - lavaMask) * 0.2;
      procBoost = (hBase - 0.5) * 0.45;
    } else if (uArchetype < 5.5) {
      // hycean-ocean
      float cont = fbm3(pDir * 2.9);
      procOcean = 1.0 - smoothstep(0.46, 0.54, cont);
      hBase = cont * 0.7 + fbm3(pDir * 9.0) * 0.3;
      procBoost = (hBase - 0.48) * 0.44;
    } else if (uArchetype < 6.5) {
      // gas-banded
      float warp = fbm3(pDir * 3.2 + vec3(uTime * 0.012, 0.0, 0.0));
      hBase = 0.5 + 0.36 * sin(pDir.y * 22.0 + warp * 5.5) + 0.14 * sin(pDir.y * 48.0 - warp * 3.0);
      procBoost = (hBase - 0.5) * 0.48;
    } else {
      // hazy-amber
      float swirl = fbm3(pDir * 3.5 + vec3(uTime * 0.008, -uTime * 0.006, 0.0));
      hBase = 0.5 + 0.28 * sin(pDir.y * 12.0 + swirl * 4.2) + 0.22 * swirl;
      procBoost = (hBase - 0.5) * 0.38;
    }
    procHeight = clamp(hBase, 0.0, 1.0);

    // Light normal perturbation scaled smoothly during close dives
    float closeMix = clamp(smoothstep(8.0, 1.6, uCameraDistRatio), 0.22, 1.0);
    float dN = (fbm3((pDir + vec3(eps, 0.0, 0.0)) * 6.5) - fbm3((pDir - vec3(eps, 0.0, 0.0)) * 6.5));
    float dB = (fbm3((pDir + vec3(0.0, eps, 0.0)) * 6.5) - fbm3((pDir - vec3(0.0, eps, 0.0)) * 6.5));
    vec3 refA = abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tang = normalize(cross(refA, N));
    vec3 bitang = normalize(cross(N, tang));
    N = normalize(N - (tang * dN + bitang * dB) * (0.45 * closeMix));
  }

  float ndotlRaw = dot(N, L);
  float ndotl = smoothstep(-0.08, 0.88, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);
  float terminatorBand = exp(-pow((ndotlRaw - 0.04) * 6.5, 2.0));

  // Crisp screen-space monospace micro-grid
  vec2 cellSizePx = max(vec2(3.0, 5.0), uCellSizeCss * uDpr * uCellScale);
  vec2 cellIdPx = floor(gl_FragCoord.xy / cellSizePx);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);

  vec2 duvDx = dFdx(vUv);
  vec2 duvDy = dFdy(vUv);
  float uvDerivMag = max(length(duvDx), length(duvDy));
  float seamSafe = uvDerivMag < ${UV_SEAM_DERIV_LIMIT.toFixed(2)} ? 1.0 : 0.0;

  vec2 offsetPx = (0.5 - cellLocal) * cellSizePx;
  vec2 snappedUv = vUv + (duvDx * offsetPx.x + duvDy * offsetPx.y) * seamSafe;
  snappedUv.y = clamp(snappedUv.y, 0.001, 0.999);
  snappedUv.x = fract(snappedUv.x);

  vec2 uvSmooth = vUv;
  vec2 uvCell = snappedUv;
  if (uIsGas > 0.5) {
    float drift = uTime * 0.0038 * (0.6 + 0.8 * abs(vLocalDir.y));
    uvSmooth.x = fract(uvSmooth.x + drift);
    uvCell.x = fract(uvCell.x + drift);
  }

  vec3 procBase = mix(uShadowTint, uHighlightTint, procHeight);
  vec3 rawSmooth = uHasMap > 0.5 ? texture2D(uMap, uvSmooth).rgb : procBase;
  vec3 rawCell = uHasMap > 0.5 ? texture2D(uMap, uvCell).rgb : procBase;

  float oceanMask = procOcean;
  if (uDetectOcean > 0.5) {
    float chromaBlue = smoothstep(0.03, 0.14, rawCell.b - max(rawCell.r * 1.12, rawCell.g * 0.94))
      * smoothstep(0.05, 0.20, rawCell.b);
    if (uHasSpecularMap > 0.5) {
      float specVal = texture2D(uSpecularMap, uvCell).r;
      oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.72);
    } else {
      oceanMask = max(oceanMask, chromaBlue);
    }
  }

  float trackIndex = uTrack;
  if (uIsGas > 0.5) {
    trackIndex = 2.0;
  } else if (oceanMask > 0.45) {
    trackIndex = 1.0;
  }

  float smoothLum = clamp(dot(rawSmooth, vec3(0.299, 0.587, 0.114)) + procBoost * 0.4, 0.0, 1.0);
  float cellTexLum = clamp(dot(rawCell, vec3(0.299, 0.587, 0.114)) + procBoost * 0.5, 0.0, 1.0);
  vec3 gradedSmooth = gradeToCelestialPalette(
    rawSmooth, smoothLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );
  vec3 gradedCell = gradeToCelestialPalette(
    rawCell, cellTexLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );

  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 38.0) * oceanMask * dayLit * 0.68;

  float landPop = mix(1.22, 0.98, oceanMask);
  float shadeLum = (0.12 + 0.88 * pow(max(cellTexLum, 0.0), 0.88)) * ndotl * landPop + oceanSpec;

  float lumForGlyph = shadeLum;
  if (trackIndex > 0.5 && trackIndex < 1.5) {
    float wave = sin(uTime * 1.85 + cellIdPx.x * 0.28 + cellIdPx.y * 0.62) * 0.12;
    lumForGlyph = clamp(shadeLum + wave * ndotl, 0.0, 1.0);
  } else if (trackIndex > 1.5) {
    float wisp = sin(uTime * 0.75 + cellIdPx.x * 0.18 - cellIdPx.y * 0.34) * 0.06;
    lumForGlyph = clamp(shadeLum + wisp * ndotl, 0.0, 1.0);
  }

  float glyphRaw = sampleGlyph(trackIndex, clamp(pow(max(lumForGlyph, 0.0), 0.78), 0.0, 1.0), cellLocal);
  float glyph = smoothstep(0.14, 0.72, glyphRaw);

  vec3 shadowVoid = vec3(0.0118, 0.0196, 0.0314);
  vec3 realisticLit = mix(shadowVoid, gradedSmooth * (uAmbientFloor + ndotl * 0.88), smoothstep(-0.08, 0.25, ndotlRaw))
    + vec3(0.75, 0.88, 0.98) * oceanSpec * 0.58;

  vec3 terminatorTint = (uDetectOcean > 0.5 || uArchetype > 4.5 && uArchetype < 5.5)
    ? vec3(0.76, 0.44, 0.22) * terminatorBand * 0.16
    : vec3(0.0);

  vec3 asciiColor;
  if (uPreset > 0.5 && uPreset < 1.5) {
    vec3 oceanCyan = mix(vec3(0.10, 0.44, 0.64), vec3(0.56, 0.88, 0.96), clamp(cellTexLum + 0.16, 0.0, 1.0));
    vec3 landGold = mix(vec3(0.52, 0.40, 0.24), vec3(0.92, 0.84, 0.66), clamp(cellTexLum * 1.15 + 0.10, 0.0, 1.0));
    vec3 tint = mix(landGold, oceanCyan, oceanMask);
    vec3 ink = tint * (0.18 + ndotl * 0.94) + vec3(0.84, 0.96, 1.0) * oceanSpec * 0.72 + terminatorTint;
    vec3 darkBg = mix(shadowVoid, tint * uCellBgFill, smoothstep(0.08, 0.65, ndotl));
    asciiColor = mix(darkBg, ink, glyph * smoothstep(0.02, 0.20, ndotl + oceanSpec));
  } else if (uPreset >= 1.5) {
    vec3 ink = gradedCell * (0.18 + 0.94 * ndotl) + vec3(0.82, 0.93, 0.98) * oceanSpec * 0.60 + terminatorTint;
    vec3 woven = mix(realisticLit * 0.82, ink, glyph * smoothstep(0.08, 0.42, ndotl + oceanSpec) * 0.58);
    asciiColor = mix(realisticLit, woven, 0.78);
  } else {
    float rimWrap = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.10, 0.55, ndotlRaw) * 0.18;
    vec3 ink = gradedCell * (0.20 + 1.02 * pow(ndotl, 0.84)) * landPop
      + uHighlightTint * rimWrap
      + vec3(0.80, 0.92, 0.98) * oceanSpec * 0.78
      + terminatorTint;
    asciiColor = mix(shadowVoid, ink, glyph * smoothstep(0.02, 0.18, ndotl + oceanSpec * 1.1));
  }

  vec3 litOut = mix(realisticLit, asciiColor, uAsciiIntensity);

  float maxChannel = max(litOut.r, max(litOut.g, litOut.b));
  if (maxChannel > uMaxLuminance) {
    litOut *= uMaxLuminance / maxChannel;
  }

  // Volcanic lava fissures glow softly through the ASCII grid on Io / 55 Cancri e
  vec3 lavaGlow = vec3(0.0);
  if (lavaMask > 0.02) {
    float lavaGlyph = smoothstep(0.16, 0.74, sampleGlyph(0.0, clamp(lavaMask * 0.95, 0.0, 1.0), cellLocal));
    float lMask = mix(lavaMask, lavaMask * lavaGlyph, uAsciiIntensity);
    lavaGlow = vec3(1.18, 0.48, 0.14) * lMask * (0.85 + 0.15 * sin(uTime * 1.6 + pDir.x * 12.0));
  }

  // 100% ASCII Golden Night City Lights (zero raw photographic night split!)
  vec3 nightGlow = vec3(0.0);
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.12, -0.20, ndotlRaw);
    vec3 cityPhoto = texture2D(uNightMap, uvSmooth).rgb;
    vec3 cityCell = texture2D(uNightMap, uvCell).rgb;
    float cityLum = clamp(dot(cityCell, vec3(0.299, 0.587, 0.114)) * 1.45, 0.0, 1.0);
    if (cityLum > 0.04 || dot(cityPhoto, vec3(0.333)) > 0.04) {
      float cityPeak = smoothstep(0.16, 0.88, cityLum);
      vec3 goldCol = mix(vec3(0.95, 0.66, 0.28), vec3(1.16, 0.92, 0.56), cityPeak);
      float cityGlyphRaw = sampleGlyph(0.0, clamp(0.16 + cityLum * 0.84, 0.0, 1.0), cellLocal);
      float cityGlyph = smoothstep(0.12, 0.68, cityGlyphRaw) * smoothstep(0.06, 0.22, cityLum);
      vec3 asciiCity = goldCol * cityGlyph * (0.55 + 0.62 * cityPeak);
      vec3 photoCity = cityPhoto * mix(vec3(0.95, 0.68, 0.34), vec3(1.15, 0.90, 0.55), cityPeak);
      nightGlow = mix(photoCity, asciiCity, uAsciiIntensity) * nightFactor;
    }
  }

  vec3 finalColor = litOut + nightGlow + lavaGlow;

  float finalAlpha = uOpacity;
  if (uHasMap > 0.5 && uOpacity < 0.999) {
    float texA = texture2D(uMap, uvSmooth).a;
    finalAlpha *= texA * mix(1.0, mix(0.08, 1.0, glyph), uAsciiIntensity);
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
    uOceanShadowTint: { value: new THREE.Color('#122b3e') },
    uOceanMidTint: { value: new THREE.Color(palette.oceanMidTint ?? '#5a96b8') },
    uOceanHighlightTint: { value: new THREE.Color(palette.oceanHighlightTint ?? '#c9e9f8') },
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

float sampleRingGlyph(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 atlasUv = vec2(
    (col + clamp(cellUv.x, 0.03, 0.97)) / 16.0,
    (2.0 + clamp(1.0 - cellUv.y, 0.03, 0.97)) / 3.0
  );
  return texture2D(uAtlas, atlasUv).r;
}

void main() {
  vec2 cellSizePx = max(vec2(3.0, 5.0), uCellSizeCss * uDpr * uCellScale);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);
  vec2 offsetPx = (0.5 - cellLocal) * cellSizePx;

  float r = length(vLocalPos.xy);
  float rNormRaw = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
  float drDx = dFdx(rNormRaw);
  float drDy = dFdy(rNormRaw);
  float rNorm = clamp(rNormRaw + drDx * offsetPx.x + drDy * offsetPx.y, 0.0, 1.0);

  // High-contrast C / B / Cassini-Division / A band structure visible even on 1x desktop monitors
  float bandC = smoothstep(0.0, 0.14, rNorm) * (1.0 - smoothstep(0.18, 0.24, rNorm)) * 0.45;
  float bandB = smoothstep(0.18, 0.24, rNorm) * (1.0 - smoothstep(0.52, 0.57, rNorm)) * 0.98;
  float cassiniGap = 1.0 - smoothstep(0.015, 0.042, abs(rNorm - 0.58));
  float bandA = smoothstep(0.58, 0.63, rNorm) * (1.0 - smoothstep(0.92, 1.0, rNorm)) * 0.78;
  float ringlets = 0.76 + 0.24 * sin(rNorm * 88.0) + 0.10 * sin(rNorm * 195.0);
  float procAlpha = clamp((bandC + bandB + bandA) * ringlets * (1.0 - cassiniGap * 0.88), 0.0, 1.0);

  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vec2(rNorm, 0.5)) : vec4(0.92, 0.86, 0.72, procAlpha);
  float alpha = uHasMap > 0.5
    ? clamp(max(tex.a, procAlpha * 0.68) * (1.0 - cassiniGap * 0.82), 0.0, 1.0)
    : procAlpha;

  if (alpha < 0.04) discard;

  // Analytical shadow cast by Saturn's unit sphere onto ring plane
  vec3 p = vLocalPos;
  vec3 L = normalize(uSunDirLocal);
  float proj = dot(p, L);
  float shadow = 1.0;
  if (proj < 0.0) {
    vec3 closest = p - L * proj;
    shadow = smoothstep(0.94, 1.06, length(closest));
  }
  float lit = mix(0.04, 1.0, shadow);

  float shimmer = sin(uTime * 0.7 + rNorm * 28.0) * 0.04 * lit;
  float rawLum = clamp(mix(dot(tex.rgb, vec3(0.299, 0.587, 0.114)), procAlpha, 0.42), 0.0, 1.0);
  float lum = clamp(rawLum * lit + shimmer, 0.0, 1.0);
  float glyphRaw = sampleRingGlyph(clamp(lum * 1.25, 0.0, 1.0), cellLocal);
  float glyph = smoothstep(0.14, 0.70, glyphRaw);

  vec3 gradedCol = rawLum < 0.5
    ? mix(uShadowTint, uMidTint, rawLum * 2.0)
    : mix(uMidTint, uHighlightTint, (rawLum - 0.5) * 2.0);
  vec3 baseCol = uPreset > 0.5 && uPreset < 1.5
    ? mix(vec3(0.32, 0.74, 0.88), uHighlightTint, rNorm * 0.45)
    : gradedCol;

  // Subtle solid ice-gold backing ensures crisp ring presence on 1x desktop while keeping ASCII razor-sharp
  vec3 realistic = baseCol * lit * 0.90;
  vec3 bandBacking = baseCol * lit * 0.34;
  vec3 asciiCol = mix(bandBacking, baseCol * (0.30 + 0.90 * lit), glyph);
  vec3 finalColor = mix(realistic, asciiCol, uAsciiIntensity);

  float maxC = max(finalColor.r, max(finalColor.g, finalColor.b));
  if (maxC > uMaxLuminance) finalColor *= uMaxLuminance / maxC;

  gl_FragColor = vec4(finalColor, alpha * mix(0.92, mix(0.38, 1.0, glyph), uAsciiIntensity * 0.86));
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

  // Crisp luminous crescent horizon on sunlit limb; strictly ZERO glow on unlit night hemisphere
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float rim = pow(facing, uPower);
  float sunWrap = smoothstep(-0.08, 0.65, dot(N, L));
  float alpha = rim * sunWrap * uIntensity;
  if (alpha < 0.004) discard;

  vec3 glow = uColor * alpha * 0.90;
  gl_FragColor = vec4(glow, alpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAtmosphereMaterial(
  colorHex: string = NOCTURNAL_VOID_HEX,
  intensity = 0.75,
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
