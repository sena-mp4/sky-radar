/**
 * Crisp screen-space micro-glyph ASCII Surface, Saturn Ring, and non-ASCII Fresnel Atmosphere shaders.
 * Uses the unified "Obsidian & Starlight" nocturnal palette with zero visible square cell backgrounds:
 * glyphs emerge directly out of pure #030508 obsidian shadow.
 * Projects upright ~5.5×8.5 CSS px (desktop) / ~4.8×7.5 (mobile) monospace glyphs in screen space
 * (`gl_FragCoord.xy`) while snapping texture sampling to each glyph cell center via seam-guarded
 * `dFdx(vUv)` / `dFdy(vUv)`.
 * Every ShaderMaterial includes Three.js logarithmic depth buffer chunks explicitly.
 * Lit ASCII luminance is strictly clamped <= 0.92 so selective HDR Bloom never blurs glyphs;
 * Earth's brightest night city lights are added afterward and may gently exceed 1.0.
 */

import * as THREE from 'three';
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

export interface PresetAsciiTuning {
  mode: number;
  ambientFloor: number;
  contrast: number;
  glyphBoost: number;
  cellBgFill: number;
  maxLuminance: number;
}

/** Pure tuning table per visual preset (testable without WebGL). */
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
  // dark-ascii-rpg: pure #030508 obsidian void between glyph strokes (zero visible cell boxes)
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

float sampleGlyph(float trackIndex, float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  float row = clamp(floor(trackIndex + 0.5), 0.0, 2.0);
  // Flip V inside cell because flipY=false puts glyph top at smaller V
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

  // Smooth analytical terminator with delicate warm amber sunset band on Earth/atmospheric worlds
  float ndotlRaw = dot(N, L);
  float ndotl = smoothstep(-0.10, 0.88, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);
  float terminatorBand = exp(-pow((ndotlRaw - 0.04) * 6.5, 2.0));

  // Upright high-density screen-space monospace micro-grid (desktop ~5.5×8.5, mobile ~4.8×7.5 CSS px)
  vec2 cellSizePx = max(vec2(3.0, 5.0), uCellSizeCss * uDpr * uCellScale);
  vec2 cellIdPx = floor(gl_FragCoord.xy / cellSizePx);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);

  // Snap texture sample to cell center using screen-space derivatives; guard equirectangular UV seam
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
    // Gentle zonal atmospheric drift applied after derivative calculation so seams never spike
    float drift = uTime * 0.0038 * (0.6 + 0.8 * abs(vLocalDir.y));
    uvSmooth.x = fract(uvSmooth.x + drift);
    uvCell.x = fract(uvCell.x + drift);
  }

  vec3 rawSmooth = uHasMap > 0.5 ? texture2D(uMap, uvSmooth).rgb : uBaseColor;
  vec3 rawCell = uHasMap > 0.5 ? texture2D(uMap, uvCell).rgb : uBaseColor;

  // Detect liquid oceans (specular map when present + smooth blue chroma fallback)
  float oceanMask = 0.0;
  if (uDetectOcean > 0.5) {
    float chromaBlue = smoothstep(0.03, 0.14, rawCell.b - max(rawCell.r * 1.12, rawCell.g * 0.94))
      * smoothstep(0.05, 0.20, rawCell.b);
    if (uHasSpecularMap > 0.5) {
      float specVal = texture2D(uSpecularMap, uvCell).r;
      oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.72);
    } else {
      oceanMask = chromaBlue;
    }
  }

  float trackIndex = uTrack;
  if (uIsGas > 0.5) {
    trackIndex = 2.0;
  } else if (oceanMask > 0.45) {
    trackIndex = 1.0;
  }

  // Grade raw photographic textures cleanly onto the unified nocturnal celestial palette
  float smoothLum = dot(rawSmooth, vec3(0.299, 0.587, 0.114));
  float cellTexLum = dot(rawCell, vec3(0.299, 0.587, 0.114));
  vec3 gradedSmooth = gradeToCelestialPalette(
    rawSmooth,
    smoothLum,
    oceanMask,
    uShadowTint,
    uMidTint,
    uHighlightTint,
    uOceanShadowTint,
    uOceanMidTint,
    uOceanHighlightTint
  );
  vec3 gradedCell = gradeToCelestialPalette(
    rawCell,
    cellTexLum,
    oceanMask,
    uShadowTint,
    uMidTint,
    uHighlightTint,
    uOceanShadowTint,
    uOceanMidTint,
    uOceanHighlightTint
  );

  // Delicate specular glint over liquid ocean cells
  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 38.0) * oceanMask * dayLit * 0.68;

  // Physical luminance driving glyph density with crisp contrast
  float landPop = mix(1.18, 0.94, oceanMask);
  float shadeLum = (0.14 + 0.86 * pow(max(cellTexLum, 0.0), 0.92)) * ndotl * landPop + oceanSpec;

  float lumForGlyph = shadeLum;
  if (trackIndex > 0.5 && trackIndex < 1.5) {
    float wave = sin(uTime * 1.85 + cellIdPx.x * 0.28 + cellIdPx.y * 0.62) * 0.085;
    lumForGlyph = clamp(shadeLum + wave * ndotl, 0.0, 1.0);
  } else if (trackIndex > 1.5) {
    float wisp = sin(uTime * 0.75 + cellIdPx.x * 0.18 - cellIdPx.y * 0.34) * 0.04;
    lumForGlyph = clamp(shadeLum + wisp * ndotl, 0.0, 1.0);
  }

  float glyphRaw = sampleGlyph(trackIndex, clamp(pow(max(lumForGlyph, 0.0), 0.82), 0.0, 1.0), cellLocal);
  float glyph = smoothstep(0.16, 0.76, glyphRaw);

  // Pure #030508 obsidian void anchor
  vec3 shadowVoid = vec3(0.0118, 0.0196, 0.0314);
  vec3 realisticLit = mix(shadowVoid, gradedSmooth * (uAmbientFloor + ndotl * 0.88), smoothstep(-0.08, 0.25, ndotlRaw))
    + vec3(0.75, 0.88, 0.98) * oceanSpec * 0.58;

  // Delicate amber sunset terminator kiss on atmospheric ocean worlds
  vec3 terminatorTint = uDetectOcean > 0.5
    ? vec3(0.76, 0.44, 0.22) * terminatorBand * 0.16
    : vec3(0.0);

  // Preset styling — pure obsidian void between glyph strokes (zero muddy square boxes)
  vec3 asciiColor;
  if (uPreset > 0.5 && uPreset < 1.5) {
    // tactical-radar: crisp ice-cyan oceans + smoked antique-gold land on obsidian void
    vec3 oceanCyan = mix(vec3(0.10, 0.44, 0.64), vec3(0.56, 0.88, 0.96), clamp(cellTexLum + 0.16, 0.0, 1.0));
    vec3 landGold = mix(vec3(0.52, 0.40, 0.24), vec3(0.92, 0.84, 0.66), clamp(cellTexLum * 1.15 + 0.10, 0.0, 1.0));
    vec3 tint = mix(landGold, oceanCyan, oceanMask);
    vec3 ink = tint * (0.18 + ndotl * 0.94) + vec3(0.84, 0.96, 1.0) * oceanSpec * 0.72 + terminatorTint;
    vec3 darkBg = mix(shadowVoid, tint * uCellBgFill, smoothstep(0.08, 0.65, ndotl));
    asciiColor = mix(darkBg, ink, glyph * smoothstep(0.02, 0.20, ndotl + oceanSpec));
  } else if (uPreset >= 1.5) {
    // subtle-glyphs: harmonized lit surface with crisp micro-glyph ink woven into highlights
    vec3 ink = gradedCell * (0.18 + 0.94 * ndotl) + vec3(0.82, 0.93, 0.98) * oceanSpec * 0.60 + terminatorTint;
    vec3 woven = mix(realisticLit * 0.82, ink, glyph * smoothstep(0.08, 0.42, ndotl + oceanSpec) * 0.58);
    asciiColor = mix(realisticLit, woven, 0.78);
  } else {
    // dark-ascii-rpg: zero-box luminous monospace glyphs emerging purely from #030508 obsidian shadow
    float rimWrap = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.15, 0.55, ndotlRaw) * 0.14;
    vec3 ink = gradedCell * (0.18 + 1.02 * pow(ndotl, 0.84)) * landPop
      + uHighlightTint * rimWrap
      + vec3(0.80, 0.92, 0.98) * oceanSpec * 0.78
      + terminatorTint;
    // Zero tinted mosaic box fill — background stays pure obsidian void #030508
    vec3 darkBg = shadowVoid;
    asciiColor = mix(darkBg, ink, glyph * smoothstep(0.02, 0.20, ndotl + oceanSpec * 1.1));
  }

  vec3 litOut = mix(realisticLit, asciiColor, uAsciiIntensity);

  // Strict luminance ceiling on lit ASCII pixels so HDR Bloom (threshold 1.0) never blurs glyphs
  float maxChannel = max(litOut.r, max(litOut.g, litOut.b));
  if (maxChannel > uMaxLuminance) {
    litOut *= uMaxLuminance / maxChannel;
  }

  // Sharp antique-gold night city lights on Earth's unlit hemisphere (brightest hubs ~1.15 for delicate Bloom)
  vec3 nightGlow = vec3(0.0);
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.14, -0.22, ndotlRaw);
    vec3 city = texture2D(uNightMap, uvSmooth).rgb;
    float cityPeak = smoothstep(0.08, 0.92, dot(city, vec3(0.299, 0.587, 0.114)));
    nightGlow = city * mix(vec3(0.95, 0.68, 0.34), vec3(1.16, 0.92, 0.58), cityPeak) * nightFactor * 1.02;
  }

  vec3 finalColor = litOut + nightGlow;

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
  // Upright screen-space micro-grid snapped radially via derivatives
  vec2 cellSizePx = max(vec2(3.0, 5.0), uCellSizeCss * uDpr * uCellScale);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);
  vec2 offsetPx = (0.5 - cellLocal) * cellSizePx;

  float r = length(vLocalPos.xy);
  float rNormRaw = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
  float drDx = dFdx(rNormRaw);
  float drDy = dFdy(rNormRaw);
  float rNorm = clamp(rNormRaw + drDx * offsetPx.x + drDy * offsetPx.y, 0.0, 1.0);

  // Ring albedo + alpha from saturn-ring.png with procedural Cassini-gap fallback
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, vec2(rNorm, 0.5)) : vec4(0.84, 0.77, 0.61, 0.8);
  float procBands = 0.58 + 0.36 * sin(rNorm * 42.0) + 0.14 * sin(rNorm * 115.0);
  float cassiniGap = 1.0 - smoothstep(0.02, 0.045, abs(rNorm - 0.56));
  float alpha = (uHasMap > 0.5 ? tex.a : smoothstep(0.0, 0.08, rNorm) * smoothstep(1.0, 0.92, rNorm) * procBands)
    * (1.0 - cassiniGap * 0.78);

  if (alpha < 0.04) discard;

  // Analytical shadow cast by Saturn's unit sphere onto the ring plane
  vec3 p = vLocalPos;
  vec3 L = normalize(uSunDirLocal);
  float proj = dot(p, L);
  float shadow = 1.0;
  if (proj < 0.0) {
    vec3 closest = p - L * proj;
    float d = length(closest);
    shadow = smoothstep(0.94, 1.06, d);
  }
  float lit = mix(0.04, 0.94, shadow);

  float shimmer = sin(uTime * 0.7 + rNorm * 28.0) * 0.03 * lit;
  float rawLum = clamp(dot(tex.rgb, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
  float lum = rawLum * lit + shimmer;
  float glyphRaw = sampleRingGlyph(clamp(lum * 1.2, 0.0, 1.0), cellLocal);
  float glyph = smoothstep(0.16, 0.76, glyphRaw);

  // Unified champagne-gold nocturnal ramp
  vec3 gradedCol = rawLum < 0.5
    ? mix(uShadowTint, uMidTint, rawLum * 2.0)
    : mix(uMidTint, uHighlightTint, (rawLum - 0.5) * 2.0);
  vec3 baseCol = uPreset > 0.5 && uPreset < 1.5
    ? mix(vec3(0.28, 0.68, 0.84), uHighlightTint, rNorm * 0.45)
    : gradedCol;

  vec3 realistic = baseCol * lit * 0.86;
  vec3 darkBg = vec3(0.0118, 0.0196, 0.0314);
  vec3 asciiCol = mix(darkBg, baseCol * (0.20 + 0.94 * lit), glyph);
  vec3 finalColor = mix(realistic, asciiCol, uAsciiIntensity);

  float maxC = max(finalColor.r, max(finalColor.g, finalColor.b));
  if (maxC > uMaxLuminance) finalColor *= uMaxLuminance / maxC;

  gl_FragColor = vec4(finalColor, alpha * mix(0.84, mix(0.04, 1.0, glyph), uAsciiIntensity * 0.88));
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
    uMaxLuminance: { value: 0.88 },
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

  // Soft outer fade on BackSide halo shell: peaks cleanly behind limb, vanishes at outer edge
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float rim = pow(facing, uPower);
  float sunWrap = smoothstep(-0.28, 0.78, dot(N, L));
  float alpha = rim * (0.08 + 0.92 * sunWrap) * uIntensity;

  // Ethereal non-ASCII halo kept strictly under HDR bloom threshold so ASCII solids stay razor-sharp
  vec3 glow = uColor * alpha * 0.86;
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
