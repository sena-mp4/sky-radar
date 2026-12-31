/**
 * Unified Full-Screen HDR ASCII + Selective Bloom post-processing pipeline (`postprocessing`).
 * Pass order:
 *  1. RenderPass -> pure, razor-sharp 3D HDR scene (zero per-object blockiness at 0% ASCII).
 *  2. AsciiPostEffect -> unified full-screen monospace ASCII lens (bypassed cleanly at 0%).
 *  3. BloomEffect (HDR > 1.0) + ACES_FILMIC ToneMappingEffect -> blazing stars, Gargantua photon
 *     ring, solar corona, pulsar jets, and golden night city lights glow softly over crisp ASCII.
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
import type { QualityProfile, VisualPreset } from '../core/preferences';
import { AsciiPostEffect } from './ascii/asciiPostEffect';

export const BLOOM_LUMINANCE_THRESHOLD = 1.0;
export const BLOOM_LUMINANCE_SMOOTHING = 0.32;

export function getBloomResolutionScale(quality: QualityProfile): number {
  if (quality === 'ultra') return 1.0;
  if (quality === 'balanced') return 0.5;
  return 0.78;
}

export class PostFxPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly asciiEffect: AsciiPostEffect;
  private readonly bloomEffect: BloomEffect;
  private readonly toneMappingEffect: ToneMappingEffect;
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
  ) {
    this.renderer = renderer;
    this.bloomStrength = Math.max(0, Math.min(2, bloomStrength));
    this.asciiIntensity = Math.max(0, Math.min(1, asciiIntensity));

    this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: quality === 'ultra' ? 2 : 0,
    });

    const renderPass = new RenderPass(scene, camera);

    this.asciiEffect = new AsciiPostEffect(visualPreset, this.asciiIntensity);
    const asciiPass = new EffectPass(camera, this.asciiEffect);

    this.bloomEffect = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: BLOOM_LUMINANCE_THRESHOLD,
      luminanceSmoothing: BLOOM_LUMINANCE_SMOOTHING,
      intensity: this.bloomStrength,
      resolutionScale: getBloomResolutionScale(quality),
    });
    this.toneMappingEffect = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });
    const fxPass = new EffectPass(camera, this.bloomEffect, this.toneMappingEffect);

    this.composer.addPass(renderPass);
    this.composer.addPass(asciiPass);
    this.composer.addPass(fxPass);

    // Let ToneMappingEffect own ACES Filmic tone mapping when composer is active
    this.renderer.toneMapping = THREE.NoToneMapping;
  }

  public setSize(width: number, height: number): void {
    if (this.disposed) return;
    this.composer.setSize(width, height, false);
    this.asciiEffect.syncViewport(width, height, this.renderer.getPixelRatio());
  }

  public setBloomStrength(strength: number): void {
    this.bloomStrength = Math.max(0, Math.min(2, strength));
    this.bloomEffect.intensity = this.bloomStrength;
  }

  public setAsciiPreferences(preset: VisualPreset, intensity: number): void {
    this.asciiIntensity = Math.max(0, Math.min(1, intensity));
    this.asciiEffect.setPreset(preset);
    this.asciiEffect.setIntensity(this.asciiIntensity);
  }

  public setQuality(quality: QualityProfile): void {
    this.bloomEffect.resolution.scale = getBloomResolutionScale(quality);
  }

  public render(
    _scene: THREE.Scene,
    _camera: THREE.PerspectiveCamera,
    dtSec: number,
  ): void {
    if (this.disposed) return;
    this.elapsedSec += Math.max(0, dtSec);
    this.asciiEffect.setTime(this.elapsedSec);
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
