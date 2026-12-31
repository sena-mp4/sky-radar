/**
 * Unified Full-Screen HDR-Aware ASCII Lens (`postprocessing` Effect).
 * Every rendered pixel — planets, rings, Gargantua black hole, 3D stars,
 * diffraction flares, nebulae, Milky Way dust lanes, Sculta asteroids,
 * satellites, and orbital guides — passes through one crisp monospace grid.
 *
 * Operates strictly in LINEAR HDR space (`HalfFloatType`):
 *  - Pure void baseline `#030508` in linear = `vec3(0.0009, 0.0015, 0.0024)`.
 *  - Below noise floor -> pure `#030508` (zero TV static, zero boxes).
 *  - Faint dust / nebula glow -> sparse micro-glyphs (`.`, `'`, `:`).
 *  - Mid-to-high luminance -> full 16-glyph density ramp preserving HDR chromaticity.
 *  - Emissive strokes > 1.0 stay linear-HDR so downstream `BloomEffect` glows softly.
 *  - At `uAsciiIntensity = 0.0` -> 100% pure untouched 3D rendering.
 */

import * as THREE from 'three';
import { Effect, EffectAttribute } from 'postprocessing';
import type { VisualPreset } from '../../core/preferences';
import {
  ASCII_CELL_HEIGHT_PX,
  ASCII_CELL_WIDTH_PX,
  createGlyphAtlas,
  getResponsiveCellSizeCss,
  presetToShaderMode,
  type GlyphAtlasHandle,
} from './glyphAtlas';

export const ASCII_VOID_LINEAR_VEC3 = 'vec3(0.0009, 0.0015, 0.0024)';
export const ASCII_NOISE_FLOOR_PERCEPTUAL = 0.048;

const ASCII_POST_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uAsciiIntensity;
uniform float uPreset;
uniform float uDpr;
uniform vec2 uCellSizeCss;
uniform float uCellScale;
uniform vec2 uViewportPx;
uniform float uTime;

const vec3 VOID_LIN = ${ASCII_VOID_LINEAR_VEC3};
const float VOID_LUMA = 0.00142;

float sampleUnifiedGlyph(float rowIdx, float pLum, vec2 cellLocal) {
  float col = clamp(floor(pLum * 15.999), 0.0, 15.0);
  float row = clamp(rowIdx, 0.0, 2.0);
  vec2 atlasUv = vec2(
    (col + clamp(cellLocal.x, 0.03, 0.97)) / 16.0,
    (row + clamp(1.0 - cellLocal.y, 0.03, 0.97)) / 3.0
  );
  return texture2D(uAtlas, atlasUv).r;
}

float linearToPerceptual(float lumaLin) {
  return pow(max(0.0, lumaLin - VOID_LUMA * 1.15), 0.4545);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uAsciiIntensity <= 0.001) {
    outputColor = inputColor;
    return;
  }

  vec2 vp = max(uViewportPx, vec2(1.0));
  vec2 cellSizePx = max(vec2(3.5, 5.5), uCellSizeCss * uDpr * uCellScale);
  vec2 fragPx = uv * vp;
  vec2 cellIdx = floor(fragPx / cellSizePx);
  vec2 cellLocal = fract(fragPx / cellSizePx);
  vec2 cellCenterPx = (cellIdx + 0.5) * cellSizePx;
  vec2 centerUv = clamp(cellCenterPx / vp, vec2(0.0), vec2(1.0));
  vec2 stepUv = (cellSizePx * 0.28) / vp;

  // 5-tap micro sampling captures thin orbits, pinpoint stars, and razor photon rings cleanly
  vec3 c0 = texture2D(inputBuffer, centerUv).rgb;
  vec3 c1 = texture2D(inputBuffer, clamp(centerUv + vec2(stepUv.x, 0.0), 0.0, 1.0)).rgb;
  vec3 c2 = texture2D(inputBuffer, clamp(centerUv - vec2(stepUv.x, 0.0), 0.0, 1.0)).rgb;
  vec3 c3 = texture2D(inputBuffer, clamp(centerUv + vec2(0.0, stepUv.y), 0.0, 1.0)).rgb;
  vec3 c4 = texture2D(inputBuffer, clamp(centerUv - vec2(0.0, stepUv.y), 0.0, 1.0)).rgb;

  vec3 avgCol = (c0 * 2.0 + c1 + c2 + c3 + c4) / 6.0;
  float l0 = dot(c0, vec3(0.2126, 0.7152, 0.0722));
  float l1 = dot(c1, vec3(0.2126, 0.7152, 0.0722));
  float l2 = dot(c2, vec3(0.2126, 0.7152, 0.0722));
  float l3 = dot(c3, vec3(0.2126, 0.7152, 0.0722));
  float l4 = dot(c4, vec3(0.2126, 0.7152, 0.0722));

  vec3 peakCol = c0;
  float peakL = l0;
  if (l1 > peakL) { peakL = l1; peakCol = c1; }
  if (l2 > peakL) { peakL = l2; peakCol = c2; }
  if (l3 > peakL) { peakL = l3; peakCol = c3; }
  if (l4 > peakL) { peakL = l4; peakCol = c4; }

  float avgL = dot(avgCol, vec3(0.2126, 0.7152, 0.0722));
  // Favor peak slightly for razor-thin lines/stars without bloating solid planets
  float spikeFactor = clamp((peakL - avgL) / max(0.005, peakL), 0.0, 1.0);
  vec3 sampleCol = mix(avgCol, peakCol, 0.28 + 0.52 * spikeFactor);
  float sampleL = dot(sampleCol, vec3(0.2126, 0.7152, 0.0722));

  float pLum = linearToPerceptual(sampleL);

  vec3 asciiRgb = VOID_LIN;
  if (pLum >= ${ASCII_NOISE_FLOOR_PERCEPTUAL.toFixed(3)}) {
    // Remap [floor .. 1.0+] cleanly into [0.06 .. 1.0] across 16 glyphs
    float dustMask = smoothstep(${ASCII_NOISE_FLOOR_PERCEPTUAL.toFixed(3)}, 0.16, pLum);
    float rampIndex = clamp((pLum - ${ASCII_NOISE_FLOOR_PERCEPTUAL.toFixed(3)}) / 0.88, 0.06, 1.0);

    // Subtle track selection based on cool/liquid vs energetic gas vs crisp rock/stars
    float isBlueOcean = smoothstep(0.03, 0.14, sampleCol.b - max(sampleCol.r * 1.15, sampleCol.g * 0.96))
      * (1.0 - smoothstep(0.85, 1.35, sampleL));
    float rowIdx = 0.0;
    if (isBlueOcean > 0.55) {
      rowIdx = 1.0;
      rampIndex = clamp(rampIndex + sin(uTime * 1.45 + cellIdx.x * 0.30 + cellIdx.y * 0.58) * 0.05, 0.06, 1.0);
    } else if (sampleL > 1.25) {
      rowIdx = 0.0;
      rampIndex = clamp(rampIndex, 0.65, 1.0);
    }

    float rawGlyph = sampleUnifiedGlyph(rowIdx, rampIndex, cellLocal);
    float glyph = smoothstep(0.14, 0.72, rawGlyph);

    // Preserve linear HDR energy & chromaticity; gently boost thin glyphs for readability
    float energyLift = mix(1.48, 1.16, rampIndex);
    vec3 chromaCol = sampleCol * energyLift;
    // Cap extreme runaway spikes to prevent Bloom blowout
    float maxCh = max(chromaCol.r, max(chromaCol.g, chromaCol.b));
    if (maxCh > 5.5) chromaCol *= 5.5 / maxCh;

    if (uPreset > 0.5 && uPreset < 1.5) {
      // Tactical Radar: deep obsidian void + cyan/amber/ivory telemetry grading
      float warmMask = smoothstep(0.08, 0.35, sampleCol.r - sampleCol.b) + smoothstep(0.9, 1.7, sampleL);
      vec3 cyanGrade = vec3(0.24, 0.82, 0.98) * max(sampleL * 1.55, 0.08);
      vec3 amberGrade = vec3(1.0, 0.74, 0.32) * max(sampleL * 1.55, 0.09);
      vec3 graded = mix(cyanGrade, amberGrade, clamp(warmMask, 0.0, 1.0));
      asciiRgb = mix(VOID_LIN, graded * (0.45 + 0.55 * dustMask), glyph);
    } else if (uPreset >= 1.5) {
      // Subtle Glyphs: retains ~55% smooth 3D rendering under razor-crisp ASCII overlay
      vec3 baseSmooth = inputColor.rgb * 0.58;
      vec3 overlay = chromaCol * glyph * (0.42 + 0.58 * dustMask);
      asciiRgb = baseSmooth + overlay * 0.74;
    } else {
      // Dark ASCII RPG: pure #030508 void gaps, rich chromatic ASCII strokes across 100% viewport
      // Sparse poetic micro-glyphs for faint galactic dust so background feels alive, not static
      vec3 dustTint = mix(chromaCol * 0.72, chromaCol, dustMask);
      asciiRgb = mix(VOID_LIN, dustTint, glyph * mix(0.42, 1.0, dustMask));
    }
  } else if (uPreset >= 1.5) {
    asciiRgb = inputColor.rgb * 0.72;
  }

  outputColor = vec4(mix(inputColor.rgb, asciiRgb, uAsciiIntensity), inputColor.a);
}
`;

export class AsciiPostEffect extends Effect {
  private readonly atlas: GlyphAtlasHandle;
  private width = 1280;
  private height = 720;
  private dpr = 1.0;

  constructor(initialPreset: VisualPreset = 'dark-ascii-rpg', initialIntensity = 0.72) {
    const atlas = createGlyphAtlas();
    const uniforms = new Map<string, THREE.Uniform<unknown>>([
      ['uAtlas', new THREE.Uniform<THREE.Texture>(atlas.texture)],
      ['uAsciiIntensity', new THREE.Uniform<number>(Math.max(0, Math.min(1, initialIntensity)))],
      ['uPreset', new THREE.Uniform<number>(presetToShaderMode(initialPreset))],
      ['uDpr', new THREE.Uniform<number>(1.0)],
      [
        'uCellSizeCss',
        new THREE.Uniform<THREE.Vector2>(
          new THREE.Vector2(ASCII_CELL_WIDTH_PX, ASCII_CELL_HEIGHT_PX),
        ),
      ],
      ['uCellScale', new THREE.Uniform<number>(1.0)],
      ['uViewportPx', new THREE.Uniform<THREE.Vector2>(new THREE.Vector2(1280, 720))],
      ['uTime', new THREE.Uniform<number>(0)],
    ]);

    super('AsciiPostEffect', ASCII_POST_FRAGMENT, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms,
    });
    this.atlas = atlas;
  }

  public setIntensity(intensity: number): void {
    this.uniforms.get('uAsciiIntensity')!.value = Math.max(0, Math.min(1, intensity));
  }

  public setPreset(preset: VisualPreset): void {
    this.uniforms.get('uPreset')!.value = presetToShaderMode(preset);
  }

  public setCellScale(scale: number): void {
    this.uniforms.get('uCellScale')!.value = Math.max(0.6, Math.min(2.0, scale));
  }

  public setTime(elapsedSec: number): void {
    this.uniforms.get('uTime')!.value = elapsedSec;
  }

  public syncViewport(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.max(1, dpr);
    const cellCss = getResponsiveCellSizeCss(this.width, this.dpr);
    this.uniforms.get('uDpr')!.value = this.dpr;
    (this.uniforms.get('uCellSizeCss')!.value as THREE.Vector2).set(
      cellCss.widthCss,
      cellCss.heightCss,
    );
    (this.uniforms.get('uViewportPx')!.value as THREE.Vector2).set(
      this.width * this.dpr,
      this.height * this.dpr,
    );
  }

  public override setSize(width: number, height: number): void {
    this.syncViewport(width, height, this.dpr);
  }

  public override dispose(): void {
    super.dispose();
    this.atlas.dispose();
  }
}
