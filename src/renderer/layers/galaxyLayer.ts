/**
 * Deep-space & Galactic living layer:
 *  - True 3D parallax catalog stars (public/data/stars.json) with spectral colors & HDR glow.
 *  - Differentially rotating Milky Way spiral (inner arms orbit faster than outer arms on GPU).
 *  - Sagittarius A* event horizon + tilted HDR glowing accretion disk + photon ring.
 *  - 5 fly-through volumetric nebulae (Orion, Carina, Eagle, Crab, Lagoon) with non-ASCII fBM gas
 *    and embedded hot young HDR stars.
 *
 * Every custom ShaderMaterial explicitly includes Three.js logarithmic depth buffer chunks.
 */

import * as THREE from 'three';
import {
  GALACTIC_CENTER_WORLD_POS,
  NEBULA_DEFS,
  type CelestialRegistry,
} from '../../core/celestialRegistry';
import type { LayerPreferences, QualityProfile } from '../../core/preferences';
import {
  GALAXY_RADIUS_LY,
  galacticLyToWorldKm,
  worldToCameraRelative,
} from '../../core/universeScale';
import { NOCTURNAL_NEBULA_PALETTES } from '../ascii/celestialPalette';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

type StarRecord = [number, number, number, number, string?];

const DEG2RAD = Math.PI / 180;

function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.35, Math.min(2.0, bv));
  if (t < -0.1) return [0.68, 0.80, 1.0]; // O/B hot blue-white
  if (t < 0.25) return [0.88, 0.93, 1.0]; // A white-blue
  if (t < 0.6) return [1.0, 0.97, 0.90]; // F/G warm white-gold
  if (t < 1.15) return [1.0, 0.84, 0.62]; // K amber
  return [1.0, 0.64, 0.45]; // M cool red-orange
}

function hashFloat(i: number): number {
  let x = (i ^ 61) ^ (i >>> 16);
  x = x + (x << 3);
  x = x ^ (x >>> 4);
  x = Math.imul(x, 0x27d4eb2d);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

const STAR_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
attribute float aPhase;
attribute float aHdr;
uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;

void main() {
  vColor = color;
  vHdr = aHdr;
  float wave = sin(uTime * (0.45 + fract(aPhase) * 0.85) + aPhase * 6.2831);
  vTwinkle = 0.86 + 0.14 * wave;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mvPos.z);
  // Subtle intensification when approaching a nearby star in 3D parallax space
  float proxBoost = clamp(1.0 + 4.5e9 / dist, 1.0, 2.2);
  gl_PointSize = clamp(aSize * uPixelRatio * proxBoost, 1.1, 18.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const STAR_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;

  float core = exp(-r * r * 6.5);
  float halo = exp(-r * r * 2.1) * 0.42;
  float alpha = (core + halo) * uOpacity * vTwinkle;

  // Bright stars carry HDR radiance (>1.0) to trigger soft selective Bloom
  vec3 col = vColor * (core * vHdr + halo * 0.65);
  gl_FragColor = vec4(col, alpha);
  #include <logdepthbuf_fragment>
}
`;

const MILKYWAY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aRadius;
attribute float aAngle;
attribute float aHeight;
attribute float aSize;
attribute float aHdr;
uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vHdr;

void main() {
  vColor = color;
  vHdr = aHdr;

  // Differential rotation: inner spiral arms orbit markedly faster than outer rim
  float rNorm = clamp(aRadius, 0.01, 1.0);
  float omega = 0.018 / (rNorm + 0.16);
  float angle = aAngle + uTime * omega;
  float radiusKm = aRadius * 8.95e10;

  vec3 pos = vec3(cos(angle) * radiusKm, aHeight, sin(angle) * radiusKm);
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(1e6, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (1.2e11 / (dist + 6.0e10)), 1.0, 9.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const MILKYWAY_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
varying vec3 vColor;
varying float vHdr;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float glow = exp(-r * r * 3.8);
  vec3 col = vColor * vHdr * (0.55 + 0.45 * glow);
  gl_FragColor = vec4(col, glow * uOpacity);
  #include <logdepthbuf_fragment>
}
`;

const ACCRETION_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vLocal;

void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const ACCRETION_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform float uInner;
uniform float uOuter;

varying vec2 vLocal;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  float r = length(vLocal);
  float rNorm = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
  float edgeMask = smoothstep(0.0, 0.08, rNorm) * smoothstep(1.0, 0.14, rNorm);
  if (edgeMask < 0.01) discard;

  float angle = atan(vLocal.y, vLocal.x);
  // Relativistic swirl faster near the event horizon
  float swirl = angle + uTime * (0.95 / (rNorm + 0.25)) + rNorm * 5.2;
  float streak = noise(vec2(cos(swirl) * 2.4 + 2.0, rNorm * 9.0 - uTime * 0.22));
  float fine = noise(vec2(swirl * 3.0, rNorm * 22.0));
  float density = (0.48 + 0.52 * streak) * (0.72 + 0.28 * fine);

  // Subtle Doppler beaming (one side brighter & hotter)
  float doppler = 0.78 + 0.42 * cos(angle - 0.6);

  vec3 innerHot = vec3(1.55, 1.32, 0.92); // HDR core triggering soft Bloom
  vec3 midAmber = vec3(1.28, 0.68, 0.28);
  vec3 outerEmber = vec3(0.42, 0.16, 0.09);

  vec3 col = rNorm < 0.35
    ? mix(innerHot, midAmber, rNorm / 0.35)
    : mix(midAmber, outerEmber, (rNorm - 0.35) / 0.65);

  col *= density * doppler;
  gl_FragColor = vec4(col, edgeMask * density * 0.92);
  #include <logdepthbuf_fragment>
}
`;

const NEBULA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const NEBULA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uCoreColor;
uniform vec3 uOuterColor;
uniform vec3 uAccentColor;
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.06 + vec2(uSeed * 3.1, -uSeed * 1.7);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 c = vUv - vec2(0.5);
  float dist = length(c) * 2.0;
  float radial = smoothstep(1.0, 0.06, dist);
  if (radial < 0.01) discard;

  vec2 drift = vec2(uTime * 0.008, -uTime * 0.006);
  float n1 = fbm(vUv * 3.4 + drift + uSeed);
  float n2 = fbm(vUv * 5.8 - drift * 1.3 + n1 * 0.85);
  float cloud = smoothstep(0.24, 0.86, n1 * 0.55 + n2 * 0.45) * radial;

  // Soft luminous filaments + subtle HDR core triggering ethereal bloom
  vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.15, 0.72, n2));
  col = mix(col, uAccentColor, smoothstep(0.62, 0.96, n1 * radial) * 0.65);

  float coreHot = exp(-dist * dist * 4.5) * 0.58;
  vec3 hdrGlow = col * (0.48 + coreHot * 1.15);
  float alpha = cloud * (0.28 + coreHot * 0.45) * uOpacity;

  gl_FragColor = vec4(hdrGlow, alpha);
  #include <logdepthbuf_fragment>
}
`;

export class GalaxyLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly starGroup = new THREE.Group();
  private readonly galaxyGroup = new THREE.Group();
  private readonly sgrGroup = new THREE.Group();
  private readonly nebulaGroup = new THREE.Group();
  private readonly nebulaEntries: Array<{
    id: string;
    group: THREE.Group;
    pickMesh: THREE.Mesh;
    materials: THREE.ShaderMaterial[];
    worldPos: { x: number; y: number; z: number };
    radiusKm: number;
  }> = [];

  private starMaterial: THREE.ShaderMaterial | null = null;
  private milkyWayMaterial: THREE.ShaderMaterial | null = null;
  private accretionMaterial: THREE.ShaderMaterial | null = null;
  private sgrPickMesh!: THREE.Mesh;
  private layerPrefs: LayerPreferences;
  private pickables: PickableEntry[] = [];
  private disposed = false;

  constructor(registry: CelestialRegistry, quality: QualityProfile, initialLayers: LayerPreferences) {
    this.registry = registry;
    this.layerPrefs = { ...initialLayers };

    this.group.add(this.starGroup, this.galaxyGroup, this.sgrGroup, this.nebulaGroup);

    this.buildMilkyWay(quality);
    this.buildSagittariusA();
    this.buildVolumetricNebulae();
    this.rebuildPickables();
    void this.loadCatalogStars();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.starGroup.visible = layers.stars;
    this.galaxyGroup.visible = layers.milkyWay;
    this.nebulaGroup.visible = layers.milkyWay || layers.stars;
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const { galaxy, solar } = ctx.scaleWeights;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);

    // Stars live in true 3D space centered around Solar System origin (0,0,0)
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    this.starGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    if (this.starMaterial) {
      this.starMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.starMaterial.uniforms.uPixelRatio.value = dpr;
      this.starMaterial.uniforms.uOpacity.value = this.layerPrefs.stars
        ? 0.78 + galaxy * 0.22
        : 0;
    }

    // Milky Way spiral anchored at Sagittarius A* with GPU differential rotation
    const sgrRel = worldToCameraRelative(GALACTIC_CENTER_WORLD_POS, camPos);
    this.galaxyGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    if (this.milkyWayMaterial) {
      this.milkyWayMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.milkyWayMaterial.uniforms.uPixelRatio.value = dpr;
      this.milkyWayMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? 0.22 + galaxy * 0.72 + solar * 0.14
        : 0;
    }

    // Sagittarius A* black hole + tilted glowing accretion disk
    this.sgrGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    if (this.accretionMaterial) {
      this.accretionMaterial.uniforms.uTime.value = ctx.elapsedSec;
    }

    // 5 Fly-through volumetric nebulae anchored in 3D galactic coordinates
    for (const neb of this.nebulaEntries) {
      const nRel = worldToCameraRelative(neb.worldPos, camPos);
      neb.group.position.set(nRel.x, nRel.y, nRel.z);
      const dist = Math.hypot(nRel.x, nRel.y, nRel.z);
      // Stay softly ethereal from afar, bloom gently when flying inside
      const nearFade = Math.min(1.0, Math.max(0.32, dist / (neb.radiusKm * 0.45)));
      const nebOpacity = (0.34 + galaxy * 0.56 + solar * 0.18) * nearFade;
      for (const mat of neb.materials) {
        mat.uniforms.uTime.value = ctx.elapsedSec;
        mat.uniforms.uOpacity.value = nebOpacity;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }

  private async loadCatalogStars(): Promise<void> {
    try {
      const res = await fetch('./data/stars.json');
      if (!res.ok || this.disposed) return;
      const stars = (await res.json()) as StarRecord[];
      if (!Array.isArray(stars) || this.disposed) return;

      const count = stars.length;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const hdrs = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const [raHours, decDeg, mag, bv] = stars[i];
        const ra = raHours * 15 * DEG2RAD;
        const dec = decDeg * DEG2RAD;
        const cosDec = Math.cos(dec);

        // Genuine 3D parallax shells: brighter stars sit closer so constellations dissolve as you leave Sol
        const magNorm = Math.max(0, Math.min(1, (mag + 1.5) / 8.0));
        const jitter = hashFloat(i * 17 + 3);
        const depthLy = 40 + Math.pow(magNorm, 1.55) * 42_000 + jitter * (3_000 + magNorm * 18_000);
        const distKm = Math.max(6.5e9, galacticLyToWorldKm(depthLy) * 1.45);

        positions[i * 3] = distKm * cosDec * Math.cos(ra);
        positions[i * 3 + 1] = distKm * Math.sin(dec);
        positions[i * 3 + 2] = -distKm * cosDec * Math.sin(ra);

        const brightness = Math.max(0.24, Math.min(1.0, (6.5 - mag) / 6.6));
        const [r, g, b] = bvToRgb(bv);
        colors[i * 3] = r * (0.45 + 0.55 * brightness);
        colors[i * 3 + 1] = g * (0.45 + 0.55 * brightness);
        colors[i * 3 + 2] = b * (0.45 + 0.55 * brightness);

        sizes[i] = 1.6 + Math.pow(brightness, 2.0) * 4.4;
        phases[i] = hashFloat(i * 31 + 11);
        // Only genuinely bright stars cross HDR threshold (>1.0) for selective poignant Bloom
        hdrs[i] = mag < 1.6 ? 1.38 + (1.6 - mag) * 0.22 : mag < 3.2 ? 0.96 : 0.72;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.9 },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      this.starMaterial = mat;
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.starGroup.add(pts);
      this.disposables.push(geo, mat);
    } catch {
      // Graceful offline fallback: Milky Way spiral & nebulae remain rendered
    }
  }

  private buildMilkyWay(quality: QualityProfile): void {
    const count = quality === 'balanced' ? 10_000 : quality === 'ultra' ? 20_000 : 15_000;
    const arms = 4;
    const maxRadius = galacticLyToWorldKm(GALAXY_RADIUS_LY);

    const dummyPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const radii = new Float32Array(count);
    const angles = new Float32Array(count);
    const heights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const hdrs = new Float32Array(count);

    let seed = 42_1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const coreColor = new THREE.Color('#e8cfa8');
    const armColor = new THREE.Color('#5a7ca8');
    const nebulaTint = new THREE.Color('#80597c');
    const dustColor = new THREE.Color('#23324a');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const rNorm = Math.pow(rand(), 1.55);
      const armIndex = i % arms;
      const armAngle = (armIndex / arms) * Math.PI * 2;
      const spiralTwist = rNorm * 4.65;
      const spread = (rand() - 0.5) * (0.36 + rNorm * 0.92);
      const angle = armAngle + spiralTwist + spread;
      const height = (rand() - 0.5) * maxRadius * (0.036 + 0.085 * Math.exp(-rNorm * 4.5));

      radii[i] = rNorm;
      angles[i] = angle;
      heights[i] = height;

      if (rNorm < 0.18) {
        tmp.copy(coreColor).lerp(armColor, rNorm / 0.18);
      } else if (rand() < 0.12) {
        tmp.copy(nebulaTint).lerp(armColor, rand() * 0.5);
      } else {
        tmp.copy(armColor).lerp(dustColor, Math.min(1, (rNorm - 0.18) * 1.15));
      }

      const jitter = 0.55 + rand() * 0.45;
      colors[i * 3] = tmp.r * jitter;
      colors[i * 3 + 1] = tmp.g * jitter;
      colors[i * 3 + 2] = tmp.b * jitter;

      sizes[i] = 1.6 + rand() * (rNorm < 0.2 ? 3.8 : 2.6);
      hdrs[i] = rNorm < 0.12 ? 1.28 + rand() * 0.42 : 0.72 + rand() * 0.42;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    geo.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.45 },
      },
      vertexShader: MILKYWAY_VERT,
      fragmentShader: MILKYWAY_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.milkyWayMaterial = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.galaxyGroup.rotation.set(0.45, 0.2, -0.3);
    this.galaxyGroup.add(pts);
    this.disposables.push(geo, mat);
  }

  private buildSagittariusA(): void {
    const horizonRadius = 1.8e8;
    const innerRing = horizonRadius * 1.45;
    const outerRing = horizonRadius * 7.8;

    // Pure pitch-black event horizon sphere with logarithmic depth support
    const horizonGeo = new THREE.SphereGeometry(horizonRadius, 36, 28);
    const horizonMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        void main() {
          gl_FragColor = vec4(0.004, 0.005, 0.008, 1.0);
          #include <logdepthbuf_fragment>
        }
      `,
    });
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    this.sgrPickMesh = horizonMesh;

    // Tilted HDR glowing accretion disk
    const diskGeo = new THREE.RingGeometry(innerRing, outerRing, 96, 2);
    const diskMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInner: { value: innerRing },
        uOuter: { value: outerRing },
      },
      vertexShader: ACCRETION_VERT,
      fragmentShader: ACCRETION_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.accretionMaterial = diskMat;
    const diskMesh = new THREE.Mesh(diskGeo, diskMat);
    diskMesh.rotation.x = Math.PI * 0.42;
    diskMesh.rotation.y = 0.25;

    // Gravitational photon halo ring perpendicular to camera sightline look
    const haloGeo = new THREE.RingGeometry(horizonRadius * 1.12, horizonRadius * 2.15, 72);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.12, 0.72),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.rotation.set(0.28, -0.45, 0.1);

    this.sgrGroup.add(horizonMesh, diskMesh, haloMesh);
    this.disposables.push(horizonGeo, horizonMat, diskGeo, diskMat, haloGeo, haloMat);
  }

  private buildVolumetricNebulae(): void {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const pickGeo = new THREE.SphereGeometry(0.45, 10, 8);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(planeGeo, pickGeo, pickMat);

    // 5 cross-oriented planes per nebula create genuine volumetric parallax when flying inside
    const orientations: ReadonlyArray<[number, number, number]> = [
      [0, 0, 0],
      [Math.PI * 0.5, 0, 0.4],
      [0.35, Math.PI * 0.45, 0.2],
      [-0.45, Math.PI * 0.22, 0.85],
      [0.18, -Math.PI * 0.38, -0.3],
    ];

    for (let nIdx = 0; nIdx < NEBULA_DEFS.length; nIdx++) {
      const def = NEBULA_DEFS[nIdx];
      const pal = NOCTURNAL_NEBULA_PALETTES[def.id] ?? {
        coreColor: def.coreColor,
        outerColor: def.outerColor,
        accentColor: def.accentColor,
      };
      const nebGrp = new THREE.Group();
      const materials: THREE.ShaderMaterial[] = [];

      for (let p = 0; p < orientations.length; p++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uCoreColor: { value: new THREE.Color(pal.coreColor) },
            uOuterColor: { value: new THREE.Color(pal.outerColor) },
            uAccentColor: { value: new THREE.Color(pal.accentColor) },
            uTime: { value: 0 },
            uSeed: { value: (nIdx + 1) * 3.7 + p * 1.9 },
            uOpacity: { value: 0.55 },
          },
          vertexShader: NEBULA_VERT,
          fragmentShader: NEBULA_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const sheet = new THREE.Mesh(planeGeo, mat);
        const [rx, ry, rz] = orientations[p];
        sheet.rotation.set(rx, ry, rz);
        const sizeScale = def.radiusKm * (1.85 + p * 0.22);
        sheet.scale.set(sizeScale, sizeScale, 1);
        nebGrp.add(sheet);
        materials.push(mat);
        this.disposables.push(mat);
      }

      // Embedded young HDR O/B stars inside each nebula core
      const starCount = 34;
      const sPos = new Float32Array(starCount * 3);
      const sCol = new Float32Array(starCount * 3);
      const sSize = new Float32Array(starCount);
      const sPhase = new Float32Array(starCount);
      const sHdr = new Float32Array(starCount);
      const accent = new THREE.Color(pal.accentColor);
      for (let i = 0; i < starCount; i++) {
        const a = hashFloat(nIdx * 100 + i * 7) * Math.PI * 2;
        const b = (hashFloat(nIdx * 100 + i * 13) - 0.5) * Math.PI;
        const rr = Math.pow(hashFloat(nIdx * 100 + i * 19), 1.4) * def.radiusKm * 0.72;
        sPos[i * 3] = Math.cos(a) * Math.cos(b) * rr;
        sPos[i * 3 + 1] = Math.sin(b) * rr;
        sPos[i * 3 + 2] = Math.sin(a) * Math.cos(b) * rr;
        sCol[i * 3] = accent.r;
        sCol[i * 3 + 1] = accent.g;
        sCol[i * 3 + 2] = accent.b;
        sSize[i] = 2.4 + hashFloat(nIdx * 100 + i * 29) * 3.8;
        sPhase[i] = hashFloat(nIdx * 100 + i * 41);
        sHdr[i] = 1.25 + hashFloat(nIdx * 100 + i * 53) * 0.55;
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
      sGeo.setAttribute('aHdr', new THREE.BufferAttribute(sHdr, 1));
      const sMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.75 },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const cluster = new THREE.Points(sGeo, sMat);
      nebGrp.add(cluster);
      this.disposables.push(sGeo, sMat);

      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.scale.setScalar(def.radiusKm);
      nebGrp.add(pickMesh);

      this.nebulaGroup.add(nebGrp);
      this.nebulaEntries.push({
        id: def.id,
        group: nebGrp,
        pickMesh,
        materials: [...materials],
        worldPos: { ...def.worldPos },
        radiusKm: def.radiusKm,
      });
    }
  }

  private rebuildPickables(): void {
    const next: PickableEntry[] = [];
    const sgrDef = this.registry.getBody('sgr-a');
    if (sgrDef) {
      next.push({
        id: 'sgr-a',
        name: sgrDef.def.name,
        object: this.sgrPickMesh,
        getWorldPos: () => this.registry.getBody('sgr-a')?.worldPos ?? GALACTIC_CENTER_WORLD_POS,
        radiusKm: sgrDef.def.radiusKm,
        screenFallbackPx: 30,
      });
    }
    for (const neb of this.nebulaEntries) {
      const st = this.registry.getBody(neb.id);
      if (!st) continue;
      next.push({
        id: neb.id,
        name: st.def.name,
        object: neb.pickMesh,
        getWorldPos: () => neb.worldPos,
        radiusKm: neb.radiusKm,
        screenFallbackPx: 26,
      });
    }
    this.pickables = next;
  }
}
