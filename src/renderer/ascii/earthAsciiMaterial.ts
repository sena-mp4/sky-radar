/**
 * High-fidelity EOxCloudless + AWS Terrarium 3D-relief Earth tile shader.
 *  - 100% Universal ASCII: BOTH day terrain/oceans AND golden night city lights
 *    route cleanly through the exact same screen-space monospace glyph grid.
 *  - Zero-box #030508 obsidian cell background on unlit sides.
 *  - Close-up atmospheric clarity (~18..600 km): altitude-aware glyph contrast,
 *    full 16-char tonal spread, gentle dark-graded topographic under-shading, and
 *    luminous sky-blue/silver curved horizon scattering rim.
 *  - Clamps Terrarium elevation >= 0 m so patches never dip inside opaque base sphere.
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';
import { ASCII_MAX_LUMINANCE, getPresetAsciiTuning } from './asciiSurfaceMaterial';
import {
  CELESTIAL_PALETTE_GLSL,
  getCelestialPalette,
} from './celestialPalette';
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
  // Clamp strictly >= 0 so tile patches never sink below the opaque base Earth sphere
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
    float dHx = ((hR - hL) * uElevationScale * 0.72) / sampleSpanM;
    float dHy = ((hU - hD) * uElevationScale * 0.72) / sampleSpanM;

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

  float ndotlRaw = dot(N, L);
  float ndotl = smoothstep(-0.08, 0.88, ndotlRaw);
  float dayLit = max(ndotlRaw, 0.0);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float terminatorBand = exp(-pow((ndotlRaw - 0.04) * 6.5, 2.0));

  // Smooth close-up atmospheric dive boost (~18..900 km) so terrain never flattens into dim dashes
  float closeDive = 1.0 - smoothstep(140.0, 1400.0, uAltitudeKm);

  vec2 cellSizePx = max(vec2(3.0, 5.0), uCellSizeCss * uDpr * uCellScale);
  vec2 cellIdPx = floor(gl_FragCoord.xy / cellSizePx);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);

  vec2 offsetPx = (0.5 - cellLocal) * cellSizePx;
  vec2 tileUvCell = clamp(vUv + dFdx(vUv) * offsetPx.x + dFdy(vUv) * offsetPx.y, 0.002, 0.998);

  vec2 eqUv = vec2(fract(vEquirectUv.x), clamp(vEquirectUv.y, 0.001, 0.999));
  vec2 duvEqX = dFdx(vEquirectUv);
  vec2 duvEqY = dFdy(vEquirectUv);
  float eqSafe = max(length(duvEqX), length(duvEqY)) < 0.08 ? 1.0 : 0.0;
  vec2 eqUvCell = vEquirectUv + (duvEqX * offsetPx.x + duvEqY * offsetPx.y) * eqSafe;
  eqUvCell.x = fract(eqUvCell.x);
  eqUvCell.y = clamp(eqUvCell.y, 0.001, 0.999);

  vec3 fallbackSmooth = uHasFallbackDay > 0.5
    ? texture2D(uFallbackDayMap, eqUv).rgb
    : vec3(0.14, 0.30, 0.25);
  vec3 fallbackCell = uHasFallbackDay > 0.5
    ? texture2D(uFallbackDayMap, eqUvCell).rgb
    : vec3(0.14, 0.30, 0.25);

  vec3 rawSmooth = uHasTileColor > 0.5 ? texture2D(uTileColorMap, vUv).rgb : fallbackSmooth;
  vec3 rawCell = uHasTileColor > 0.5 ? texture2D(uTileColorMap, tileUvCell).rgb : fallbackCell;

  float chromaBlue = smoothstep(0.03, 0.14, rawCell.b - max(rawCell.r * 1.12, rawCell.g * 0.94))
    * smoothstep(0.05, 0.20, rawCell.b);
  float oceanMask = chromaBlue;
  if (uHasSpecularMap > 0.5) {
    float specVal = texture2D(uSpecularMap, eqUvCell).r;
    oceanMask = max(smoothstep(0.32, 0.65, specVal), chromaBlue * 0.72);
  }

  float trackIndex = oceanMask > 0.45 ? 1.0 : 0.0;

  // Stronger ridge highlight + subtle valley contrast so mountains read sharply at 173 km
  float ridgeHighlight = smoothstep(600.0, 4800.0, vElevationMeters) * (1.0 - oceanMask) * (0.28 + 0.16 * closeDive);
  float smoothLum = clamp(dot(rawSmooth, vec3(0.299, 0.587, 0.114)) + ridgeHighlight * 0.65, 0.0, 1.0);
  float rawCellLum = dot(rawCell, vec3(0.299, 0.587, 0.114));
  // Expand midtone contrast during low-altitude atmospheric flight across all 16 glyphs
  float stretchedLum = clamp(mix(rawCellLum, smoothstep(0.08, 0.78, rawCellLum), closeDive * 0.55) + ridgeHighlight, 0.0, 1.0);

  vec3 gradedSmooth = gradeToCelestialPalette(
    rawSmooth, smoothLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );
  vec3 gradedCell = gradeToCelestialPalette(
    rawCell, stretchedLum, oceanMask,
    uShadowTint, uMidTint, uHighlightTint,
    uOceanShadowTint, uOceanMidTint, uOceanHighlightTint
  );

  vec3 H = normalize(L + V);
  float oceanSpec = pow(max(dot(N, H), 0.0), 34.0) * oceanMask * dayLit * (0.68 + 0.22 * closeDive);

  float landPop = mix(1.24, 0.98, oceanMask);
  float shadeLum = (0.14 + 0.86 * pow(max(stretchedLum, 0.0), 0.84)) * ndotl * landPop + oceanSpec;

  float lumForGlyph = shadeLum;
  if (trackIndex > 0.5) {
    float wave = sin(uTime * 1.85 + cellIdPx.x * 0.28 + cellIdPx.y * 0.62) * (0.12 + 0.06 * closeDive);
    lumForGlyph = clamp(shadeLum + wave * ndotl, 0.0, 1.0);
  }

  float glyphRaw = sampleGlyph(trackIndex, clamp(pow(max(lumForGlyph, 0.0), 0.78), 0.0, 1.0), cellLocal);
  float glyph = smoothstep(0.14, 0.72, glyphRaw);

  vec3 shadowVoid = vec3(0.0118, 0.0196, 0.0314);
  // Subtle dark topographic/bathymetric under-shading during close atmospheric dives
  vec3 diveTopoUnderlay = mix(shadowVoid, gradedSmooth * (0.18 + 0.16 * ndotl), closeDive * smoothstep(0.0, 0.35, ndotlRaw));
  vec3 realisticLit = mix(shadowVoid, gradedSmooth * (uAmbientFloor + ndotl * 0.88), smoothstep(-0.08, 0.25, ndotlRaw))
    + vec3(0.75, 0.88, 0.98) * oceanSpec * 0.58;
  vec3 terminatorTint = vec3(0.76, 0.44, 0.22) * terminatorBand * 0.16;

  // Curved sunlit atmospheric horizon scattering when grazing the limb during atmospheric dive
  float horizonScat = pow(1.0 - ndv, 3.2) * smoothstep(-0.08, 0.48, ndotlRaw) * (0.20 + 0.38 * closeDive);
  vec3 horizonGlow = vec3(0.42, 0.74, 0.92) * horizonScat;

  vec3 asciiColor;
  if (uPreset > 0.5 && uPreset < 1.5) {
    vec3 oceanCyan = mix(vec3(0.10, 0.44, 0.64), vec3(0.56, 0.88, 0.96), clamp(stretchedLum + 0.16, 0.0, 1.0));
    vec3 landGold = mix(vec3(0.52, 0.40, 0.24), vec3(0.92, 0.84, 0.66), clamp(stretchedLum * 1.15 + 0.10, 0.0, 1.0));
    vec3 tint = mix(landGold, oceanCyan, oceanMask);
    vec3 ink = tint * (0.20 + ndotl * 0.94) + vec3(0.84, 0.96, 1.0) * oceanSpec * 0.72 + terminatorTint + horizonGlow;
    vec3 darkBg = mix(diveTopoUnderlay, tint * uCellBgFill, smoothstep(0.08, 0.65, ndotl));
    asciiColor = mix(darkBg, ink, glyph * smoothstep(0.02, 0.20, ndotl + oceanSpec));
  } else if (uPreset >= 1.5) {
    vec3 ink = gradedCell * (0.20 + 0.94 * ndotl) + vec3(0.82, 0.93, 0.98) * oceanSpec * 0.60 + terminatorTint + horizonGlow;
    vec3 woven = mix(realisticLit * 0.82, ink, glyph * smoothstep(0.08, 0.42, ndotl + oceanSpec) * 0.58);
    asciiColor = mix(realisticLit, woven, 0.78);
  } else {
    vec3 ink = gradedCell * (0.22 + 1.02 * pow(ndotl, 0.82)) * landPop
      + horizonGlow
      + vec3(0.80, 0.92, 0.98) * oceanSpec * 0.78
      + terminatorTint;
    asciiColor = mix(diveTopoUnderlay, ink, glyph * smoothstep(0.02, 0.18, ndotl + oceanSpec * 1.1));
  }

  vec3 litOut = mix(realisticLit, asciiColor, uAsciiIntensity);
  float maxChannel = max(litOut.r, max(litOut.g, litOut.b));
  if (maxChannel > uMaxLuminance) {
    litOut *= uMaxLuminance / maxChannel;
  }

  // 100% ASCII Golden Night City Lights (zero raw photographic night split!)
  vec3 nightGlow = vec3(0.0);
  if (uHasNightMap > 0.5) {
    float nightFactor = smoothstep(0.12, -0.20, ndotlRaw);
    vec3 cityPhoto = texture2D(uNightMap, eqUv).rgb;
    vec3 cityCell = texture2D(uNightMap, eqUvCell).rgb;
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

  gl_FragColor = vec4(litOut + nightGlow, uOpacity);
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
    uOceanShadowTint: { value: new THREE.Color('#122b3e') },
    uOceanMidTint: { value: new THREE.Color(palette.oceanMidTint ?? '#5a96b8') },
    uOceanHighlightTint: { value: new THREE.Color(palette.oceanHighlightTint ?? '#c9e9f8') },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    uTime: { value: 0 },
    uAsciiIntensity: { value: options.asciiIntensity },
    uDpr: { value: options.dpr },
    uCellSizeCss: { value: new THREE.Vector2(ASCII_CELL_WIDTH_PX, ASCII_CELL_HEIGHT_PX) },
    uCellScale: { value: 1.0 },
    uAltitudeKm: { value: 20_000 },
    uPreset: { value: tuning.mode },
    uElevationScale: { value: 6.0 },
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
