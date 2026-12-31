/**
 * High-contrast EOxCloudless + AWS Terrarium 3D-relief Earth tile shader.
 * Renders crisp, linear-HDR continental elevation, deep cobalt oceans, luminous sunlit
 * atmospheric horizon scattering, and blazing warm golden HDR night city lights —
 * then passes cleanly through the unified full-screen `AsciiPostEffect` lens.
 *
 *  - ZERO per-tile cell snapping (razor-sharp at 0% ASCII AND unified at 100% ASCII).
 *  - TRUE linear `#030508` unlit night hemisphere (`vec3(0.0009, 0.0015, 0.0024)`).
 *  - Clamps Terrarium elevation >= 0 m so patches never dip inside opaque base sphere.
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';
import { ASCII_MAX_LUMINANCE, getPresetAsciiTuning } from './asciiSurfaceMaterial';
import { CELESTIAL_PALETTE_GLSL, getCelestialPalette } from './celestialPalette';
import { ASCII_CELL_HEIGHT_PX, ASCII_CELL_WIDTH_PX } from './glyphAtlas';

export interface EarthTileMaterialHandle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uAtlas: { value: THREE.Texture };
    uTileColorMap: { value: THREE.Texture | null };
    uHasTileColor: { value: number };
    uFallbackDayMap: { value: THREE.Texture | null };
    uHasFallbackDay: { value: number };
    uElevationMap: { value: THREE.Texture | null };
    uHasElevation: { value: number };
    uSpecularMap: { value: THREE.Texture | null };
    uHasSpecularMap: { value: number };
    uNightMap: { value: THREE.Texture | null };
    uHasNightMap: { value: number };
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
    uAltitudeKm: { value: number };
    uPreset: { value: number };
    uElevationScale: { value: number };
    uTileSpanMeters: { value: number };
    uOpacity: { value: number };
    uMaxLuminance: { value: number };
    uEarthRadiusKm: { value: number };
    uAmbientFloor: { value: number };
    uCellBgFill: { value: number };
  };
}

const EARTH_TILE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec2 aEquirectUv;

uniform sampler2D uElevationMap;
uniform float uHasElevation;
uniform float uElevationScale;
uniform float uTileSpanMeters;
uniform float uEarthRadiusKm;

varying vec2 vUv;
varying vec2 vEquirectUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vElevationMeters;

float decodeTerrariumMeters(vec3 rgb) {
  float m = (rgb.r * 255.0 * 256.0 + rgb.g * 255.0 + rgb.b * 255.0 / 256.0) - 32768.0;
  return clamp(m, 0.0, 9000.0);
}

void main() {
  vUv = uv;
  vEquirectUv = aEquirectUv;

  vec3 unitN = normalize(normal);
  float elevM = 0.0;
  vec3 perturbedLocalN = unitN;

  if (uHasElevation > 0.5) {
    vec2 safeUv = clamp(uv, 0.008, 0.992);
    elevM = decodeTerrariumMeters(texture2D(uElevationMap, safeUv).rgb);

    float texStep = 1.0 / 128.0;
    float hR = decodeTerrariumMeters(texture2D(uElevationMap, clamp(safeUv + vec2(texStep, 0.0), 0.004, 0.996)).rgb);
    float hL = decodeTerrariumMeters(texture2D(uElevationMap, clamp(safeUv - vec2(texStep, 0.0), 0.004, 0.996)).rgb);
    float hU = decodeTerrariumMeters(texture2D(uElevationMap, clamp(safeUv + vec2(0.0, texStep), 0.004, 0.996)).rgb);
    float hD = decodeTerrariumMeters(texture2D(uElevationMap, clamp(safeUv - vec2(0.0, texStep), 0.004, 0.996)).rgb);

    float sampleSpanM = max(400.0, uTileSpanMeters * (2.0 * texStep));
    float dHx = ((hR - hL) * uElevationScale * 1.15) / sampleSpanM;
    float dHy = ((hU - hD) * uElevationScale * 1.15) / sampleSpanM;

    vec3 refAxis = abs(unitN.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangent = normalize(cross(refAxis, unitN));
    vec3 bitangent = normalize(cross(unitN, tangent));
    perturbedLocalN = normalize(unitN - tangent * dHx - bitangent * dHy);
  }

  vElevationMeters = elevM;
  float radialBoost = (elevM * 0.001 / max(1.0, uEarthRadiusKm)) * uElevationScale;
  vec3 displacedPos = position + unitN * radialBoost;

  vec4 worldPos = modelMatrix * vec4(displacedPos, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * perturbedLocalN);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
  #include <logdepthbuf_vertex>
}
`;

const EARTH_TILE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform sampler2D uTileColorMap;
uniform float uHasTileColor;
uniform sampler2D uFallbackDayMap;
uniform float uHasFallbackDay;
uniform sampler2D uSpecularMap;
uniform float uHasSpecularMap;
uniform sampler2D uNightMap;
uniform float uHasNightMap;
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
uniform float uAltitudeKm;
uniform float uPreset;
uniform float uOpacity;
uniform float uMaxLuminance;
uniform float uAmbientFloor;
uniform float uCellBgFill;

varying vec2 vUv;
varying vec2 vEquirectUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying float vElevationMeters;

${CELESTIAL_PALETTE_GLSL}

const vec3 VOID_LINEAR = vec3(0.0009, 0.0015, 0.0024);

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  float ndotlRaw = dot(N, L);
  float litMask = smoothstep(-0.04, 0.16, ndotlRaw);
  float ndotl = smoothstep(-0.04, 0.90, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float terminatorBand = exp(-pow((ndotlRaw - 0.02) * 7.5, 2.0));
  float closeDive = 1.0 - smoothstep(160.0, 1600.0, uAltitudeKm);

  vec2 eqUv = vec2(fract(vEquirectUv.x), clamp(vEquirectUv.y, 0.001, 0.999));
  vec3 fallbackCol = uHasFallbackDay > 0.5
    ? texture2D(uFallbackDayMap, eqUv).rgb
    : vec3(0.14, 0.34, 0.25);
  vec3 rawSmooth = uHasTileColor > 0.5 ? texture2D(uTileColorMap, vUv).rgb : fallbackCol;

  float chromaBlue = smoothstep(0.02, 0.12, rawSmooth.b - max(rawSmooth.r * 1.10, rawSmooth.g * 0.94))
    * smoothstep(0.03, 0.18, rawSmooth.b);
  float oceanMask = chromaBlue;
  if (uHasSpecularMap > 0.5) {
    float specVal = texture2D(uSpecularMap, eqUv).r;
    oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.72);
  }

  // Sharp continental relief highlight & stretched terrain contrast
  float ridgeHighlight = smoothstep(500.0, 4400.0, vElevationMeters) * (1.0 - oceanMask) * (0.34 + 0.22 * closeDive);
  float rawLum = dot(rawSmooth, vec3(0.299, 0.587, 0.114));
  float contrastLum = clamp(smoothstep(0.04, 0.80, rawLum) + ridgeHighlight, 0.0, 1.0);

  vec3 graded = gradeToCelestialPalette(
    rawSmooth, contrastLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );
  vec3 albedo = mix(graded, rawSmooth * 1.14, 0.50);

  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 38.0) * oceanMask * dayLit * (0.68 + 0.22 * closeDive);
  float horizonScat = pow(1.0 - ndv, 3.2) * smoothstep(0.0, 0.52, ndotlRaw) * (0.22 + 0.38 * closeDive);
  vec3 horizonGlow = vec3(0.38, 0.74, 0.96) * horizonScat;
  vec3 terminatorTint = vec3(0.72, 0.36, 0.14) * terminatorBand * 0.14;

  float landPop = mix(1.26, 0.94, oceanMask);
  vec3 litOut = albedo * (pow(ndotl, 0.92) * 0.90 * landPop)
    + horizonGlow
    + vec3(0.78, 0.90, 1.0) * oceanSpec
    + terminatorTint;

  float maxChannel = max(litOut.r, max(litOut.g, litOut.b));
  if (maxChannel > uMaxLuminance) {
    litOut *= uMaxLuminance / maxChannel;
  }

  vec3 finalRgb = mix(VOID_LINEAR, litOut, litMask);

  // Blazing golden HDR night city lights — ignite warm glowing ASCII + Bloom!
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.08, -0.18, ndotlRaw);
    vec3 cityRaw = texture2D(uNightMap, eqUv).rgb;
    float cityLum = clamp(dot(cityRaw, vec3(0.299, 0.587, 0.114)), 0.0, 1.0);
    float cityPeak = smoothstep(0.07, 0.70, cityLum);
    vec3 goldCity = mix(vec3(1.10, 0.65, 0.20), vec3(1.85, 1.32, 0.62), cityPeak) * cityPeak;
    finalRgb += goldCity * nightFactor;
  }

  gl_FragColor = vec4(finalRgb, uOpacity);
  #include <logdepthbuf_fragment>
}
`;

export function createEarthTileMaterial(options: {
  atlas: THREE.Texture;
  fallbackDayMap: THREE.Texture | null;
  specularMap: THREE.Texture | null;
  nightMap: THREE.Texture | null;
  preset: VisualPreset;
  asciiIntensity: number;
  dpr: number;
  tileSpanMeters: number;
  earthRadiusKm: number;
}): EarthTileMaterialHandle {
  const palette = getCelestialPalette('earth');
  const tuning = getPresetAsciiTuning(options.preset);

  const uniforms: EarthTileMaterialHandle['uniforms'] = {
    uAtlas: { value: options.atlas },
    uTileColorMap: { value: null },
    uHasTileColor: { value: 0 },
    uFallbackDayMap: { value: options.fallbackDayMap },
    uHasFallbackDay: { value: options.fallbackDayMap ? 1 : 0 },
    uElevationMap: { value: null },
    uHasElevation: { value: 0 },
    uSpecularMap: { value: options.specularMap },
    uHasSpecularMap: { value: options.specularMap ? 1 : 0 },
    uNightMap: { value: options.nightMap },
    uHasNightMap: { value: options.nightMap ? 1 : 0 },
    uShadowTint: { value: new THREE.Color(palette.shadowTint) },
    uMidTint: { value: new THREE.Color(palette.midTint) },
    uHighlightTint: { value: new THREE.Color(palette.highlightTint) },
    uOceanShadowTint: { value: new THREE.Color('#091926') },
    uOceanMidTint: { value: new THREE.Color(palette.oceanMidTint ?? '#4a8eb8') },
    uOceanHighlightTint: { value: new THREE.Color(palette.oceanHighlightTint ?? '#c4e8fa') },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: options.asciiIntensity },
    uDpr: { value: options.dpr },
    uCellSizeCss: { value: new THREE.Vector2(ASCII_CELL_WIDTH_PX, ASCII_CELL_HEIGHT_PX) },
    uCellScale: { value: 1.0 },
    uAltitudeKm: { value: 20_000 },
    uPreset: { value: tuning.mode },
    uElevationScale: { value: 7.5 },
    uTileSpanMeters: { value: options.tileSpanMeters },
    uOpacity: { value: 1.0 },
    uMaxLuminance: { value: ASCII_MAX_LUMINANCE },
    uEarthRadiusKm: { value: options.earthRadiusKm },
    uAmbientFloor: { value: tuning.ambientFloor },
    uCellBgFill: { value: tuning.cellBgFill },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: EARTH_TILE_VERT,
    fragmentShader: EARTH_TILE_FRAG,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  return { material, uniforms };
}
