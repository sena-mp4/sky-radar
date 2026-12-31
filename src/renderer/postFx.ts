/**
 * Unified Full-Screen HDR ASCII + Selective Bloom post-processing pipeline (`postprocessing`).
 * Supports live granular kill-switches:
 *  - `bloomPass.enabled = false` eliminates mipmap blur cost instantly.
 *  - `asciiPass.enabled = false` skips the glyph grid pass at 0% intensity.
 *  - When both bloom and ASCII are disabled, bypasses EffectComposer completely for raw FPS.
 */

import * as THREE from 'three';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import type { AppPreferences, QualityProfile, VisualPreset } from '../core/preferences';
import { AsciiPostEffect } from './ascii/asciiPostEffect';

export const BLOOM_LUMINANCE_THRESHOLD = 1.0;
export const BLOOM_LUMINANCE_SMOOTHING = 0.32;

export function getBloomResolutionScale(quality: QualityProfile): number {
  if (quality === 'ultra') return 1.0;
  if (quality === 'balanced') return 0.5;
  if (quality === 'lite') return 0.35;
  return 0.78;
}

export class PostFxPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly asciiEffect: AsciiPostEffect;
  private readonly asciiPass: EffectPass;
  private readonly bloomEffect: BloomEffect;
  private readonly bloomPass: EffectPass;
  private readonly toneMappingEffect: ToneMappingEffect;
  private readonly toneMappingPass: EffectPass;
  private bloomEnabled = true;
  private bloomStrength: number;
  private asciiIntensity: number;
  private elapsedSec = 0;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    quality: QualityProfile,
    bloomStrength: number,
    visualPreset: VisualPreset = 'dark-ascii-rpg',
    asciiIntensity = 0.72,
    bloomEnabled = true,
    asciiCellScale = 1.0,
  ) {
    this.renderer = renderer;
    this.bloomEnabled = bloomEnabled;
    this.bloomStrength = Math.max(0, Math.min(1.8, bloomStrength));
    this.asciiIntensity = Math.max(0, Math.min(1, asciiIntensity));

    this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: quality === 'ultra' ? 2 : 0,
    });

    const renderPass = new RenderPass(scene, camera);

    this.asciiEffect = new AsciiPostEffect(visualPreset, this.asciiIntensity);
    this.asciiEffect.setCellScale(asciiCellScale);
    this.asciiPass = new EffectPass(camera, this.asciiEffect);
    this.asciiPass.enabled = this.asciiIntensity > 0.005;

    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: BLOOM_LUMINANCE_THRESHOLD,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      intensity: this.bloomStrength,
      resolutionScale: getBloomResolutionScale(quality),
    });
    this.bloomPass = new EffectPass(camera, this.bloomEffect);
    this.bloomPass.enabled = this.bloomEnabled && this.bloomStrength > 0.005;

    this.toneMappingEffect = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });
    this.toneMappingPass = new EffectPass(camera, this.toneMappingEffect);

    this.composer.addPass(renderPass);
    this.composer.addPass(this.asciiPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.toneMappingPass);

    this.renderer.toneMapping = THREE.NoToneMapping;
  }

  public setSize(width: number, height: number): void {
    if (this.disposed) return;
    this.composer.setSize(width, height, false);
    this.asciiEffect.syncViewport(width, height, this.renderer.getPixelRatio());
  }

  public setBloomStrength(strength: number): void {
    this.bloomStrength = Math.max(0, Math.min(1.8, strength));
    this.bloomEffect.intensity = this.bloomStrength;
    this.bloomPass.enabled = this.bloomEnabled && this.bloomStrength > 0.005;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = this.bloomEnabled && this.bloomStrength > 0.005;
  }

  public setAsciiPreferences(preset: VisualPreset, intensity: number, cellScale?: number): void {
    this.asciiIntensity = Math.max(0, Math.min(1, intensity));
    this.asciiEffect.setPreset(preset);
    this.asciiEffect.setIntensity(this.asciiIntensity);
    if (cellScale !== undefined) {
      this.asciiEffect.setCellScale(cellScale);
    }
    this.asciiPass.enabled = this.asciiIntensity > 0.005;
  }

  public setQuality(quality: QualityProfile): void {
    this.bloomEffect.resolution.scale = getBloomResolutionScale(quality);
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.setQuality(prefs.quality);
    this.setBloomEnabled(prefs.bloomEnabled);
    this.setBloomStrength(prefs.bloomStrength);
    this.setAsciiPreferences(prefs.visualPreset, prefs.asciiIntensity, prefs.asciiCellScale);
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    dtSec: number,
  ): void {
    if (this.disposed) return;
    this.elapsedSec += Math.max(0, dtSec);
    this.asciiEffect.setTime(this.elapsedSec);

    const bypassComposer = !this.bloomPass.enabled && !this.asciiPass.enabled;
    if (bypassComposer) {
      // Raw native render in Lite / pure-3D mode — zero composer blit or mipmap cost
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.render(scene, camera);
      return;
    }

    this.renderer.toneMapping = THREE.NoToneMapping;
    this.composer.render(dtSec);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.composer.dispose();
    this.asciiEffect.dispose();
    this.bloomEffect.dispose();
    this.toneMappingEffect.dispose();
  }
}
