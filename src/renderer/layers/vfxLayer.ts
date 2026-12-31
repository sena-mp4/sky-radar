/**
 * Dynamic VFX Layer (v1.1):
 *  - Pooled LogDepthBuf GPU Shooting Star & Bolide System (custom quad-ribbon ShaderMaterial
 *    with ALL 4 `logdepthbuf` chunks, AdditiveBlending, HDR 1.7-2.4 heads + tapering trails):
 *      1. Earth Atmospheric Fireballs arcing across upper atmosphere (~100-160 km).
 *      2. Interplanetary & Deep-Space Shooting Stars streaking across the live view-cone.
 *  - `three.quarks` dust motes, velocity-stretched warp streaks & atmospheric entry wisps.
 *  - `logdepthbuf` x4 luminous anti-solar trails for NASA NEOs & radial solar-wind streamers.
 * 100% gated by `preferences.vfxEnabled` (zero CPU/GPU cost when OFF).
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
import { EARTH_RADIUS_KM, worldToCameraRelative } from '../../core/universeScale';
import { isSphereInViewCone } from '../../core/viewCone';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const ATMOSPHERIC_ENTRY_WORLDS = new Set(['earth', 'mars', 'venus', 'titan']);
const MAX_NEO_TRAILS = 48;
const MAX_DEEP_METEORS = 14;
const MAX_FIREBALLS = 8;
const MAX_SOLAR_WIND = 36;

interface MeteorSlot {
  active: boolean;
  age: number;
  life: number;
  cooldown: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  len: number;
  width: number;
  hdrGain: number;
  color: [number, number, number];
}

interface FireballSlot {
  active: boolean;
  age: number;
  life: number;
  cooldown: number;
  latRad: number;
  lonRad: number;
  dirAng: number;
  angSpeed: number;
  altKm: number;
  lenKm: number;
  color: [number, number, number];
  hdrGain: number;
}

const RIBBON_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aColor;
attribute vec2 aRibbonUv;
attribute float aHdr;
varying vec3 vColor;
varying vec2 vRibbonUv;
varying float vHdr;
void main() {
  vColor = aColor;
  vRibbonUv = aRibbonUv;
  vHdr = aHdr;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const RIBBON_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying vec2 vRibbonUv;
varying float vHdr;
void main() {
  // vRibbonUv.x: 0 = tail end, 1 = incandescent meteor head
  // vRibbonUv.y: -1..1 across ribbon width
  float along = clamp(vRibbonUv.x, 0.0, 1.0);
  float across = abs(vRibbonUv.y);
  float coreWidth = mix(0.18, 0.85, along);
  float transverse = exp(-pow(across / max(0.08, coreWidth), 2.0) * 3.8);
  float headGlow = exp(-pow((1.0 - along) * 9.5, 2.0)) * 1.45;
  float tailFade = pow(along, 1.55);
  float intensity = (tailFade * 0.82 + headGlow) * transverse;
  if (intensity < 0.015) discard;
  vec3 hotCore = mix(vColor, vec3(1.0, 0.99, 0.96), clamp(headGlow * 0.65, 0.0, 0.85));
  gl_FragColor = vec4(hotCore * vHdr * intensity, clamp(intensity * 0.92, 0.0, 1.0));
  #include <logdepthbuf_fragment>
}
`;

const LINE_LOG_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vColor;
void main() {
  vColor = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const LINE_LOG_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec3 vColor;
void main() {
  float lum = max(vColor.r, max(vColor.g, vColor.b));
  if (lum < 0.01) discard;
  gl_FragColor = vec4(vColor, uOpacity);
  #include <logdepthbuf_fragment>
}
`;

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

const SPECTRAL_METEORS: ReadonlyArray<[number, number, number]> = [
  [0.52, 1.0, 0.78], // emerald-white (magnesium meteor)
  [1.0, 0.76, 0.36], // golden-amber bolide (sodium/iron)
  [0.72, 0.94, 1.0], // cyan-ice
  [0.98, 0.95, 1.0], // blazing white
];

function createRibbonPool(maxCount: number): {
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  pos: Float32Array;
  col: Float32Array;
  uv: Float32Array;
  hdr: Float32Array;
} {
  const verts = maxCount * 6; // 2 triangles per quad ribbon
  const pos = new Float32Array(verts * 3);
  const col = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const hdr = new Float32Array(verts);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aRibbonUv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aHdr', new THREE.BufferAttribute(hdr, 1));
  geo.setDrawRange(0, 0);

  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  return { geo, mat, mesh, pos, col, uv, hdr };
}

function writeQuadRibbon(
  pool: ReturnType<typeof createRibbonPool>,
  slotIdx: number,
  hx: number,
  hy: number,
  hz: number,
  tx: number,
  ty: number,
  tz: number,
  sx: number,
  sy: number,
  sz: number,
  width: number,
  color: readonly [number, number, number],
  hdrVal: number,
): void {
  const hw = width * 0.5;
  const wx = sx * hw;
  const wy = sy * hw;
  const wz = sz * hw;
  const b3 = slotIdx * 18;
  const b2 = slotIdx * 12;
  const b1 = slotIdx * 6;

  // Tail-left, Tail-right, Head-right | Tail-left, Head-right, Head-left
  pool.pos[b3] = tx - wx; pool.pos[b3 + 1] = ty - wy; pool.pos[b3 + 2] = tz - wz;
  pool.pos[b3 + 3] = tx + wx; pool.pos[b3 + 4] = ty + wy; pool.pos[b3 + 5] = tz + wz;
  pool.pos[b3 + 6] = hx + wx; pool.pos[b3 + 7] = hy + wy; pool.pos[b3 + 8] = hz + wz;

  pool.pos[b3 + 9] = tx - wx; pool.pos[b3 + 10] = ty - wy; pool.pos[b3 + 11] = tz - wz;
  pool.pos[b3 + 12] = hx + wx; pool.pos[b3 + 13] = hy + wy; pool.pos[b3 + 14] = hz + wz;
  pool.pos[b3 + 15] = hx - wx; pool.pos[b3 + 16] = hy - wy; pool.pos[b3 + 17] = hz - wz;

  pool.uv[b2] = 0; pool.uv[b2 + 1] = -1;
  pool.uv[b2 + 2] = 0; pool.uv[b2 + 3] = 1;
  pool.uv[b2 + 4] = 1; pool.uv[b2 + 5] = 1;

  pool.uv[b2 + 6] = 0; pool.uv[b2 + 7] = -1;
  pool.uv[b2 + 8] = 1; pool.uv[b2 + 9] = 1;
  pool.uv[b2 + 10] = 1; pool.uv[b2 + 11] = -1;

  for (let v = 0; v < 6; v++) {
    pool.col[b3 + v * 3] = color[0];
    pool.col[b3 + v * 3 + 1] = color[1];
    pool.col[b3 + v * 3 + 2] = color[2];
    pool.hdr[b1 + v] = hdrVal;
  }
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
  private readonly neoTrailMat: THREE.ShaderMaterial;
  private readonly neoTrailLines: THREE.LineSegments;
  private readonly neoTrailPositions = new Float32Array(MAX_NEO_TRAILS * 2 * 3);
  private readonly neoTrailColors = new Float32Array(MAX_NEO_TRAILS * 2 * 3);

  // Pooled LogDepthBuf GPU Shooting Star & Earth Atmospheric Fireball ribbons
  private readonly deepPool: ReturnType<typeof createRibbonPool>;
  private readonly fireballPool: ReturnType<typeof createRibbonPool>;
  private readonly meteors: MeteorSlot[] = [];
  private readonly fireballs: FireballSlot[] = [];

  // LogDepthBuf radial solar-wind stream filaments near the Sun
  private readonly solarWindGeo: THREE.BufferGeometry;
  private readonly solarWindMat: THREE.ShaderMaterial;
  private readonly solarWindLines: THREE.LineSegments;
  private readonly solarWindPositions = new Float32Array(MAX_SOLAR_WIND * 2 * 3);
  private readonly solarWindColors = new Float32Array(MAX_SOLAR_WIND * 2 * 3);
  private readonly solarWindSeeds: Array<{ dirX: number; dirY: number; dirZ: number; phase: number; speed: number }> = [];

  private vfxEnabled: boolean;
  private showNeos = true;
  private deepBudget = MAX_DEEP_METEORS;
  private fireballBudget = MAX_FIREBALLS;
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
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.15, 0.95, 0.85, 0.1), 0]])),
      ],
    });
    this.dustSystem.emitter.renderOrder = 8;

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
      rendererEmitterSettings: { speedFactor: 0.35, lengthFactor: 2.2 },
      behaviors: [new SizeOverLife(new PiecewiseBezier([[new Bezier(0.1, 1.0, 0.8, 0.0), 0]]))],
    });
    this.warpSystem.emitter.renderOrder = 9;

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
      rendererEmitterSettings: { speedFactor: 0.42, lengthFactor: 2.8 },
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

    // LogDepthBuf NEO trails
    this.neoTrailGeo = new THREE.BufferGeometry();
    this.neoTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.neoTrailPositions, 3));
    this.neoTrailGeo.setAttribute('color', new THREE.BufferAttribute(this.neoTrailColors, 3));
    this.neoTrailGeo.setDrawRange(0, 0);
    this.neoTrailMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0.78 } },
      vertexShader: LINE_LOG_VERT,
      fragmentShader: LINE_LOG_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.neoTrailLines = new THREE.LineSegments(this.neoTrailGeo, this.neoTrailMat);
    this.neoTrailLines.frustumCulled = false;
    this.neoTrailLines.renderOrder = 4;
    this.group.add(this.neoTrailLines);

    // Pooled LogDepthBuf GPU Interplanetary & Deep-Space Shooting Stars
    this.deepPool = createRibbonPool(MAX_DEEP_METEORS);
    this.group.add(this.deepPool.mesh);
    for (let i = 0; i < MAX_DEEP_METEORS; i++) {
      const c = SPECTRAL_METEORS[i % SPECTRAL_METEORS.length];
      this.meteors.push({
        active: false,
        age: 0,
        life: 0.8,
        cooldown: i < 3 ? 0.15 + i * 0.35 : 0.4 + Math.random() * 2.4,
        px: 0,
        py: 0,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        len: 7.5,
        width: 0.34,
        hdrGain: 1.85,
        color: [c[0], c[1], c[2]],
      });
    }

    // Pooled LogDepthBuf GPU Earth Atmospheric Fireballs (~100-160 km shell)
    this.fireballPool = createRibbonPool(MAX_FIREBALLS);
    this.group.add(this.fireballPool.mesh);
    for (let i = 0; i < MAX_FIREBALLS; i++) {
      const isEmerald = i % 2 === 0;
      this.fireballs.push({
        active: false,
        age: 0,
        life: 1.35,
        cooldown: i * 0.45,
        latRad: 0,
        lonRad: 0,
        dirAng: 0,
        angSpeed: 0.12,
        altKm: 120,
        lenKm: 950,
        color: isEmerald ? [0.46, 1.0, 0.72] : [1.0, 0.74, 0.32],
        hdrGain: 2.35,
      });
    }

    // LogDepthBuf Solar Wind Streamers
    let sSeed = 2026_12;
    const rand = (): number => {
      sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
      return sSeed / 4294967296;
    };
    for (let i = 0; i < MAX_SOLAR_WIND; i++) {
      const a = rand() * Math.PI * 2;
      const e = (rand() - 0.5) * 0.65;
      this.solarWindSeeds.push({
        dirX: Math.cos(e) * Math.cos(a),
        dirY: Math.sin(e),
        dirZ: Math.cos(e) * Math.sin(a),
        phase: rand(),
        speed: 0.14 + rand() * 0.22,
      });
    }
    this.solarWindGeo = new THREE.BufferGeometry();
    this.solarWindGeo.setAttribute('position', new THREE.BufferAttribute(this.solarWindPositions, 3));
    this.solarWindGeo.setAttribute('color', new THREE.BufferAttribute(this.solarWindColors, 3));
    this.solarWindGeo.setDrawRange(0, 0);
    this.solarWindMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0.48 } },
      vertexShader: LINE_LOG_VERT,
      fragmentShader: LINE_LOG_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.solarWindLines = new THREE.LineSegments(this.solarWindGeo, this.solarWindMat);
    this.solarWindLines.frustumCulled = false;
    this.solarWindLines.renderOrder = 3;
    this.group.add(this.solarWindLines);

    this.group.visible = this.vfxEnabled;
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.vfxEnabled = prefs.vfxEnabled;
    this.showNeos = prefs.layers.asteroids;
    if (prefs.quality === 'ultra') {
      this.deepBudget = MAX_DEEP_METEORS;
      this.fireballBudget = MAX_FIREBALLS;
    } else if (prefs.quality === 'high') {
      this.deepBudget = 10;
      this.fireballBudget = 6;
    } else if (prefs.quality === 'balanced') {
      this.deepBudget = 5;
      this.fireballBudget = 3;
    } else {
      this.deepBudget = 0;
      this.fireballBudget = 0;
    }
    this.group.visible = this.vfxEnabled;
    this.neoTrailLines.visible = this.vfxEnabled && this.showNeos;
    this.deepPool.mesh.visible = this.vfxEnabled && this.deepBudget > 0;
    this.fireballPool.mesh.visible = this.vfxEnabled && this.fireballBudget > 0;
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

    const anchorDist = 30;
    this.dustSystem.emitter.position.set(
      forward.x * anchorDist * 0.4,
      forward.y * anchorDist * 0.4,
      forward.z * anchorDist * 0.4,
    );
    this.warpSystem.emitter.position.set(forward.x * 24, forward.y * 24, forward.z * 24);
    this.entrySystem.emitter.position.set(forward.x * 20, forward.y * 20, forward.z * 20);

    const speed = ctx.cameraSpeedKms ?? 0;
    const isWarping = cameraPose.isFlyingTo || speed > Math.max(250, cameraPose.altitudeKm * 0.65);
    (this.warpSystem.emissionOverTime as ConstantValue).value = cameraPose.isFlyingTo
      ? 42
      : isWarping
        ? 28
        : 0;

    const inAtmo =
      ATMOSPHERIC_ENTRY_WORLDS.has(cameraPose.focusId) && cameraPose.altitudeKm < 220;
    (this.entrySystem.emissionOverTime as ConstantValue).value = inAtmo
      ? Math.max(0, 1 - cameraPose.altitudeKm / 220) * 34
      : 0;

    this.batchRenderer.update(Math.min(0.05, Math.max(0.001, ctx.dtSec)));

    this.updateNeoTrails(ctx);
    this.updateDeepShootingStars(ctx);
    this.updateEarthFireballs(ctx);
    this.updateSolarWind(ctx);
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
    this.deepPool.geo.dispose();
    this.deepPool.mat.dispose();
    this.fireballPool.geo.dispose();
    this.fireballPool.mat.dispose();
    this.solarWindGeo.dispose();
    this.solarWindMat.dispose();
  }

  private updateDeepShootingStars(ctx: SceneFrameContext): void {
    const budget = this.deepBudget;
    if (budget <= 0) {
      this.deepPool.geo.setDrawRange(0, 0);
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, ctx.dtSec));
    const { forward, right, up } = ctx.cameraPose;
    let slotIdx = 0;

    for (let i = 0; i < budget; i++) {
      const m = this.meteors[i];
      if (!m.active) {
        m.cooldown -= dt;
        if (m.cooldown <= 0) {
          m.active = true;
          m.age = 0;
          m.life = 0.65 + Math.random() * 0.85;
          m.len = 6.2 + Math.random() * 8.5;
          m.width = 0.28 + Math.random() * 0.34;
          m.hdrGain = 1.7 + Math.random() * 0.7;
          const distAhead = 28 + Math.random() * 24;
          const ox = (Math.random() - 0.5) * 42;
          const oy = (Math.random() - 0.5) * 26;
          m.px = forward.x * distAhead + right.x * ox + up.x * oy;
          m.py = forward.y * distAhead + right.y * ox + up.y * oy;
          m.pz = forward.z * distAhead + right.z * ox + up.z * oy;

          const speed = 28 + Math.random() * 24;
          const ang = Math.random() * Math.PI * 2;
          const dirX = Math.cos(ang) * right.x + Math.sin(ang) * up.x * 0.7 - 0.12 * forward.x;
          const dirY = Math.cos(ang) * right.y + Math.sin(ang) * up.y * 0.7 - 0.12 * forward.y;
          const dirZ = Math.cos(ang) * right.z + Math.sin(ang) * up.z * 0.7 - 0.12 * forward.z;
          const dLen = Math.max(1e-4, Math.hypot(dirX, dirY, dirZ));
          m.vx = (dirX / dLen) * speed;
          m.vy = (dirY / dLen) * speed;
          m.vz = (dirZ / dLen) * speed;
        }
        continue;
      }

      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        m.cooldown = 0.75 + Math.random() * 3.1;
        continue;
      }

      m.px += m.vx * dt;
      m.py += m.vy * dt;
      m.pz += m.vz * dt;

      const fade = Math.sin((m.age / m.life) * Math.PI);
      const speedLen = Math.max(1e-4, Math.hypot(m.vx, m.vy, m.vz));
      const dx = m.vx / speedLen;
      const dy = m.vy / speedLen;
      const dz = m.vz / speedLen;

      // Cross dir with view forward to build billboarded quad ribbon facing camera
      let sx = dy * forward.z - dz * forward.y;
      let sy = dz * forward.x - dx * forward.z;
      let sz = dx * forward.y - dy * forward.x;
      const sLen = Math.max(1e-4, Math.hypot(sx, sy, sz));
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;

      writeQuadRibbon(
        this.deepPool,
        slotIdx,
        m.px,
        m.py,
        m.pz,
        m.px - dx * m.len,
        m.py - dy * m.len,
        m.pz - dz * m.len,
        sx,
        sy,
        sz,
        m.width * (0.75 + 0.55 * fade),
        m.color,
        m.hdrGain * fade,
      );
      slotIdx++;
    }

    (this.deepPool.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.deepPool.geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (this.deepPool.geo.getAttribute('aRibbonUv') as THREE.BufferAttribute).needsUpdate = true;
    (this.deepPool.geo.getAttribute('aHdr') as THREE.BufferAttribute).needsUpdate = true;
    this.deepPool.geo.setDrawRange(0, slotIdx * 6);
  }

  private updateEarthFireballs(ctx: SceneFrameContext): void {
    const budget = this.fireballBudget;
    const earth = this.registry.getBody('earth');
    if (budget <= 0 || !earth) {
      this.fireballPool.geo.setDrawRange(0, 0);
      return;
    }

    const eRel = worldToCameraRelative(earth.worldPos, ctx.cameraPose.position);
    const earthDist = Math.hypot(eRel.x, eRel.y, eRel.z);
    if (
      earthDist > 160_000 ||
      !isSphereInViewCone(eRel.x, eRel.y, eRel.z, EARTH_RADIUS_KM * 1.15, ctx.viewCone)
    ) {
      this.fireballPool.geo.setDrawRange(0, 0);
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, ctx.dtSec));
    let slotIdx = 0;

    for (let i = 0; i < budget; i++) {
      const f = this.fireballs[i];
      if (!f.active) {
        f.cooldown -= dt;
        if (f.cooldown <= 0) {
          f.active = true;
          f.age = 0;
          f.life = 1.05 + Math.random() * 1.15;
          f.latRad = (Math.random() - 0.5) * 1.85;
          f.lonRad = Math.random() * Math.PI * 2;
          f.dirAng = Math.random() * Math.PI * 2;
          f.angSpeed = 0.08 + Math.random() * 0.14;
          f.altKm = 105 + Math.random() * 58;
          f.lenKm = 680 + Math.random() * 980;
          f.hdrGain = 1.9 + Math.random() * 0.5;
        }
        continue;
      }

      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        f.cooldown = 0.65 + Math.random() * 2.8;
        continue;
      }

      const rShell = EARTH_RADIUS_KM + f.altKm;
      const headAng = f.age * f.angSpeed;
      const tailAng = Math.max(0, headAng - f.lenKm / rShell);

      const samplePos = (arc: number): [number, number, number] => {
        const lat = f.latRad + Math.sin(f.dirAng) * arc;
        const lon = f.lonRad + Math.cos(f.dirAng) * arc;
        const cl = Math.cos(lat);
        return [
          eRel.x + Math.cos(lon) * cl * rShell,
          eRel.y + Math.sin(lat) * rShell,
          eRel.z + Math.sin(lon) * cl * rShell,
        ];
      };

      const [hx, hy, hz] = samplePos(headAng);
      const [tx, ty, tz] = samplePos(tailAng);
      const dx = hx - tx;
      const dy = hy - ty;
      const dz = hz - tz;
      // Normal pointing outward from Earth makes ribbon hug horizon nicely
      let sx = (hy - eRel.y) * dz - (hz - eRel.z) * dy;
      let sy = (hz - eRel.z) * dx - (hx - eRel.x) * dz;
      let sz = (hx - eRel.x) * dy - (hy - eRel.y) * dx;
      const sLen = Math.max(1e-4, Math.hypot(sx, sy, sz));
      sx /= sLen;
      sy /= sLen;
      sz /= sLen;

      const fade = Math.sin((f.age / f.life) * Math.PI);
      const widthKm = Math.max(38, Math.min(185, earthDist * 0.0055));
      writeQuadRibbon(
        this.fireballPool,
        slotIdx,
        hx,
        hy,
        hz,
        tx,
        ty,
        tz,
        sx,
        sy,
        sz,
        widthKm,
        f.color,
        f.hdrGain * fade,
      );
      slotIdx++;
    }

    (this.fireballPool.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.fireballPool.geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (this.fireballPool.geo.getAttribute('aRibbonUv') as THREE.BufferAttribute).needsUpdate = true;
    (this.fireballPool.geo.getAttribute('aHdr') as THREE.BufferAttribute).needsUpdate = true;
    this.fireballPool.geo.setDrawRange(0, slotIdx * 6);
  }

  private updateSolarWind(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const helioDist = Math.hypot(camPos.x, camPos.y, camPos.z);
    if (this.deepBudget <= 0 || helioDist > 6.0e8 || ctx.scaleWeights.galaxy > 0.35) {
      this.solarWindGeo.setDrawRange(0, 0);
      return;
    }

    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    const fade =
      Math.max(0, Math.min(1, 1 - helioDist / 6.0e8)) * (1 - ctx.scaleWeights.atmosphere * 0.8);
    let segIdx = 0;
    for (let i = 0; i < MAX_SOLAR_WIND; i++) {
      const s = this.solarWindSeeds[i];
      const u = (ctx.elapsedSec * s.speed + s.phase) % 1.0;
      const r0 = 8.5e5 + u * 2.2e7;
      const r1 = r0 + 1.8e6;
      const base = segIdx * 6;
      this.solarWindPositions[base] = sunRel.x + s.dirX * r0;
      this.solarWindPositions[base + 1] = sunRel.y + s.dirY * r0;
      this.solarWindPositions[base + 2] = sunRel.z + s.dirZ * r0;
      this.solarWindPositions[base + 3] = sunRel.x + s.dirX * r1;
      this.solarWindPositions[base + 4] = sunRel.y + s.dirY * r1;
      this.solarWindPositions[base + 5] = sunRel.z + s.dirZ * r1;

      const alpha = Math.sin(u * Math.PI) * fade * 1.35;
      this.solarWindColors[base] = 1.0 * alpha;
      this.solarWindColors[base + 1] = 0.82 * alpha;
      this.solarWindColors[base + 2] = 0.44 * alpha;
      this.solarWindColors[base + 3] = 0.25 * alpha;
      this.solarWindColors[base + 4] = 0.52 * alpha;
      this.solarWindColors[base + 5] = 0.85 * alpha;
      segIdx++;
    }
    (this.solarWindGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.solarWindGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.solarWindGeo.setDrawRange(0, segIdx * 2);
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
      if (dist > 6e8 || !isSphereInViewCone(rel.x, rel.y, rel.z, neo.def.radiusKm * 30, ctx.viewCone)) {
        continue;
      }

      this.tmpDir.set(wp.x / sunLen, wp.y / sunLen, wp.z / sunLen);
      const tailLen = Math.max(neo.def.radiusKm * 8.5, Math.min(neo.def.radiusKm * 32, dist * 0.045));

      const base = segIdx * 6;
      this.neoTrailPositions[base] = rel.x;
      this.neoTrailPositions[base + 1] = rel.y;
      this.neoTrailPositions[base + 2] = rel.z;
      this.neoTrailPositions[base + 3] = rel.x + this.tmpDir.x * tailLen;
      this.neoTrailPositions[base + 4] = rel.y + this.tmpDir.y * tailLen;
      this.neoTrailPositions[base + 5] = rel.z + this.tmpDir.z * tailLen;

      if (neo.meta?.hazardous) {
        this.neoTrailColors[base] = 1.35;
        this.neoTrailColors[base + 1] = 0.68;
        this.neoTrailColors[base + 2] = 0.36;
      } else {
        this.neoTrailColors[base] = 0.66;
        this.neoTrailColors[base + 1] = 1.05;
        this.neoTrailColors[base + 2] = 1.25;
      }
      this.neoTrailColors[base + 3] = 0.02;
      this.neoTrailColors[base + 4] = 0.04;
      this.neoTrailColors[base + 5] = 0.08;
      segIdx++;
    }

    (this.neoTrailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.neoTrailGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.neoTrailGeo.setDrawRange(0, segIdx * 2);
  }
}
