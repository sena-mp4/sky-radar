/**
 * Selective 3D-mapped ASCII Surface, Saturn Ring, and non-ASCII Fresnel Atmosphere shaders.
 * Every ShaderMaterial includes Three.js logarithmic depth buffer chunks explicitly so
 * planets, moons, rings, and asteroids render cleanly under logarithmicDepthBuffer: true.
 * Final ASCII pixel luminance is clamped <= 0.92 so selective HDR Bloom never blurs glyphs.
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';
import { presetToShaderMode } from './glyphAtlas';

export const ASCII_MAX_LUMINANCE = 0.92;

export interface PresetAsciiTuning {
  mode: number;
  ambientFloor: number;
  contrast: number;
  glyphBoost: number;
  maxLuminance: number;
}

/** Pure tuning table per visual preset (testable without WebGL). */
export function getPresetAsciiTuning(preset: VisualPreset): PresetAsciiTuning {
  const mode = presetToShaderMode(preset);
  if (preset === 'tactical-radar') {
    return { mode, ambientFloor: 0.055, contrast: 1.25, glyphBoost: 1.08, maxLuminance: ASCII_MAX_LUMINANCE };
  }
  if (preset === 'subtle-glyphs') {
    return { mode, ambientFloor: 0.075, contrast: 1.05, glyphBoost: 0.65, maxLuminance: ASCII_MAX_LUMINANCE };
  }
  return { mode, ambientFloor: 0.03, contrast: 1.32, glyphBoost: 1.15, maxLuminance: ASCII_MAX_LUMINANCE };
}

export interface AsciiSurfaceOptions {
  atlas: THREE.Texture;
  baseColor: string;
  track?: 0 | 1 | 2;
  cellDensity?: number;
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
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uAsciiIntensity: { value: number };
    uCellDensity: { value: number };
    uCameraDistRatio: { value: number };
    uTrack: { value: number };
    uDetectOcean: { value: number };
    uIsGas: { value: number };
    uPreset: { value: number };
    uAmbientFloor: { value: number };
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
uniform vec3 uSunDir;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uCellDensity;
uniform float uCameraDistRatio;
uniform float uTrack;
uniform float uDetectOcean;
uniform float uIsGas;
uniform float uPreset;
uniform float uAmbientFloor;
uniform float uOpacity;
uniform float uMaxLuminance;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

float sampleGlyph(float trackIndex, float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  float row = clamp(floor(trackIndex + 0.5), 0.0, 2.0);
  // Flip V inside cell because flipY=false puts glyph top at smaller V
  vec2 atlasUv = vec2(
    (col + clamp(cellUv.x, 0.06, 0.94)) / 16.0,
    (row + clamp(1.0 - cellUv.y, 0.06, 0.94)) / 3.0
  );
  return texture2D(uAtlas, atlasUv).r;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  // Soft analytical terminator wrapping sunlight cleanly across curved surfaces
  float ndotlRaw = dot(N, L);
  float ndotl = smoothstep(-0.14, 0.92, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);

  // Quantize cell tiling softly by camera distance so glyphs stay crisp without moire
  float distFactor = clamp(2.2 / max(uCameraDistRatio, 1.35), 0.36, 1.35);
  float density = max(18.0, uCellDensity * distFactor);
  // 2:1 aspect grid (characters are taller than wide)
  vec2 grid = vec2(density, density * 0.5);

  vec2 uvBase = vUv;
  if (uIsGas > 0.5) {
    // Gentle zonal atmospheric drift for gas giants and clouds
    uvBase.x = fract(uvBase.x + uTime * 0.004 * (0.6 + 0.8 * abs(vLocalDir.y)));
  }

  vec2 cellCoord = uvBase * grid;
  vec2 cellId = floor(cellCoord);
  vec2 cellUv = fract(cellCoord);
  vec2 sampleUv = (cellId + 0.5) / grid;

  // Base albedo (cell-quantized for ASCII crispness, full-res for realistic blend)
  vec3 albedoSmooth = uHasMap > 0.5 ? texture2D(uMap, uvBase).rgb : uBaseColor;
  vec3 albedoCell = uHasMap > 0.5 ? texture2D(uMap, sampleUv).rgb : uBaseColor;

  // Detect liquid oceans (specular map when present + smooth blue chroma fallback)
  float oceanMask = 0.0;
  if (uDetectOcean > 0.5) {
    float chromaBlue = smoothstep(0.03, 0.14, albedoCell.b - max(albedoCell.r * 1.12, albedoCell.g * 0.94))
      * smoothstep(0.06, 0.22, albedoCell.b);
    if (uHasSpecularMap > 0.5) {
      float specVal = texture2D(uSpecularMap, sampleUv).r;
      oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.7);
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

  // Smooth specular sunlight glint over liquid ocean cells
  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 34.0) * oceanMask * dayLit * 0.62;

  // Compute physical surface luminance driving glyph density
  float cellTexLum = dot(albedoCell, vec3(0.299, 0.587, 0.114));
  float shadeLum = (0.34 + 0.66 * cellTexLum) * ndotl + oceanSpec;

  // Subtle animated shimmer for ocean reflection track
  float lumForGlyph = shadeLum;
  if (trackIndex > 0.5 && trackIndex < 1.5) {
    float wave = sin(uTime * 1.9 + cellId.x * 0.45 + cellId.y * 0.9) * 0.09;
    lumForGlyph = clamp(shadeLum + wave * ndotl, 0.0, 1.0);
  } else if (trackIndex > 1.5) {
    float wisp = sin(uTime * 0.8 + cellId.x * 0.22 - cellId.y * 0.35) * 0.04;
    lumForGlyph = clamp(shadeLum + wisp * ndotl, 0.0, 1.0);
  }

  float glyph = sampleGlyph(trackIndex, clamp(pow(max(lumForGlyph, 0.0), 0.82), 0.0, 1.0), cellUv);

  // Subtle faint terminal frame on lit faces in dark-ascii-rpg / tactical modes
  float cellEdge = smoothstep(0.0, 0.08, cellUv.x) * smoothstep(0.0, 0.08, 1.0 - cellUv.x)
    * smoothstep(0.0, 0.08, cellUv.y) * smoothstep(0.0, 0.08, 1.0 - cellUv.y);

  // Realistic lit base (used when uAsciiIntensity < 1 and for subtle-glyphs preset)
  vec3 realisticLit = albedoSmooth * (uAmbientFloor + ndotl * 0.82) + vec3(0.75, 0.86, 1.0) * oceanSpec * 0.7;

  // City lights on Earth night hemisphere
  vec3 nightGlow = vec3(0.0);
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.18, -0.22, ndotlRaw);
    vec3 city = texture2D(uNightMap, uvBase).rgb;
    nightGlow = city * vec3(1.0, 0.76, 0.46) * nightFactor * 0.58;
  }

  // Preset color styling
  vec3 shadowVoid = vec3(0.011, 0.019, 0.031); // #030508 linear-ish deep void
  vec3 asciiColor;
  if (uPreset > 0.5 && uPreset < 1.5) {
    // tactical-radar: cool cyan/slate telemetry tint with warm amber terminator highlight
    vec3 cyanTint = mix(vec3(0.18, 0.58, 0.76), vec3(0.62, 0.90, 0.98), clamp(cellTexLum + 0.15, 0.0, 1.0));
    float termBand = smoothstep(0.02, 0.25, ndotlRaw) * smoothstep(0.55, 0.18, ndotlRaw);
    vec3 amberEdge = vec3(0.96, 0.68, 0.26) * termBand * 0.45;
    vec3 ink = (cyanTint * (0.28 + ndotl * 0.82) + amberEdge + oceanSpec * vec3(0.75, 0.95, 1.0));
    float bgMix = (0.04 + 0.16 * ndotl) * cellEdge;
    asciiColor = mix(shadowVoid, ink, glyph * (0.22 + 0.78 * ndotl)) + cyanTint * bgMix * 0.28;
  } else if (uPreset >= 1.5) {
    // subtle-glyphs: natural planetary color with delicate surface glyph weave
    vec3 weaveTint = mix(albedoSmooth * 0.82, albedoCell * 1.16, 0.35);
    asciiColor = realisticLit * (0.86 + 0.14 * (glyph * 2.0 - 0.35)) + weaveTint * glyph * ndotl * 0.16;
  } else {
    // dark-ascii-rpg: crisp luminous glyphs colored by authentic albedo fading into near-black void
    vec3 boostedAlbedo = mix(albedoCell, normalize(albedoCell + vec3(0.001)) * min(length(albedoCell) * 1.25, 0.92), 0.32);
    vec3 ink = boostedAlbedo * (0.16 + 0.96 * ndotl) + vec3(0.82, 0.92, 1.0) * oceanSpec * 0.75;
    vec3 darkBack = albedoCell * (uAmbientFloor + 0.08 * ndotl) * cellEdge;
    asciiColor = mix(mix(shadowVoid, darkBack, smoothstep(-0.08, 0.35, ndotlRaw)), ink, glyph * smoothstep(0.01, 0.25, ndotl + oceanSpec));
  }

  vec3 finalColor = mix(realisticLit, asciiColor, uAsciiIntensity) + nightGlow;

  // Strict luminance ceiling so selective HDR Bloom (threshold 1.0) never blurs ASCII glyphs
  float maxChannel = max(finalColor.r, max(finalColor.g, finalColor.b));
  if (maxChannel > uMaxLuminance) {
    finalColor *= uMaxLuminance / maxChannel;
  }

  float finalAlpha = uOpacity;
  if (uHasMap > 0.5 && uOpacity < 0.999) {
    float texA = texture2D(uMap, uvBase).a;
    finalAlpha *= texA;
  }

  gl_FragColor = vec4(finalColor, finalAlpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAsciiSurfaceMaterial(options: AsciiSurfaceOptions): AsciiSurfaceHandle {
  const tuning = getPresetAsciiTuning(options.preset ?? 'dark-ascii-rpg');
  const uniforms: AsciiSurfaceHandle['uniforms'] = {
    uAtlas: { value: options.atlas },
    uMap: { value: null },
    uHasMap: { value: 0 },
    uSpecularMap: { value: null },
    uHasSpecularMap: { value: 0 },
    uNightMap: { value: null },
    uHasNightMap: { value: 0 },
    uBaseColor: { value: new THREE.Color(options.baseColor) },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: options.asciiIntensity ?? 0.72 },
    uCellDensity: { value: options.cellDensity ?? 132 },
    uCameraDistRatio: { value: 3.0 },
    uTrack: { value: options.track ?? 0 },
    uDetectOcean: { value: options.detectOcean ? 1 : 0 },
    uIsGas: { value: options.isGas ? 1 : 0 },
    uPreset: { value: tuning.mode },
    uAmbientFloor: { value: tuning.ambientFloor },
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
    uSunDirLocal: { value: THREE.Vector3 };
    uTime: { value: number };
    uAsciiIntensity: { value: number };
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
uniform vec3 uSunDirLocal;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uPreset;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uMaxLuminance;

varying vec2 vUv;
varying vec3 vLocalPos;

float sampleRingGlyph(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 atlasUv = vec2(
    (col + clamp(cellUv.x, 0.06, 0.94)) / 16.0,
    (2.0 + clamp(1.0 - cellUv.y, 0.06, 0.94)) / 3.0
  );
  return texture2D(uAtlas, atlasUv).r;
}

void main() {
  float r = length(vLocalPos.xy);
  float rNorm = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
  float angle = atan(vLocalPos.y, vLocalPos.x) / (2.0 * PI) + 0.5;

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
  float lit = mix(0.08, 0.92, shadow);

  // Track 2 wispy polar ASCII grid orbiting gently around Saturn
  vec2 ringGrid = vec2(220.0, 26.0);
  vec2 pUv = vec2(fract(angle + uTime * 0.003), rNorm);
  vec2 cellUv = fract(pUv * ringGrid);
  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114)) * lit;
  float glyph = sampleRingGlyph(clamp(lum * 1.15, 0.0, 1.0), cellUv);

  vec3 baseCol = uPreset > 0.5 && uPreset < 1.5
    ? mix(vec3(0.28, 0.72, 0.88), vec3(0.92, 0.76, 0.45), rNorm * 0.35)
    : tex.rgb;

  vec3 realistic = baseCol * lit * 0.88;
  vec3 asciiCol = mix(baseCol * 0.12 * lit, baseCol * (0.28 + 0.88 * lit), glyph);
  vec3 finalColor = mix(realistic, asciiCol, uAsciiIntensity);

  float maxC = max(finalColor.r, max(finalColor.g, finalColor.b));
  if (maxC > uMaxLuminance) finalColor *= uMaxLuminance / maxC;

  gl_FragColor = vec4(finalColor, alpha * mix(0.84, 0.65 + 0.35 * glyph, uAsciiIntensity * 0.7));
  #include <logdepthbuf_fragment>
}
`;

export function createAsciiRingMaterial(
  atlas: THREE.Texture,
  innerRadius: number,
  outerRadius: number,
  preset: VisualPreset,
  asciiIntensity: number,
): AsciiRingHandle {
  const tuning = getPresetAsciiTuning(preset);
  const uniforms: AsciiRingHandle['uniforms'] = {
    uAtlas: { value: atlas },
    uMap: { value: null },
    uHasMap: { value: 0 },
    uSunDirLocal: { value: new THREE.Vector3(1, 0.1, 0.3).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: asciiIntensity },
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
  float alpha = rim * (0.12 + 0.88 * sunWrap) * uIntensity;

  // Ethereal non-ASCII halo kept strictly under HDR bloom threshold so ASCII solids stay razor-sharp
  vec3 glow = uColor * alpha * 0.90;
  gl_FragColor = vec4(glow, alpha);
  #include <logdepthbuf_fragment>
}
`;

export function createAtmosphereMaterial(
  colorHex: string,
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
