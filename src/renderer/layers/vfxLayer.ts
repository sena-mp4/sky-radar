/**
 * Dynamic VFX Layer powered by `three.quarks` (`BatchedRenderer`).
 *  - Parallax cosmic dust motes orbiting camera origin (Floating-Origin safe).
 *  - Velocity-stretched warp streaks during spline fly-to & fast zooming.
 *  - Atmospheric entry wisps when diving below ~220 km on Earth / Mars / Venus / Titan.
 *  - Single-draw-call anti-solar dust/ion trails behind NASA NEO Sculta asteroids.
 * 100% gated by `preferences.vfxEnabled` (zero CPU/GPU update cost when OFF).
 */

import * as THREE from 'three';
import {
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ConstantColor,
  ConstantValue,
  Gradient,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  RenderMode,
  SizeOverLife,
  SphereEmitter,
  Vector3 as QVector3,
  Vector4 as QVector4,
} from 'three.quarks';
import type { CelestialRegistry } from '../../core/celestialRegistry';
import type { AppPreferences } from '../../core/preferences';
import { worldToCameraRelative } from '../../core/universeScale';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const ATMOSPHERIC_ENTRY_WORLDS = new Set(['earth', 'mars', 'venus', 'titan']);
const MAX_NEO_TRAILS = 48;

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(215,240,255,0.68)');
  g.addColorStop(0.65, 'rgba(130,190,245,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class VfxLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly batchRenderer: BatchedRenderer;
  private readonly particleTex: THREE.CanvasTexture;
  private readonly dustSystem: ParticleSystem;
  private readonly warpSystem: ParticleSystem;
  private readonly entrySystem: ParticleSystem;
  private readonly systems: ParticleSystem[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly neoTrailGeo: THREE.BufferGeometry;
  private readonly neoTrailMat: THREE.LineBasicMaterial;
  private readonly neoTrailLines: THREE.LineSegments;
  private readonly neoTrailPositions = new Float32Array(MAX_NEO_TRAILS * 2 * 3);
  private readonly neoTrailColors = new Float32Array(MAX_NEO_TRAILS * 2 * 3);

  private vfxEnabled: boolean;
  private showNeos = true;
  private disposed = false;

  private readonly tmpDir = new THREE.Vector3();

  constructor(registry: CelestialRegistry, initialEnabled = true) {
    this.registry = registry;
    this.vfxEnabled = initialEnabled;
    this.particleTex = createSoftParticleTexture();
    this.batchRenderer = new BatchedRenderer();
    this.batchRenderer.frustumCulled = false;

    const dustMat = new THREE.MeshBasicMaterial({
      map: this.particleTex,
      color: 0xaed4f5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const warpMat = new THREE.MeshBasicMaterial({
      map: this.particleTex,
      color: 0xcbeeff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const entryMat = new THREE.MeshBasicMaterial({
      map: this.particleTex,
      color: 0xffb36b,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.materials.push(dustMat, warpMat, entryMat);

    // 1. Ambient parallax cosmic dust motes around camera
    this.dustSystem = new ParticleSystem({
      duration: 6,
      looping: true,
      prewarm: true,
      startLife: new IntervalValue(3.0, 5.5),
      startSpeed: new IntervalValue(0.6, 2.2),
      startSize: new IntervalValue(0.35, 0.95),
      startColor: new ConstantColor(new QVector4(0.62, 0.80, 1.0, 0.52)),
      emissionOverTime: new ConstantValue(16),
      worldSpace: false,
      shape: new SphereEmitter({ radius: 42, thickness: 0.72 }),
      material: dustMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(0.55, 0.78, 1.0), 0],
              [new QVector3(0.75, 0.90, 1.0), 1],
            ],
            [
              [0.0, 0],
              [0.48, 0.5],
              [0.0, 1],
            ],
          ),
        ),
        new SizeOverLife(
          new PiecewiseBezier([[new Bezier(0.15, 0.95, 0.85, 0.1), 0]]),
        ),
      ],
    });
    this.dustSystem.emitter.renderOrder = 8;

    // 2. Velocity-stretched warp streaks during fly-to / fast zoom
    this.warpSystem = new ParticleSystem({
      duration: 2,
      looping: true,
      startLife: new IntervalValue(0.45, 0.9),
      startSpeed: new IntervalValue(18, 42),
      startSize: new IntervalValue(0.18, 0.45),
      startColor: new ConstantColor(new QVector4(0.78, 0.93, 1.0, 0.85)),
      emissionOverTime: new ConstantValue(0),
      worldSpace: false,
      shape: new SphereEmitter({ radius: 26, thickness: 0.85 }),
      material: warpMat,
      renderMode: RenderMode.StretchedBillBoard,
      rendererEmitterSettings: {
        speedFactor: 0.35,
        lengthFactor: 2.2,
      },
      behaviors: [
        new SizeOverLife(
          new PiecewiseBezier([[new Bezier(0.1, 1.0, 0.8, 0.0), 0]]),
        ),
      ],
    });
    this.warpSystem.emitter.renderOrder = 9;

    // 3. Atmospheric entry wisps when diving below ~220 km on Earth / Mars / Venus / Titan
    this.entrySystem = new ParticleSystem({
      duration: 2,
      looping: true,
      startLife: new IntervalValue(0.35, 0.75),
      startSpeed: new IntervalValue(14, 28),
      startSize: new IntervalValue(0.35, 0.9),
      startColor: new ConstantColor(new QVector4(1.0, 0.68, 0.38, 0.52)),
      emissionOverTime: new ConstantValue(0),
      worldSpace: false,
      shape: new SphereEmitter({ radius: 18, thickness: 0.95 }),
      material: entryMat,
      renderMode: RenderMode.StretchedBillBoard,
      rendererEmitterSettings: {
        speedFactor: 0.42,
        lengthFactor: 2.8,
      },
      behaviors: [
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1.0, 0.82, 0.52), 0],
              [new QVector3(0.35, 0.72, 1.0), 1],
            ],
            [
              [0.65, 0],
              [0.0, 1],
            ],
          ),
        ),
      ],
    });
    this.entrySystem.emitter.renderOrder = 10;

    this.systems.push(this.dustSystem, this.warpSystem, this.entrySystem);
    for (const sys of this.systems) {
      this.group.add(sys.emitter);
      this.batchRenderer.addSystem(sys);
    }
    this.group.add(this.batchRenderer);

    // 4. Anti-solar luminous dust/ion trails behind NASA NEO Sculta asteroids
    this.neoTrailGeo = new THREE.BufferGeometry();
    this.neoTrailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.neoTrailPositions, 3),
    );
    this.neoTrailGeo.setAttribute('color', new THREE.BufferAttribute(this.neoTrailColors, 3));
    this.neoTrailGeo.setDrawRange(0, 0);
    this.neoTrailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.neoTrailLines = new THREE.LineSegments(this.neoTrailGeo, this.neoTrailMat);
    this.neoTrailLines.frustumCulled = false;
    this.neoTrailLines.renderOrder = 4;
    this.group.add(this.neoTrailLines);

    this.group.visible = this.vfxEnabled;
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.vfxEnabled = prefs.vfxEnabled;
    this.showNeos = prefs.layers.asteroids;
    this.group.visible = this.vfxEnabled;
    this.neoTrailLines.visible = this.vfxEnabled && this.showNeos;
  }

  public getPickables(): PickableEntry[] {
    return [];
  }

  public update(ctx: SceneFrameContext): void {
    if (this.disposed || !this.vfxEnabled) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const { cameraPose } = ctx;
    const forward = cameraPose.forward;

    // Position emitters smoothly slightly ahead of pinned camera origin (0,0,0)
    const anchorDist = 30;
    this.dustSystem.emitter.position.set(
      forward.x * anchorDist * 0.4,
      forward.y * anchorDist * 0.4,
      forward.z * anchorDist * 0.4,
    );
    this.warpSystem.emitter.position.set(
      forward.x * 24,
      forward.y * 24,
      forward.z * 24,
    );
    this.entrySystem.emitter.position.set(
      forward.x * 20,
      forward.y * 20,
      forward.z * 20,
    );

    const speed = ctx.cameraSpeedKms ?? 0;
    const isWarping = cameraPose.isFlyingTo || speed > Math.max(250, cameraPose.altitudeKm * 0.65);
    const warpRate = cameraPose.isFlyingTo ? 42 : isWarping ? 28 : 0;
    (this.warpSystem.emissionOverTime as ConstantValue).value = warpRate;

    const inAtmo =
      ATMOSPHERIC_ENTRY_WORLDS.has(cameraPose.focusId) && cameraPose.altitudeKm < 220;
    const entryIntensity = inAtmo ? Math.max(0, 1 - cameraPose.altitudeKm / 220) : 0;
    (this.entrySystem.emissionOverTime as ConstantValue).value = entryIntensity * 34;

    this.batchRenderer.update(Math.min(0.05, Math.max(0.001, ctx.dtSec)));

    this.updateNeoTrails(ctx);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const sys of this.systems) {
      this.batchRenderer.deleteSystem(sys);
      sys.dispose();
    }
    this.systems.length = 0;
    for (const m of this.materials) m.dispose();
    this.materials.length = 0;
    this.particleTex.dispose();
    this.neoTrailGeo.dispose();
    this.neoTrailMat.dispose();
  }

  private updateNeoTrails(ctx: SceneFrameContext): void {
    if (!this.showNeos) {
      this.neoTrailGeo.setDrawRange(0, 0);
      return;
    }

    const camPos = ctx.cameraPose.position;
    const neos = this.registry.getAsteroids();
    let segIdx = 0;

    for (const neo of neos) {
      if (segIdx >= MAX_NEO_TRAILS) break;
      const wp = neo.worldPos;
      const sunLen = Math.hypot(wp.x, wp.y, wp.z);
      if (sunLen < 1e-3) continue;

      const rel = worldToCameraRelative(wp, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      if (dist > 6e8) continue;

      // Tail points strictly away from the Sun (anti-solar direction)
      this.tmpDir.set(wp.x / sunLen, wp.y / sunLen, wp.z / sunLen);
      const tailLen = Math.max(neo.def.radiusKm * 7.5, Math.min(neo.def.radiusKm * 28, dist * 0.04));

      const base = segIdx * 6;
      this.neoTrailPositions[base] = rel.x;
      this.neoTrailPositions[base + 1] = rel.y;
      this.neoTrailPositions[base + 2] = rel.z;
      this.neoTrailPositions[base + 3] = rel.x + this.tmpDir.x * tailLen;
      this.neoTrailPositions[base + 4] = rel.y + this.tmpDir.y * tailLen;
      this.neoTrailPositions[base + 5] = rel.z + this.tmpDir.z * tailLen;

      if (neo.meta?.hazardous) {
        this.neoTrailColors[base] = 1.0;
        this.neoTrailColors[base + 1] = 0.56;
        this.neoTrailColors[base + 2] = 0.34;
      } else {
        this.neoTrailColors[base] = 0.54;
        this.neoTrailColors[base + 1] = 0.85;
        this.neoTrailColors[base + 2] = 1.0;
      }
      this.neoTrailColors[base + 3] = 0.02;
      this.neoTrailColors[base + 4] = 0.04;
      this.neoTrailColors[base + 5] = 0.08;
      segIdx++;
    }

    const posAttr = this.neoTrailGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.neoTrailGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.neoTrailGeo.setDrawRange(0, segIdx * 2);
  }
}
