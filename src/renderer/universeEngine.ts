/**
 * Lean Floating-Origin WebGL engine (sole owner of Three.js renderer, camera, and picking).
 * Keeps the Three.js PerspectiveCamera pinned at (0, 0, 0) while universe content shifts
 * in Float64 camera-relative coordinates to eliminate precision jitter across all scales.
 */

import * as THREE from 'three';
import type { CameraPose } from '../core/cameraRig';
import type { QualityProfile, VisualPreset } from '../core/preferences';
import type { ScaleWeights, Vec3D } from '../core/universeScale';
import { worldToCameraRelative } from '../core/universeScale';
import { PostFxPipeline } from './postFx';

export interface PickableEntry {
  id: string;
  name: string;
  object: THREE.Object3D;
  getWorldPos: () => Vec3D;
  radiusKm: number;
  screenFallbackPx?: number;
}

export interface SceneFrameContext {
  cameraPose: CameraPose;
  scaleWeights: ScaleWeights;
  simDate: Date;
  dtSec: number;
  elapsedSec: number;
  dpr?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface UniverseSceneLayer {
  readonly group: THREE.Group;
  update(ctx: SceneFrameContext): void;
  getPickables(): PickableEntry[];
  dispose(): void;
}

export interface PickResult {
  id: string;
  name: string;
  source: 'mesh' | 'screen-fallback';
  distancePx: number;
}

const VOID_CLEAR_COLOR = 0x030508;
const CAMERA_FOV_DEG = 52;
const CAMERA_NEAR = 0.25;
const CAMERA_FAR = 5e13;

export class UniverseEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly canvas: HTMLCanvasElement;
  private readonly resizeObserver: ResizeObserver | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();
  private readonly basisMatrix = new THREE.Matrix4();
  private readonly vecRight = new THREE.Vector3();
  private readonly vecUp = new THREE.Vector3();
  private readonly vecBack = new THREE.Vector3();

  private readonly postFx: PostFxPipeline;
  private layers: UniverseSceneLayer[] = [];
  private disposed = false;
  private width = 1;
  private height = 1;

  constructor(
    canvas: HTMLCanvasElement,
    maxDpr = 2.0,
    options?: {
      quality?: QualityProfile;
      bloomStrength?: number;
      visualPreset?: VisualPreset;
      asciiIntensity?: number;
    },
  ) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setClearColor(VOID_CLEAR_COLOR, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(VOID_CLEAR_COLOR);

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, CAMERA_NEAR, CAMERA_FAR);
    this.camera.position.set(0, 0, 0);

    this.postFx = new PostFxPipeline(
      this.renderer,
      this.scene,
      this.camera,
      options?.quality ?? 'high',
      options?.bloomStrength ?? 0.65,
      options?.visualPreset ?? 'dark-ascii-rpg',
      options?.asciiIntensity ?? 0.72,
    );

    this.handleResize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(canvas.parentElement ?? document.body);
    }
    window.addEventListener('resize', this.handleResize);
  }

  public static isWebGLAvailable(): boolean {
    try {
      const test = document.createElement('canvas');
      return Boolean(
        window.WebGLRenderingContext &&
          (test.getContext('webgl2') || test.getContext('webgl')),
      );
    } catch {
      return false;
    }
  }

  public addLayer(layer: UniverseSceneLayer): void {
    this.layers.push(layer);
    this.scene.add(layer.group);
  }

  public renderFrame(ctx: SceneFrameContext): void {
    if (this.disposed) return;

    // Pin camera strictly at (0,0,0) — Floating Origin removes Float32 vertex jitter
    this.camera.position.set(0, 0, 0);
    const { right, up, forward } = ctx.cameraPose;
    this.vecRight.set(right.x, right.y, right.z);
    this.vecUp.set(up.x, up.y, up.z);
    this.vecBack.set(-forward.x, -forward.y, -forward.z);
    this.basisMatrix.makeBasis(this.vecRight, this.vecUp, this.vecBack);
    this.camera.quaternion.setFromRotationMatrix(this.basisMatrix);
    this.camera.updateMatrixWorld(true);

    const frameCtx: SceneFrameContext = {
      ...ctx,
      dpr: this.renderer.getPixelRatio(),
      viewportWidth: this.width,
      viewportHeight: this.height,
    };
    for (const layer of this.layers) {
      layer.update(frameCtx);
    }

    this.postFx.render(this.scene, this.camera, ctx.dtSec);
  }

  /**
   * 3D Picking via THREE.Raycaster on actual meshes, with a generous screen-space
   * angular fallback so distant planets and asteroids stay effortlessly clickable.
   */
  public pickAtClient(clientX: number, clientY: number, cameraWorldPos: Vec3D): PickResult | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const px = clientX - rect.left;
    const py = clientY - rect.top;
    this.ndc.set((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const pickables: PickableEntry[] = [];
    for (const layer of this.layers) {
      pickables.push(...layer.getPickables());
    }

    // 1. Direct mesh raycast against visible pickable meshes
    const objects = pickables.map((p) => p.object).filter((obj) => obj.visible);
    if (objects.length > 0) {
      const hits = this.raycaster.intersectObjects(objects, false);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const entry = pickables.find((p) => p.object === hitObj);
        if (entry) {
          return {
            id: entry.id,
            name: entry.name,
            source: 'mesh',
            distancePx: 0,
          };
        }
      }
    }

    // 2. Screen-space fallback for tiny distant planets, moons, ISS, and NEOs
    let best: PickResult | null = null;
    for (const entry of pickables) {
      const rel = worldToCameraRelative(entry.getWorldPos(), cameraWorldPos);
      this.projVec.set(rel.x, rel.y, rel.z);
      // Skip points behind camera
      const forwardDot =
        rel.x * -this.vecBack.x +
        rel.y * -this.vecBack.y +
        rel.z * -this.vecBack.z;
      if (forwardDot <= 0) continue;

      this.projVec.project(this.camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * rect.width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * rect.height;
      const distPx = Math.hypot(sx - px, sy - py);
      const maxRadius = entry.screenFallbackPx ?? 24;

      if (distPx <= maxRadius && (!best || distPx < best.distancePx)) {
        best = {
          id: entry.id,
          name: entry.name,
          source: 'screen-fallback',
          distancePx: distPx,
        };
      }
    }

    return best;
  }

  public setMaxDpr(maxDpr: number): void {
    if (this.disposed) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.handleResize();
  }

  public setBloomStrength(strength: number): void {
    if (this.disposed) return;
    this.postFx.setBloomStrength(strength);
  }

  public setVisualPreferences(preset: VisualPreset, asciiIntensity: number): void {
    if (this.disposed) return;
    this.postFx.setAsciiPreferences(preset, asciiIntensity);
  }

  public setQuality(quality: QualityProfile): void {
    if (this.disposed) return;
    const maxDpr = quality === 'ultra' ? 2.0 : quality === 'high' ? 1.5 : 1.25;
    this.setMaxDpr(maxDpr);
    this.postFx.setQuality(quality);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    for (const layer of this.layers) {
      this.scene.remove(layer.group);
      layer.dispose();
    }
    this.layers = [];
    this.postFx.dispose();
    this.renderer.dispose();
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const parent = this.canvas.parentElement ?? document.body;
    const nextW = Math.max(1, parent.clientWidth || window.innerWidth);
    const nextH = Math.max(1, parent.clientHeight || window.innerHeight);
    if (nextW === this.width && nextH === this.height) return;
    this.width = nextW;
    this.height = nextH;
    this.camera.aspect = nextW / nextH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(nextW, nextH, false);
    this.postFx.setSize(nextW, nextH);
  };
}
