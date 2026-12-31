/**
 * Sculpted 3D Galactic Architecture Layer (feeds the unified full-screen `AsciiPostEffect`):
 *  - Modeled 3D Milky Way (~54k particles): golden central bar + elliptical 3D bulge,
 *    4 major logarithmic spiral arms (Perseus, Orion-Cygnus, Sagittarius-Carina,
 *    Scutum-Centaurus) with authentic vertical z-thickness, dark absorbing dust lanes,
 *    glowing H-II star-forming knots, halo clusters, and subtle volumetric dust disc glow.
 *  - Detailed 3D parallax starfield (`stars.json` + procedural deep-field stars) with
 *    spectral O/B/A/F/G/K/M colors, razor-sharp cores, delicate 4-point diffraction flares
 *    on bright stars, and gentle scintillation.
 *  - Interstellar / Gargantua-class `Sagittarius A*` via `createBlackHoleObject`.
 *  - All 12 deep-sky landmarks:
 *      - 8 multi-shell 3D volumetric nebulae (toroidal Ring/Helix, hollow Rosette, pillars)
 *      - 3 dense 3D spherical star clusters (Pleiades M45, Omega Centauri, Hercules M13)
 *      - Tilted miniature 3D spiral Andromeda Galaxy (M31) near the outer rim.
 *  - Strict `depthTest: true` and all 4 `logdepthbuf` chunks in every custom shader.
 */

import * as THREE from 'three';
import {
  GALACTIC_CENTER_WORLD_POS,
  NEBULA_DEFS,
  type CelestialRegistry,
} from '../../core/celestialRegistry';
import { sampleDiskPoissonPoints } from '../../core/poissonDisk';
import type { AppPreferences, LayerPreferences, QualityProfile, VisualPreset } from '../../core/preferences';
import {
  GALAXY_BASE_KM,
  GALAXY_RADIUS_LY,
  galacticLyToWorldKm,
  worldToCameraRelative,
} from '../../core/universeScale';
import {
  computeAngularSizeRad,
  isSphereInViewCone,
  recordCullDecision,
} from '../../core/viewCone';
import { NOCTURNAL_NEBULA_PALETTES } from '../ascii/celestialPalette';
import { createBlackHoleObject, type BlackHoleHandle } from './blackHoleMesh';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

type StarRecord = [number, number, number, number, string?];

const DEG2RAD = Math.PI / 180;
/** Sweeping 3D Milky Way radius anchored at Sgr A* (~1.72e12 km — keeps Solar System legible). */
const MILKY_WAY_SPIRAL_RADIUS_KM = Math.min(
  1.72e12,
  (galacticLyToWorldKm(GALAXY_RADIUS_LY) - GALAXY_BASE_KM) * 0.96,
);

function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.35, Math.min(2.0, bv));
  if (t < -0.1) return [0.62, 0.78, 1.0]; // O/B blue-white
  if (t < 0.25) return [0.86, 0.93, 1.0]; // A white-blue
  if (t < 0.6) return [1.0, 0.96, 0.88]; // F/G solar ivory
  if (t < 1.15) return [1.0, 0.80, 0.56]; // K warm gold
  return [1.0, 0.58, 0.36]; // M crimson-amber
}

function hashFloat(i: number): number {
  let x = (i ^ 61) ^ (i >>> 16);
  x = x + (x << 3);
  x = x ^ (x >>> 4);
  x = Math.imul(x, 0x27d4eb2d);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

function gaussPair(rand: () => number): number {
  const u = Math.max(1e-6, rand());
  const v = rand();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(Math.PI * 2.0 * v);
}

const STAR_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
attribute float aPhase;
attribute float aHdr;
attribute float aFlare;
uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;
varying float vFlare;

void main() {
  vColor = color;
  vHdr = aHdr;
  vFlare = aFlare;
  float wave = sin(uTime * (0.45 + fract(aPhase) * 0.95) + aPhase * 6.2831);
  vTwinkle = 0.84 + 0.16 * wave;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mvPos.z);
  float proxBoost = clamp(1.0 + 4.2e11 / dist, 1.0, 2.2);
  gl_PointSize = clamp(aSize * uPixelRatio * proxBoost, 1.5, 28.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const STAR_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
uniform float uFlareEnabled;
uniform float uBrightness;
varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;
varying float vFlare;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;

  // Razor-sharp pinpoint core + soft optical Airy halo
  float core = exp(-r * r * 24.0);
  float halo = exp(-r * r * 4.5) * 0.34;

  // Delicate 4-point diffraction cross-flares on bright stars (toggleable live)
  float flare = 0.0;
  if (uFlareEnabled > 0.5 && vFlare > 0.15) {
    float spikeH = exp(-abs(p.y) * 42.0) * exp(-abs(p.x) * 4.2);
    float spikeV = exp(-abs(p.x) * 42.0) * exp(-abs(p.y) * 4.2);
    flare = (spikeH + spikeV) * vFlare * 0.72;
  }

  float intensity = clamp(core + halo + flare, 0.0, 1.4);
  float alpha = intensity * uOpacity * vTwinkle;
  if (alpha < 0.015) discard;

  vec3 colOut = vColor * vHdr * uBrightness * (0.45 + 0.95 * core + 0.55 * flare);
  gl_FragColor = vec4(colOut, alpha);
  #include <logdepthbuf_fragment>
}
`;

const MILKYWAY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
attribute float aHdr;
uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vHdr;

void main() {
  vColor = color;
  vHdr = aHdr;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1e9, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (2.2e12 / (dist + 1.0e12)), 1.5, 16.0);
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

  float core = exp(-r * r * 7.5);
  float glow = exp(-r * r * 2.1) * 0.42;
  float alpha = (core + glow) * uOpacity;
  if (alpha < 0.012) discard;

  vec3 col = vColor * vHdr * (0.55 + 0.65 * core);
  gl_FragColor = vec4(col, alpha);
  #include <logdepthbuf_fragment>
}
`;

const DUST_LANE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
varying vec3 vColor;
varying float vHdr;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;

  float mask = smoothstep(1.0, 0.15, r);
  float alpha = mask * uOpacity * 0.36;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <logdepthbuf_fragment>
}
`;

const SKYBAND_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const SKYBAND_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
uniform float uTime;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.2);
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
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  if (uOpacity < 0.005) discard;
  vec3 d = normalize(vDir);
  float band = exp(-pow(d.y * 3.8, 2.0));
  float lon = atan(d.z, d.x);

  // Subtle living background starlight dust even far from galactic equator so ASCII canvas breathes
  float ambientDust = fbm(vec2(lon * 4.5 + 1.3, d.y * 6.5 - 2.1));
  float bgWisp = smoothstep(0.46, 0.92, ambientDust) * 0.042;

  float n1 = fbm(vec2(lon * 2.8 + uTime * 0.0018, d.y * 8.5));
  float n2 = fbm(vec2(lon * 6.2 - n1 * 0.9, d.y * 15.0));
  // Dark Great Rift dust lane bisecting the Milky Way band
  float rift = 1.0 - exp(-pow((d.y - (n1 - 0.5) * 0.09) * 14.0, 2.0)) * 0.72;
  float mw = band * smoothstep(0.22, 0.84, n1 * 0.58 + n2 * 0.42) * rift;

  vec3 mwCol = mix(vec3(0.11, 0.19, 0.36), vec3(0.56, 0.42, 0.28), smoothstep(0.32, 0.80, n2));
  vec3 h2Tint = vec3(0.48, 0.18, 0.32) * smoothstep(0.68, 0.92, n1 * n2) * band * 0.6;
  vec3 col = mwCol * mw + h2Tint + vec3(0.06, 0.09, 0.16) * bgWisp;
  float alpha = clamp((mw * 0.52 + bgWisp * 1.4) * uOpacity, 0.0, 1.0);
  if (alpha < 0.006) discard;

  gl_FragColor = vec4(col, alpha);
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
uniform float uShapeMode; // 0 = volumetric cloud, 1 = toroidal ring (Helix/Ring), 2 = rosette hollow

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
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    value += amp * noise(p);
    p = rot * p * 2.08 + vec2(uSeed * 2.7, -uSeed * 1.9);
    amp *= 0.48;
  }
  return value;
}

void main() {
  vec2 c = vUv - vec2(0.5);
  float dist = length(c) * 2.0;
  if (dist > 1.0) discard;

  vec2 drift = vec2(uTime * 0.008, -uTime * 0.005);
  float n1 = fbm(vUv * 3.6 + drift + uSeed);
  float n2 = fbm(vUv * 6.8 - drift * 1.4 + n1 * 0.92);
  float radial = smoothstep(1.0, 0.06, dist);

  float shape = radial;
  float coreHot = exp(-dist * dist * 5.2) * 0.85;
  if (uShapeMode > 0.5 && uShapeMode < 1.5) {
    // Toroidal planetary nebula (Helix / Ring M57)
    float ringBand = exp(-pow((dist - 0.54) * 4.8, 2.0));
    shape = ringBand * (0.65 + 0.35 * radial);
    coreHot = exp(-dist * dist * 22.0) * 1.1;
  } else if (uShapeMode >= 1.5) {
    // Hollowed central cavity (Rosette)
    float cavity = smoothstep(0.14, 0.46, dist);
    shape = radial * cavity * 1.25;
    coreHot = exp(-dist * dist * 14.0) * 0.55;
  }

  float cloud = smoothstep(0.18, 0.84, n1 * 0.54 + n2 * 0.46) * shape;
  if (cloud < 0.012 && coreHot < 0.05) discard;

  vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.12, 0.72, n2));
  col = mix(col, uAccentColor, smoothstep(0.58, 0.94, n1 * shape) * 0.75);
  // Subtle HDR core illumination triggers silky Bloom around embedded young stars
  vec3 outCol = col * (0.38 + cloud * 1.15) + uAccentColor * coreHot * 0.85;
  float alpha = clamp((cloud * 0.42 + coreHot * 0.30) * uOpacity, 0.0, 0.95);
  gl_FragColor = vec4(outCol, alpha);
  #include <logdepthbuf_fragment>
}
`;

const MILKY_WAY_SECTORS = 8;
const BLACK_HOLE_RAYMARCH_MIN_RAD = 0.006; // ~0.35° angular diameter LOD threshold

interface GalaxySectorEntry {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  totalCount: number;
  centroidLocal: THREE.Vector3;
  boundingRadiusKm: number;
}

function createCoreBeaconTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,244,210,1.0)');
  g.addColorStop(0.24, 'rgba(255,190,110,0.72)');
  g.addColorStop(0.62, 'rgba(180,105,40,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GalaxyLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly starGroup = new THREE.Group();
  private readonly galaxyGroup = new THREE.Group();
  private readonly skyBandGroup = new THREE.Group();
  private readonly deepFieldGroup = new THREE.Group();
  private readonly sgrGroup = new THREE.Group();
  private readonly nebulaGroup = new THREE.Group();
  private readonly blackHole: BlackHoleHandle;
  private readonly sgrBeacon: THREE.Sprite;

  private readonly nebulaEntries: Array<{
    id: string;
    group: THREE.Group;
    pickMesh: THREE.Mesh;
    materials: THREE.ShaderMaterial[];
    starMat: THREE.ShaderMaterial;
    worldPos: { x: number; y: number; z: number };
    radiusKm: number;
    deepSkyKind: 'nebula' | 'cluster' | 'galaxy';
  }> = [];

  private starMaterial: THREE.ShaderMaterial | null = null;
  private procStarMaterial: THREE.ShaderMaterial | null = null;
  private readonly milkyWaySectors: GalaxySectorEntry[] = [];
  private readonly dustLaneSectors: GalaxySectorEntry[] = [];
  private milkyWayMaterial: THREE.ShaderMaterial | null = null;
  private dustLaneMaterial: THREE.ShaderMaterial | null = null;
  private skyBandMaterial: THREE.ShaderMaterial | null = null;
  private deepFieldMaterial: THREE.ShaderMaterial | null = null;
  private deepFieldGeo: THREE.BufferGeometry | null = null;
  private deepFieldTotalCount = 0;
  private layerPrefs: LayerPreferences;
  private nebulaeEnabled = true;
  private starFlaresEnabled = true;
  private starBrightness = 1.0;
  private milkyWayDensity = 0.75;
  private pickables: PickableEntry[] = [];
  private disposed = false;
  private readonly tmpSectorWorld = new THREE.Vector3();

  constructor(
    registry: CelestialRegistry,
    quality: QualityProfile,
    initialLayers: LayerPreferences,
    _initialAsciiIntensity = 0.72,
  ) {
    this.registry = registry;
    this.layerPrefs = { ...initialLayers };

    this.group.add(
      this.skyBandGroup,
      this.deepFieldGroup,
      this.starGroup,
      this.galaxyGroup,
      this.sgrGroup,
      this.nebulaGroup,
    );

    const sgrDef = this.registry.getBody('sgr-a');
    this.blackHole = createBlackHoleObject({
      kind: 'supermassive',
      eventHorizonRadiusKm: sgrDef?.def.radiusKm ?? 2.2e9,
      tiltEuler: [0.18, 0.34, -0.10],
    });
    const beaconTex = createCoreBeaconTexture();
    const beaconMat = new THREE.SpriteMaterial({
      map: beaconTex,
      color: new THREE.Color(1.4, 1.05, 0.62),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.sgrBeacon = new THREE.Sprite(beaconMat);
    this.sgrBeacon.visible = false;
    this.sgrGroup.add(this.blackHole.group, this.sgrBeacon);
    this.disposables.push(beaconTex, beaconMat);

    this.buildDistantSkyBand();
    this.buildDeepFieldGalaxies(quality);
    this.buildProceduralDeepStars(quality);
    this.buildMilkyWay(quality);
    this.buildDeepSkyLandmarks(quality);
    this.rebuildPickables();
    void this.loadCatalogStars();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.starGroup.visible = layers.stars;
    this.deepFieldGroup.visible = layers.stars || layers.milkyWay;
    this.galaxyGroup.visible = layers.milkyWay;
    this.skyBandGroup.visible = layers.milkyWay;
    this.nebulaGroup.visible = (layers.milkyWay || layers.stars) && this.nebulaeEnabled;
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.nebulaeEnabled = prefs.nebulaeEnabled;
    this.starFlaresEnabled = prefs.starFlaresEnabled;
    this.starBrightness = prefs.starBrightness;
    this.milkyWayDensity = Math.max(0.15, Math.min(1.0, prefs.milkyWayDensity));

    this.blackHole.setMaxSteps(prefs.blackHoleSteps);
    this.setLayers(prefs.layers);

    if (this.milkyWaySectors.length > 0) {
      for (const s of this.milkyWaySectors) {
        s.geo.setDrawRange(0, Math.max(12, Math.floor(s.totalCount * this.milkyWayDensity)));
      }
    }
    if (this.dustLaneSectors.length > 0) {
      for (const s of this.dustLaneSectors) {
        s.geo.setDrawRange(0, Math.max(4, Math.floor(s.totalCount * this.milkyWayDensity)));
      }
    }
    if (this.deepFieldGeo && this.deepFieldTotalCount > 0) {
      this.deepFieldGeo.setDrawRange(0, Math.max(40, Math.floor(this.deepFieldTotalCount * this.milkyWayDensity)));
    }

    const flareVal = this.starFlaresEnabled ? 1.0 : 0.0;
    const applyStarUniforms = (mat: THREE.ShaderMaterial | null): void => {
      if (!mat) return;
      if (mat.uniforms.uFlareEnabled) mat.uniforms.uFlareEnabled.value = flareVal;
      if (mat.uniforms.uBrightness) mat.uniforms.uBrightness.value = this.starBrightness;
    };
    applyStarUniforms(this.starMaterial);
    applyStarUniforms(this.procStarMaterial);
    for (const neb of this.nebulaEntries) {
      applyStarUniforms(neb.starMat);
    }
  }

  public setVisualPreferences(_preset: VisualPreset, _asciiIntensity: number): void {
    // Unified full-screen AsciiPostEffect owns ASCII intensity & preset grading.
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const { galaxy } = ctx.scaleWeights;
    const dpr = ctx.dpr ?? Math.min(window.devicePixelRatio || 1, 2.0);

    // Living galactic dust & Great Rift sky-band (subtle background texture for ASCII lens)
    this.skyBandGroup.position.set(0, 0, 0);
    if (this.skyBandMaterial) {
      this.skyBandMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.skyBandMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? Math.max(0.14, (1 - galaxy * 0.72) * 0.56)
        : 0;
    }

    // Infinite 360° Hubble Deep-Field background galaxies (zero dead-void edge at rim!)
    const sgrOffset = worldToCameraRelative(GALACTIC_CENTER_WORLD_POS, camPos);
    this.deepFieldGroup.position.set(sgrOffset.x * 0.08, sgrOffset.y * 0.08, sgrOffset.z * 0.08);
    if (this.deepFieldMaterial) {
      this.deepFieldMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.deepFieldMaterial.uniforms.uPixelRatio.value = dpr;
      this.deepFieldMaterial.uniforms.uOpacity.value = this.layerPrefs.stars || this.layerPrefs.milkyWay
        ? 0.42 + galaxy * 0.52
        : 0;
    }

    // 3D Parallax Catalog & Procedural Stars
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    this.starGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    if (this.starMaterial) {
      this.starMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.starMaterial.uniforms.uPixelRatio.value = dpr;
      this.starMaterial.uniforms.uOpacity.value = this.layerPrefs.stars
        ? 0.88 + galaxy * 0.12
        : 0;
    }
    if (this.procStarMaterial) {
      this.procStarMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.procStarMaterial.uniforms.uPixelRatio.value = dpr;
      this.procStarMaterial.uniforms.uOpacity.value = this.layerPrefs.stars
        ? 0.52 + galaxy * 0.36
        : 0;
    }

    // Sculpted 8-Sector 3D Milky Way anchored at Sagittarius A* (sector-by-sector view-cone culling!)
    const sgrRel = worldToCameraRelative(GALACTIC_CENTER_WORLD_POS, camPos);
    this.galaxyGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    this.galaxyGroup.rotation.set(1.02, 0.28 + ctx.elapsedSec * 0.0042, -0.35);
    this.galaxyGroup.updateMatrixWorld(false);

    if (this.milkyWayMaterial) {
      this.milkyWayMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.milkyWayMaterial.uniforms.uPixelRatio.value = dpr;
      this.milkyWayMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? 0.22 + galaxy * 0.76
        : 0;
    }
    if (this.dustLaneMaterial) {
      this.dustLaneMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.dustLaneMaterial.uniforms.uPixelRatio.value = dpr;
      this.dustLaneMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? 0.16 + galaxy * 0.64
        : 0;
    }

    if (this.layerPrefs.milkyWay) {
      for (let i = 0; i < this.milkyWaySectors.length; i++) {
        const sec = this.milkyWaySectors[i];
        this.tmpSectorWorld.copy(sec.centroidLocal).applyQuaternion(this.galaxyGroup.quaternion);
        const vis = isSphereInViewCone(
          sgrRel.x + this.tmpSectorWorld.x,
          sgrRel.y + this.tmpSectorWorld.y,
          sgrRel.z + this.tmpSectorWorld.z,
          sec.boundingRadiusKm,
          ctx.viewCone,
        );
        sec.points.visible = recordCullDecision(ctx.cullStats, vis);
      }
      for (let i = 0; i < this.dustLaneSectors.length; i++) {
        const dSec = this.dustLaneSectors[i];
        this.tmpSectorWorld.copy(dSec.centroidLocal).applyQuaternion(this.galaxyGroup.quaternion);
        const vis = isSphereInViewCone(
          sgrRel.x + this.tmpSectorWorld.x,
          sgrRel.y + this.tmpSectorWorld.y,
          sgrRel.z + this.tmpSectorWorld.z,
          dSec.boundingRadiusKm,
          ctx.viewCone,
        );
        dSec.points.visible = vis;
      }
    }

    // Interstellar / Gargantua-class Sagittarius A* with angular-size + view-cone LOD
    const sgrDist = Math.hypot(sgrRel.x, sgrRel.y, sgrRel.z);
    const sgrInCone = isSphereInViewCone(
      sgrRel.x,
      sgrRel.y,
      sgrRel.z,
      this.blackHole.boundRadiusKm,
      ctx.viewCone,
    );
    const sgrAng = computeAngularSizeRad(sgrDist, this.blackHole.boundRadiusKm * 0.72);
    const runRaymarch = sgrInCone && sgrAng >= BLACK_HOLE_RAYMARCH_MIN_RAD;
    recordCullDecision(ctx.cullStats, sgrInCone);
    this.blackHole.setRaymarchVisible(runRaymarch);
    this.blackHole.update(ctx.elapsedSec, sgrRel);
    this.sgrBeacon.visible = sgrInCone && !runRaymarch;
    if (this.sgrBeacon.visible) {
      this.sgrBeacon.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
      this.sgrBeacon.scale.setScalar(Math.max(4e9, sgrDist * 0.032));
    }

    // 17 Deep-Sky Landmarks (8 Volumetric Nebulae, 3 Star Clusters, 6 Local Group Galaxies)
    const nebVisibleBase = (this.layerPrefs.milkyWay || this.layerPrefs.stars) && this.nebulaeEnabled;
    for (const neb of this.nebulaEntries) {
      const nRel = worldToCameraRelative(neb.worldPos, camPos);
      const inCone =
        nebVisibleBase &&
        isSphereInViewCone(nRel.x, nRel.y, nRel.z, neb.radiusKm * 1.45, ctx.viewCone);
      neb.group.visible = recordCullDecision(ctx.cullStats, inCone);
      if (!inCone) continue;

      neb.group.position.set(nRel.x, nRel.y, nRel.z);
      const dist = Math.hypot(nRel.x, nRel.y, nRel.z);
      const isGalaxy = neb.deepSkyKind === 'galaxy';
      const isCluster = neb.deepSkyKind === 'cluster';
      const nearFade = Math.min(1.0, Math.max(0.45, dist / (neb.radiusKm * 0.32)));
      const nebOpacity = (isGalaxy ? 0.36 + galaxy * 0.64 : 0.20 + galaxy * 0.78) * nearFade;

      neb.starMat.uniforms.uTime.value = ctx.elapsedSec;
      neb.starMat.uniforms.uPixelRatio.value = dpr;
      neb.starMat.uniforms.uOpacity.value = isCluster || isGalaxy ? 0.45 + galaxy * 0.55 : 0.38 + galaxy * 0.62;
      for (const mat of neb.materials) {
        if (mat.uniforms.uTime) mat.uniforms.uTime.value = ctx.elapsedSec;
        if (mat.uniforms.uOpacity) mat.uniforms.uOpacity.value = nebOpacity;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.blackHole.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }

  private buildDistantSkyBand(): void {
    const geo = new THREE.SphereGeometry(1.5e13, 56, 36);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.48 },
        uTime: { value: 0 },
      },
      vertexShader: SKYBAND_VERT,
      fragmentShader: SKYBAND_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.skyBandMaterial = mat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(0.55, 0.25, -0.45);
    mesh.frustumCulled = false;
    this.skyBandGroup.add(mesh);
    this.disposables.push(geo, mat);
  }

  /**
   * 360° Hubble Deep-Field horizon shell of hundreds of colorful distant spiral & elliptical
   * galaxy glows so even at the outer observable rim the universe feels boundless and alive.
   */
  private buildDeepFieldGalaxies(quality: QualityProfile): void {
    const count = quality === 'lite' ? 180 : quality === 'balanced' ? 280 : 480;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const hdrs = new Float32Array(count);
    const flares = new Float32Array(count);

    let seed = 77_2027;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const palette = [
      new THREE.Color('#ffdca8'), // golden elliptical
      new THREE.Color('#9ec4ff'), // young blue spiral
      new THREE.Color('#ffb5cc'), // starburst rose-gold
      new THREE.Color('#e8efff'), // ivory lenticular
      new THREE.Color('#9ce8f5'), // dwarf irregular cyan
    ];

    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 1.65e13 + rand() * 8.5e12;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;

      const c = palette[i % palette.length];
      const br = 0.42 + rand() * 0.58;
      colors[i * 3] = c.r * br;
      colors[i * 3 + 1] = c.g * br;
      colors[i * 3 + 2] = c.b * br;
      sizes[i] = 10.0 + Math.pow(rand(), 1.8) * 18.0;
      phases[i] = rand();
      hdrs[i] = 0.72 + rand() * 0.65;
      flares[i] = i % 10 === 0 ? 0.35 : 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));
    geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1));
    geo.setDrawRange(0, Math.max(40, Math.floor(count * this.milkyWayDensity)));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.58 },
        uFlareEnabled: { value: 1.0 },
        uBrightness: { value: 1.0 },
      },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.deepFieldGeo = geo;
    this.deepFieldTotalCount = count;
    this.deepFieldMaterial = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.deepFieldGroup.add(pts);
    this.disposables.push(geo, mat);
  }

  private buildProceduralDeepStars(quality: QualityProfile): void {
    const count = quality === 'balanced' ? 2_400 : 4_800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const hdrs = new Float32Array(count);
    const flares = new Float32Array(count);

    let seed = 881_229;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      // Concentrate gently toward a tilted galactic band with full 3D depth parallax
      const lon = rand() * Math.PI * 2;
      const inBand = rand() < 0.56;
      const lat = inBand ? gaussPair(rand) * 0.28 : Math.asin(rand() * 2 - 1);
      const distKm = Math.max(GALAXY_BASE_KM * 1.15, galacticLyToWorldKm(180 + Math.pow(rand(), 1.35) * 85_000));

      positions[i * 3] = Math.cos(lat) * Math.cos(lon) * distKm;
      positions[i * 3 + 1] = Math.sin(lat) * distKm;
      positions[i * 3 + 2] = Math.cos(lat) * Math.sin(lon) * distKm;

      const bv = -0.22 + Math.pow(rand(), 1.2) * 1.85;
      const [r, g, b] = bvToRgb(bv);
      const br = 0.28 + Math.pow(rand(), 2.2) * 0.72;
      colors[i * 3] = r * br;
      colors[i * 3 + 1] = g * br;
      colors[i * 3 + 2] = b * br;

      const isBright = rand() > 0.96;
      sizes[i] = isBright ? 10.5 + rand() * 9.0 : 2.6 + rand() * 4.4;
      phases[i] = rand();
      hdrs[i] = isBright ? 1.55 + rand() * 0.65 : 0.65 + rand() * 0.55;
      flares[i] = isBright ? 0.65 + rand() * 0.35 : 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));
    geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.72 },
        uFlareEnabled: { value: this.starFlaresEnabled ? 1.0 : 0.0 },
        uBrightness: { value: this.starBrightness },
      },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.procStarMaterial = mat;
    const pts = new THREE.Points(geo, mat);
    pts.rotation.set(0.55, 0.25, -0.45);
    pts.frustumCulled = false;
    this.starGroup.add(pts);
    this.disposables.push(geo, mat);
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
      const flares = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const [raHours, decDeg, mag, bv] = stars[i];
        const ra = raHours * 15 * DEG2RAD;
        const dec = decDeg * DEG2RAD;
        const cosDec = Math.cos(dec);

        const magNorm = Math.max(0, Math.min(1, (mag + 1.5) / 8.0));
        const jitter = hashFloat(i * 17 + 3);
        const depthLy = 45 + Math.pow(magNorm, 1.45) * 44_000 + jitter * (3_500 + magNorm * 22_000);
        const distKm = Math.max(GALAXY_BASE_KM * 1.15, galacticLyToWorldKm(depthLy) * 1.12);

        positions[i * 3] = distKm * cosDec * Math.cos(ra);
        positions[i * 3 + 1] = distKm * Math.sin(dec);
        positions[i * 3 + 2] = -distKm * cosDec * Math.sin(ra);

        const brightness = Math.max(0.28, Math.min(1.0, (6.5 - mag) / 6.5));
        const [r, g, b] = bvToRgb(bv);
        colors[i * 3] = r * (0.48 + 0.52 * brightness);
        colors[i * 3 + 1] = g * (0.48 + 0.52 * brightness);
        colors[i * 3 + 2] = b * (0.48 + 0.52 * brightness);

        const isHeroStar = mag < 2.2;
        sizes[i] = isHeroStar
          ? 12.0 + (2.2 - mag) * 4.5
          : 3.4 + Math.pow(brightness, 1.6) * 6.5;
        phases[i] = hashFloat(i * 31 + 11);
        hdrs[i] = mag < 1.8 ? 1.65 + (1.8 - mag) * 0.28 : mag < 3.4 ? 1.12 : 0.78;
        flares[i] = isHeroStar ? Math.min(1.0, 0.45 + (2.2 - mag) * 0.25) : 0;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));
      geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.92 },
          uFlareEnabled: { value: this.starFlaresEnabled ? 1.0 : 0.0 },
          uBrightness: { value: this.starBrightness },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });

      this.starMaterial = mat;
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.starGroup.add(pts);
      this.disposables.push(geo, mat);
    } catch {
      // Graceful offline fallback
    }
  }

  private buildMilkyWay(quality: QualityProfile): void {
    const totalStars = quality === 'balanced' ? 32_000 : 54_000;
    const bulgeCount = Math.floor(totalStars * 0.22); // central galactic bar + elliptical bulge
    const haloCount = Math.floor(totalStars * 0.08); // 3D globular halo stars
    const armCount = totalStars - bulgeCount - haloCount; // 4 major spiral arms + H-II knots
    const arms = 4;

    const dummyPos = new Float32Array(totalStars * 3);
    const colors = new Float32Array(totalStars * 3);
    const radii = new Float32Array(totalStars);
    const angles = new Float32Array(totalStars);
    const heights = new Float32Array(totalStars);
    const sizes = new Float32Array(totalStars);
    const hdrs = new Float32Array(totalStars);

    let seed = 42_1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const bulgeHot = new THREE.Color('#fff0cf');
    const bulgeGold = new THREE.Color('#e8b26a');
    const armBlue = new THREE.Color('#5a8fd6');
    const armCyan = new THREE.Color('#7ecae6');
    const h2Rose = new THREE.Color('#ff6e9c');
    const outerSlate = new THREE.Color('#283c63');
    const tmp = new THREE.Color();

    const sectorsPos: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const sectorsCol: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const sectorsSize: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const sectorsHdr: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);

    const pushStar = (
      rNorm: number,
      angle: number,
      height: number,
      r: number,
      g: number,
      b: number,
      size: number,
      hdr: number,
    ): void => {
      const wrapped = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const secIdx = Math.min(MILKY_WAY_SECTORS - 1, Math.floor((wrapped / (Math.PI * 2)) * MILKY_WAY_SECTORS));
      const radKm = rNorm * MILKY_WAY_SPIRAL_RADIUS_KM;
      sectorsPos[secIdx].push(Math.cos(angle) * radKm, height, Math.sin(angle) * radKm);
      sectorsCol[secIdx].push(r, g, b);
      sectorsSize[secIdx].push(size);
      sectorsHdr[secIdx].push(hdr);
    };

    let ptr = 0;

    // 1. Sculpted 3D Galactic Bar & Elliptical Bulge
    const barAngle = 0.48;
    for (let i = 0; i < bulgeCount; i++, ptr++) {
      const bx = gaussPair(rand) * 0.145;
      const bz = gaussPair(rand) * 0.068;
      const by = gaussPair(rand) * 0.052 * Math.exp(-Math.hypot(bx, bz) * 3.5);
      const rx = bx * Math.cos(barAngle) - bz * Math.sin(barAngle);
      const rz = bx * Math.sin(barAngle) + bz * Math.cos(barAngle);
      const rNorm = Math.hypot(rx, rz);

      tmp.copy(bulgeHot).lerp(bulgeGold, Math.min(1, rNorm * 4.5));
      const j = 0.62 + rand() * 0.38;
      pushStar(
        rNorm,
        Math.atan2(rz, rx),
        by * MILKY_WAY_SPIRAL_RADIUS_KM,
        tmp.r * j,
        tmp.g * j,
        tmp.b * j,
        3.2 + rand() * 6.0,
        rNorm < 0.08 ? 1.55 + rand() * 0.55 : 0.92 + rand() * 0.55,
      );
    }

    // 2. Four Articulated 3D Spiral Arms
    for (let i = 0; i < armCount; i++, ptr++) {
      const armIndex = i % arms;
      const rNorm = 0.06 + Math.pow(rand(), 1.32) * 0.94;
      const armBase = (armIndex / arms) * Math.PI * 2;
      const spiralTwist = Math.log(1 + rNorm * 5.2) * 2.95;
      const spreadSigma = 0.14 + rNorm * 0.24;
      const isKnot = rand() < 0.10;
      const spread = gaussPair(rand) * (isKnot ? spreadSigma * 0.42 : spreadSigma);
      const zScale = 0.018 + 0.042 * Math.exp(-rNorm * 3.8) + 0.016 * rNorm;

      if (isKnot) {
        tmp.copy(rand() < 0.65 ? h2Rose : armCyan);
      } else if (rNorm < 0.24) {
        tmp.copy(bulgeGold).lerp(armBlue, (rNorm - 0.06) / 0.18);
      } else if (rand() < 0.35) {
        tmp.copy(armCyan).lerp(armBlue, rand());
      } else {
        tmp.copy(armBlue).lerp(outerSlate, Math.min(1, (rNorm - 0.22) * 1.15));
      }

      const j = 0.48 + rand() * 0.52;
      pushStar(
        rNorm,
        armBase + spiralTwist + spread,
        gaussPair(rand) * MILKY_WAY_SPIRAL_RADIUS_KM * zScale,
        tmp.r * j,
        tmp.g * j,
        tmp.b * j,
        isKnot ? 5.2 + rand() * 6.5 : 2.2 + rand() * 4.4,
        isKnot ? 1.38 + rand() * 0.55 : rNorm < 0.22 ? 1.05 : 0.68 + rand() * 0.42,
      );
    }

    // 3. Spherical 3D Halo & Open Cluster Mist
    for (let i = 0; i < haloCount; i++, ptr++) {
      const rNorm = 0.12 + Math.pow(rand(), 1.1) * 0.92;
      const theta = rand() * Math.PI * 2;
      const phi = Math.asin(rand() * 2 - 1);
      tmp.copy(rand() < 0.45 ? bulgeGold : outerSlate);
      const j = 0.28 + rand() * 0.45;
      pushStar(
        Math.cos(phi) * rNorm,
        theta,
        Math.sin(phi) * rNorm * MILKY_WAY_SPIRAL_RADIUS_KM * 0.42,
        tmp.r * j,
        tmp.g * j,
        tmp.b * j,
        2.0 + rand() * 3.0,
        0.55 + rand() * 0.45,
      );
    }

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
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.milkyWayMaterial = mat;
    this.disposables.push(mat);

    const buildSectorPoints = (
      posArr: number[],
      colArr: number[],
      sizeArr: number[],
      hdrArr: number[],
      material: THREE.ShaderMaterial,
      targetList: GalaxySectorEntry[],
    ): void => {
      const count = sizeArr.length;
      if (count === 0) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizeArr, 1));
      geo.setAttribute('aHdr', new THREE.Float32BufferAttribute(hdrArr, 1));
      geo.computeBoundingSphere();
      geo.setDrawRange(0, Math.max(8, Math.floor(count * this.milkyWayDensity)));
      const pts = new THREE.Points(geo, material);
      pts.frustumCulled = false;
      this.galaxyGroup.add(pts);
      this.disposables.push(geo);
      const bs = geo.boundingSphere!;
      targetList.push({
        points: pts,
        geo,
        totalCount: count,
        centroidLocal: bs.center.clone(),
        boundingRadiusKm: Math.max(5e10, bs.radius),
      });
    };

    // Interleaved dark absorbing volumetric dust lanes split into 8 sectors
    const dustCount = quality === 'balanced' ? 1_400 : 2_600;
    const dPos: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const dCol: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const dSize: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    const dHdr: number[][] = Array.from({ length: MILKY_WAY_SECTORS }, () => []);
    for (let i = 0; i < dustCount; i++) {
      const armIndex = i % arms;
      const rNorm = 0.14 + Math.pow(rand(), 1.2) * 0.80;
      const armBase = (armIndex / arms) * Math.PI * 2;
      const twist = Math.log(1 + rNorm * 5.2) * 2.95 - 0.18;
      const angle = armBase + twist + gaussPair(rand) * 0.09;
      const wrapped = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const secIdx = Math.min(MILKY_WAY_SECTORS - 1, Math.floor((wrapped / (Math.PI * 2)) * MILKY_WAY_SECTORS));
      const radKm = rNorm * MILKY_WAY_SPIRAL_RADIUS_KM;
      dPos[secIdx].push(Math.cos(angle) * radKm, gaussPair(rand) * MILKY_WAY_SPIRAL_RADIUS_KM * 0.015, Math.sin(angle) * radKm);
      dCol[secIdx].push(0.012, 0.016, 0.026);
      dSize[secIdx].push(18.0 + rand() * 14.0);
      dHdr[secIdx].push(1.0);
    }
    const dMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.35 },
      },
      vertexShader: MILKYWAY_VERT,
      fragmentShader: DUST_LANE_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });
    this.dustLaneMaterial = dMat;
    this.disposables.push(dMat);

    // Tilted ~60° relative to the ecliptic plane
    this.galaxyGroup.rotation.set(1.02, 0.28, -0.35);
    for (let s = 0; s < MILKY_WAY_SECTORS; s++) {
      buildSectorPoints(dPos[s], dCol[s], dSize[s], dHdr[s], dMat, this.dustLaneSectors);
      buildSectorPoints(sectorsPos[s], sectorsCol[s], sectorsSize[s], sectorsHdr[s], mat, this.milkyWaySectors);
    }
    // Unused locals guard
    void radii; void angles; void heights; void sizes; void hdrs; void dummyPos; void colors;
  }

  private buildDeepSkyLandmarks(quality: QualityProfile): void {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const pickGeo = new THREE.SphereGeometry(0.55, 10, 8);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(planeGeo, pickGeo, pickMat);

    const orientations: ReadonlyArray<[number, number, number]> = [
      [0, 0, 0],
      [Math.PI * 0.5, 0, 0.42],
      [0.35, Math.PI * 0.46, 0.2],
      [-0.48, Math.PI * 0.24, 0.85],
      [0.2, -Math.PI * 0.38, -0.32],
      [Math.PI * 0.32, 0.65, -0.58],
      [-0.28, -0.72, 0.44],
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

      if (def.deepSkyKind === 'galaxy') {
        // 6 distinct true 3D fly-through galaxies (M31, M33, LMC, SMC, Sombrero M104, Whirlpool M51)
        const arch = def.galaxyArchetype ?? 'spiral';
        const gCount =
          quality === 'lite'
            ? 1_600
            : quality === 'balanced'
              ? 3_600
              : arch === 'spiral' || arch === 'interacting'
                ? 7_200
                : 5_200;
        const mPos = new Float32Array(gCount * 3);
        const mCol = new Float32Array(gCount * 3);
        const mSize = new Float32Array(gCount);
        const mPhase = new Float32Array(gCount);
        const mHdr = new Float32Array(gCount);
        const mFlare = new Float32Array(gCount);
        const cCore = new THREE.Color(pal.coreColor);
        const cArm = new THREE.Color(pal.outerColor);
        const cAccent = new THREE.Color(pal.accentColor);
        const tmp = new THREE.Color();
        let seed = 31_0031 + nIdx * 9_173;
        const rand = (): number => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };

        for (let i = 0; i < gCount; i++) {
          let px = 0;
          let py = 0;
          let pz = 0;
          let isBulge = false;

          if (arch === 'edge-on') {
            // Sombrero Galaxy (M104): blazing spherical halo + crisp razor-sharp dust ring rim
            if (i < gCount * 0.42) {
              isBulge = true;
              const u = rand() * Math.PI * 2;
              const v = Math.acos(2 * rand() - 1);
              const rr = Math.pow(rand(), 1.65) * def.radiusKm * 0.46;
              px = Math.sin(v) * Math.cos(u) * rr * 1.35;
              py = Math.cos(v) * rr * 0.62;
              pz = Math.sin(v) * Math.sin(u) * rr * 1.35;
              tmp.copy(cCore);
            } else {
              const a = rand() * Math.PI * 2;
              const rNorm = 0.56 + Math.pow(rand(), 0.72) * 0.52;
              px = Math.cos(a) * rNorm * def.radiusKm * 1.2;
              py = gaussPair(rand) * def.radiusKm * 0.018;
              pz = Math.sin(a) * rNorm * def.radiusKm * 1.2;
              const isDustEdge = rNorm > 0.86 && rand() < 0.35;
              tmp.copy(isDustEdge ? cArm : cAccent);
            }
          } else if (arch === 'irregular') {
            // Large & Small Magellanic Clouds: bright asymmetric bar + chaotic starburst knots
            isBulge = i < gCount * 0.25;
            const clumpX = rand() < 0.4 ? (rand() - 0.5) * 0.62 : gaussPair(rand) * 0.34;
            const clumpY = gaussPair(rand) * 0.16;
            const clumpZ = gaussPair(rand) * 0.28;
            px = clumpX * def.radiusKm * 1.15;
            py = clumpY * def.radiusKm * 0.9;
            pz = clumpZ * def.radiusKm * 1.15;
            tmp.copy(rand() < 0.18 ? cAccent : isBulge ? cCore : cArm);
          } else if (arch === 'interacting') {
            // Whirlpool Galaxy (M51): grand 2-arm spiral + companion core + tidal bridge!
            if (i < gCount * 0.14) {
              // Companion galaxy NGC 5195
              isBulge = true;
              const rr = Math.abs(gaussPair(rand)) * def.radiusKm * 0.22;
              const u = rand() * Math.PI * 2;
              const v = Math.acos(2 * rand() - 1);
              px = def.radiusKm * 0.92 + Math.sin(v) * Math.cos(u) * rr;
              py = Math.cos(v) * rr * 0.65;
              pz = def.radiusKm * 0.48 + Math.sin(v) * Math.sin(u) * rr;
              tmp.copy(cCore);
            } else if (i < gCount * 0.20) {
              // Luminous tidal bridge linking both cores
              const t = rand();
              px = t * def.radiusKm * 0.92 + gaussPair(rand) * def.radiusKm * 0.04;
              py = gaussPair(rand) * def.radiusKm * 0.03;
              pz = t * def.radiusKm * 0.48 + Math.sin(t * Math.PI) * def.radiusKm * 0.14;
              tmp.copy(cAccent);
            } else {
              isBulge = i < gCount * 0.36;
              const rNorm = isBulge ? Math.abs(gaussPair(rand)) * 0.18 : 0.08 + Math.pow(rand(), 1.15) * 0.88;
              const ang = (i % 2) * Math.PI + Math.log(1 + rNorm * 5.6) * 3.4 + gaussPair(rand) * (isBulge ? 1.6 : 0.22);
              px = Math.cos(ang) * rNorm * def.radiusKm * 1.08;
              py = gaussPair(rand) * def.radiusKm * (isBulge ? 0.08 : 0.022);
              pz = Math.sin(ang) * rNorm * def.radiusKm * 1.08;
              tmp.copy(isBulge ? cCore : rand() < 0.14 ? cAccent : cCore.clone().lerp(cArm, Math.min(1, rNorm * 1.4)));
            }
          } else {
            // Andromeda M31 (grand 2-arm barred spiral) & Triangulum M33 (3-arm open blue spiral)
            const numArms = arch === 'open-spiral' ? 3 : 2;
            isBulge = i < gCount * (arch === 'open-spiral' ? 0.16 : 0.25);
            const rNorm = isBulge ? Math.abs(gaussPair(rand)) * 0.18 : 0.08 + Math.pow(rand(), 1.25) * 0.92;
            const arm = i % numArms;
            const twist = arch === 'open-spiral' ? 2.45 : 3.1;
            const ang = (arm / numArms) * Math.PI * 2 + Math.log(1 + rNorm * 5.0) * twist + gaussPair(rand) * (isBulge ? 1.8 : 0.26);
            const rr = rNorm * def.radiusKm * 1.15;
            px = Math.cos(ang) * rr;
            py = gaussPair(rand) * def.radiusKm * (isBulge ? 0.09 : 0.025);
            pz = Math.sin(ang) * rr;
            if (isBulge) tmp.copy(cCore);
            else if (rand() < 0.09) tmp.copy(cAccent);
            else tmp.copy(cCore).lerp(cArm, Math.min(1, rNorm * 1.35));
          }

          mPos[i * 3] = px;
          mPos[i * 3 + 1] = py;
          mPos[i * 3 + 2] = pz;
          const br = 0.55 + rand() * 0.45;
          mCol[i * 3] = tmp.r * br;
          mCol[i * 3 + 1] = tmp.g * br;
          mCol[i * 3 + 2] = tmp.b * br;
          mSize[i] = isBulge ? 5.2 + rand() * 5.8 : 3.0 + rand() * 4.6;
          mPhase[i] = rand();
          mHdr[i] = isBulge ? 1.65 : 0.96 + rand() * 0.48;
          mFlare[i] = i % 36 === 0 ? 0.65 : 0;
        }
        const gGeo = new THREE.BufferGeometry();
        gGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
        gGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
        gGeo.setAttribute('aSize', new THREE.BufferAttribute(mSize, 1));
        gGeo.setAttribute('aPhase', new THREE.BufferAttribute(mPhase, 1));
        gGeo.setAttribute('aHdr', new THREE.BufferAttribute(mHdr, 1));
        gGeo.setAttribute('aFlare', new THREE.BufferAttribute(mFlare, 1));
        const gMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: 1 },
            uOpacity: { value: 0.92 },
            uFlareEnabled: { value: this.starFlaresEnabled ? 1.0 : 0.0 },
            uBrightness: { value: this.starBrightness },
          },
          vertexShader: STAR_VERT,
          fragmentShader: STAR_FRAG,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
        });
        const gPts = new THREE.Points(gGeo, gMat);
        gPts.frustumCulled = false;
        // Distinct 3D viewing inclinations so Sombrero shows its iconic edge-on ring & M51 shines face-on
        if (arch === 'edge-on') nebGrp.rotation.set(0.14, 0.22, -0.08);
        else if (arch === 'interacting') nebGrp.rotation.set(1.18, -0.25, 0.18);
        else if (arch === 'open-spiral') nebGrp.rotation.set(0.92, 0.44, -0.28);
        else nebGrp.rotation.set(0.68, -0.42 + nIdx * 0.15, 0.36);
        nebGrp.add(gPts);
        this.disposables.push(gGeo, gMat);

        const pickMesh = new THREE.Mesh(pickGeo, pickMat);
        pickMesh.scale.setScalar(def.radiusKm * 1.2);
        nebGrp.add(pickMesh);
        this.nebulaGroup.add(nebGrp);
        this.nebulaEntries.push({
          id: def.id,
          group: nebGrp,
          pickMesh,
          materials,
          starMat: gMat,
          worldPos: { ...def.worldPos },
          radiusKm: def.radiusKm,
          deepSkyKind: 'galaxy',
        });
        continue;
      }

      if (def.deepSkyKind === 'cluster') {
        // Dense 3D spherical star clusters (Pleiades M45, Omega Centauri, Hercules M13)
        const starCount = def.id === 'pleiades' ? 220 : 1_200;
        const cPos = new Float32Array(starCount * 3);
        const cCol = new Float32Array(starCount * 3);
        const cSize = new Float32Array(starCount);
        const cPhase = new Float32Array(starCount);
        const cHdr = new Float32Array(starCount);
        const cFlare = new Float32Array(starCount);
        const coreC = new THREE.Color(pal.coreColor);
        const outC = new THREE.Color(pal.accentColor);
        const tmp = new THREE.Color();
        const poissonPts =
          def.id === 'pleiades'
            ? sampleDiskPoissonPoints(def.radiusKm * 0.72, def.radiusKm * 0.19, 9, 45045)
            : [];
        for (let i = 0; i < starCount; i++) {
          if (i < poissonPts.length) {
            cPos[i * 3] = poissonPts[i].x;
            cPos[i * 3 + 1] = (hashFloat(i * 31) - 0.5) * def.radiusKm * 0.22;
            cPos[i * 3 + 2] = poissonPts[i].y;
          } else {
            const u = hashFloat(nIdx * 1000 + i * 7);
            const v = hashFloat(nIdx * 1000 + i * 13);
            const theta = u * Math.PI * 2;
            const phi = Math.acos(2 * v - 1);
            const rPow = def.id === 'pleiades' ? 0.95 : 2.15;
            const rr = Math.pow(hashFloat(nIdx * 1000 + i * 19), rPow) * def.radiusKm * 0.95;
            cPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rr;
            cPos[i * 3 + 1] = Math.cos(phi) * rr;
            cPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rr;
          }
          const rDist = Math.hypot(cPos[i * 3], cPos[i * 3 + 1], cPos[i * 3 + 2]);
          tmp.copy(coreC).lerp(outC, Math.min(1, rDist / def.radiusKm));
          cCol[i * 3] = tmp.r;
          cCol[i * 3 + 1] = tmp.g;
          cCol[i * 3 + 2] = tmp.b;
          const isSister = def.id === 'pleiades' && i < 9;
          cSize[i] = isSister ? 20.0 : 3.2 + hashFloat(nIdx * 1000 + i * 29) * 6.5;
          cPhase[i] = hashFloat(nIdx * 1000 + i * 41);
          cHdr[i] = isSister ? 2.1 : 1.05 + hashFloat(nIdx * 1000 + i * 53) * 0.72;
          cFlare[i] = isSister ? 0.95 : i % 16 === 0 ? 0.65 : 0;
        }
        const sGeo = new THREE.BufferGeometry();
        sGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
        sGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
        sGeo.setAttribute('aSize', new THREE.BufferAttribute(cSize, 1));
        sGeo.setAttribute('aPhase', new THREE.BufferAttribute(cPhase, 1));
        sGeo.setAttribute('aHdr', new THREE.BufferAttribute(cHdr, 1));
        sGeo.setAttribute('aFlare', new THREE.BufferAttribute(cFlare, 1));
        const sMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uPixelRatio: { value: 1 },
            uOpacity: { value: 0.9 },
            uFlareEnabled: { value: this.starFlaresEnabled ? 1.0 : 0.0 },
            uBrightness: { value: this.starBrightness },
          },
          vertexShader: STAR_VERT,
          fragmentShader: STAR_FRAG,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
        });
        nebGrp.add(new THREE.Points(sGeo, sMat));
        this.disposables.push(sGeo, sMat);

        // Reflection blue dust veil around Pleiades (M45)
        if (def.id === 'pleiades') {
          for (let p = 0; p < 3; p++) {
            const m = new THREE.ShaderMaterial({
              uniforms: {
                uCoreColor: { value: new THREE.Color(pal.coreColor) },
                uOuterColor: { value: new THREE.Color(pal.outerColor) },
                uAccentColor: { value: new THREE.Color(pal.accentColor) },
                uTime: { value: 0 },
                uSeed: { value: 9.1 + p * 2.1 },
                uOpacity: { value: 0.35 },
                uShapeMode: { value: 0.0 },
              },
              vertexShader: NEBULA_VERT,
              fragmentShader: NEBULA_FRAG,
              transparent: true,
              depthWrite: false,
              depthTest: true,
              blending: THREE.AdditiveBlending,
              side: THREE.DoubleSide,
            });
            const sh = new THREE.Mesh(planeGeo, m);
            sh.rotation.set(orientations[p][0], orientations[p][1], orientations[p][2]);
            sh.scale.set(def.radiusKm * 2.2, def.radiusKm * 2.2, 1);
            nebGrp.add(sh);
            materials.push(m);
            this.disposables.push(m);
          }
        }

        const pickMesh = new THREE.Mesh(pickGeo, pickMat);
        pickMesh.scale.setScalar(def.radiusKm);
        nebGrp.add(pickMesh);
        this.nebulaGroup.add(nebGrp);
        this.nebulaEntries.push({
          id: def.id,
          group: nebGrp,
          pickMesh,
          materials,
          starMat: sMat,
          worldPos: { ...def.worldPos },
          radiusKm: def.radiusKm,
          deepSkyKind: 'cluster',
        });
        continue;
      }

      // Rich multi-shell 3D volumetric nebulae (7 tilted sheets + embedded star cluster)
      const shapeMode =
        def.id === 'helix-nebula' || def.id === 'ring-nebula'
          ? 1.0
          : def.id === 'rosette-nebula'
            ? 2.0
            : 0.0;

      for (let p = 0; p < orientations.length; p++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uCoreColor: { value: new THREE.Color(pal.coreColor) },
            uOuterColor: { value: new THREE.Color(pal.outerColor) },
            uAccentColor: { value: new THREE.Color(pal.accentColor) },
            uTime: { value: 0 },
            uSeed: { value: (nIdx + 1) * 3.7 + p * 2.1 },
            uOpacity: { value: 0.58 },
            uShapeMode: { value: shapeMode },
          },
          vertexShader: NEBULA_VERT,
          fragmentShader: NEBULA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const sheet = new THREE.Mesh(planeGeo, mat);
        const [rx, ry, rz] = orientations[p];
        sheet.rotation.set(rx, ry, rz);
        const sizeScale = def.radiusKm * (1.75 + p * 0.18);
        sheet.scale.set(sizeScale, sizeScale, 1);
        nebGrp.add(sheet);
        materials.push(mat);
        this.disposables.push(mat);
      }

      const starCount = 72;
      const sPos = new Float32Array(starCount * 3);
      const sCol = new Float32Array(starCount * 3);
      const sSize = new Float32Array(starCount);
      const sPhase = new Float32Array(starCount);
      const sHdr = new Float32Array(starCount);
      const sFlare = new Float32Array(starCount);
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
        sSize[i] = 4.5 + hashFloat(nIdx * 100 + i * 29) * 8.0;
        sPhase[i] = hashFloat(nIdx * 100 + i * 41);
        sHdr[i] = 1.45 + hashFloat(nIdx * 100 + i * 53) * 0.65;
        sFlare[i] = i % 9 === 0 ? 0.8 : 0;
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
      sGeo.setAttribute('aHdr', new THREE.BufferAttribute(sHdr, 1));
      sGeo.setAttribute('aFlare', new THREE.BufferAttribute(sFlare, 1));
      const sMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.82 },
          uFlareEnabled: { value: this.starFlaresEnabled ? 1.0 : 0.0 },
          uBrightness: { value: this.starBrightness },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      nebGrp.add(new THREE.Points(sGeo, sMat));
      this.disposables.push(sGeo, sMat);

      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.scale.setScalar(def.radiusKm);
      nebGrp.add(pickMesh);

      this.nebulaGroup.add(nebGrp);
      this.nebulaEntries.push({
        id: def.id,
        group: nebGrp,
        pickMesh,
        materials,
        starMat: sMat,
        worldPos: { ...def.worldPos },
        radiusKm: def.radiusKm,
        deepSkyKind: 'nebula',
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
        object: this.blackHole.pickMesh,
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
