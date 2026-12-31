/**
 * Selective HDR Bloom post-processing pipeline wrapping `postprocessing`.
 * Only true HDR emissive pixels (RGB > 1.0: Sun plasma/corona, bright stars,
 * Sagittarius A* accretion disk, nebula cores) bloom softly while ASCII solids
 * (clamped <= 0.92) stay razor-sharp.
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
import type { QualityProfile } from '../core/preferences';

export const BLOOM_LUMINANCE_THRESHOLD = 1.0;
export const BLOOM_LUMINANCE_SMOOTHING = 0.25;

export function getBloomResolutionScale(quality: QualityProfile): number {
  if (quality === 'ultra') return 1.0;
  if (quality === 'balanced') return 0.5;
  return 0.72;
}

export class PostFxPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomEffect: BloomEffect;
  private readonly toneMappingEffect: ToneMappingEffect;
  private quality: QualityProfile;
  private bloomStrength: number;
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    quality: QualityProfile,
    bloomStrength: number,
  ) {
    this.renderer = renderer;
    this.quality = quality;
    this.bloomStrength = Math.max(0, Math.min(2, bloomStrength));

    this.composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: quality === 'ultra' ? 2 : 0,
    });

    const renderPass = new RenderPass(scene, camera);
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

    const effectPass = new EffectPass(camera, this.bloomEffect, this.toneMappingEffect);
    this.composer.addPass(renderPass);
    this.composer.addPass(effectPass);

    // Let ToneMappingEffect own ACES Filmic tone mapping when composer is active
    this.renderer.toneMapping = THREE.NoToneMapping;
  }

  public setSize(width: number, height: number): void {
    if (this.disposed) return;
    this.composer.setSize(width, height, false);
  }

  public setBloomStrength(strength: number): void {
    this.bloomStrength = Math.max(0, Math.min(2, strength));
    this.bloomEffect.intensity = this.bloomStrength;
  }

  public setQuality(quality: QualityProfile): void {
    this.quality = quality;
    this.bloomEffect.resolution.scale = getBloomResolutionScale(quality);
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dtSec: number): void {
    if (this.disposed) return;
    // Bypass composer cleanly on balanced profile when bloom is disabled for peak FPS
    if (this.quality === 'balanced' && this.bloomStrength <= 0.01) {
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
    this.bloomEffect.dispose();
    this.toneMappingEffect.dispose();
  }
}
