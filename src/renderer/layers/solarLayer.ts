/**
 * Living Solar, Dwarf, Moon, Exoplanet, Star, Black Hole & Sculta GLB Layer.
 * Feeds pure, razor-sharp linear-HDR 3D rendering into the unified full-screen
 * `AsciiPostEffect` lens + selective HDR Bloom:
 *  - Boiling animated 3D Sun + 13 iconic stars with dual layered HDR coronae.
 *  - Stellar-mass black hole `Cygnus X-1` via `createBlackHoleObject` with X-ray jets.
 *  - Spinning magnetized neutron star `Crab Pulsar (PSR B0531+21)` with twin polar beams.
 *  - Base Earth sphere ALWAYS opaque (`depthWrite: true, visible: true`) at radius 1.0.
 *  - Razor-sharp Saturn & Uranus analytical rings + close-up 3D ice-particle belt.
 *  - Normalized, centered, `frustumCulled = false` Sculta `.glb` NASA NEOs & surface beacons.
 *  - Ultra-subtle distance-faded hairline orbit guides (never spaghetti clutter!).
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Body, HelioVector } from 'astronomy-engine';
import {
  COMET_ORBITS,
  DWARF_PLANET_ORBITS,
  EXOPLANET_ORBITS,
  MAJOR_MOON_ORBITS,
  type CelestialBodyState,
  type CelestialRegistry,
} from '../../core/celestialRegistry';
import {
  EARTH_ATMO_RADIUS_SCALE,
  EARTH_BASE_RADIUS_SCALE,
  EARTH_CLOUD_RADIUS_SCALE,
  computeAtmosphericDiveMix,
} from '../../core/earthTiles';
import { sampleAnnularPoissonDisk } from '../../core/poissonDisk';
import type { AppPreferences, LayerPreferences, VisualPreset } from '../../core/preferences';
import { FALLBACK_SPACE_WEATHER, type SpaceWeatherState } from '../../core/spaceWeather';
import { EARTH_RADIUS_KM, KM_PER_AU, worldToCameraRelative } from '../../core/universeScale';
import {
  computeAngularSizeRad,
  isSphereInViewCone,
  recordCullDecision,
} from '../../core/viewCone';
import {
  bodyIdToFeatureId,
  createAsciiRingMaterial,
  createAsciiSurfaceMaterial,
  createAtmosphereMaterial,
  getPresetAsciiTuning,
  type AsciiRingHandle,
  type AsciiSurfaceHandle,
  type AtmosphereHandle,
} from '../ascii/asciiSurfaceMaterial';
import { getCelestialPalette } from '../ascii/celestialPalette';
import {
  createGlyphAtlas,
  getResponsiveCellSizeCss,
  type GlyphAtlasHandle,
} from '../ascii/glyphAtlas';
import { createBlackHoleObject, type BlackHoleHandle } from './blackHoleMesh';
import { createIssModel, type IssModelHandle } from './issModel';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const PLANET_TEXTURES: Record<string, string> = {
  sun: './textures/planets/sun.jpg',
  mercury: './textures/planets/mercury.jpg',
  venus: './textures/planets/venus.jpg',
  earthDay: './textures/planets/earth-day.jpg',
  earthNight: './textures/planets/earth-night.jpg',
  earthSpecular: './textures/planets/earth-specular.jpg',
  earthClouds: './textures/planets/earth-clouds.png',
  moon: './textures/planets/moon.jpg',
  mars: './textures/planets/mars.jpg',
  jupiter: './textures/planets/jupiter.jpg',
  saturn: './textures/planets/saturn.jpg',
  saturnRing: './textures/planets/saturn-ring.png',
  uranus: './textures/planets/uranus.jpg',
  neptune: './textures/planets/neptune.jpg',
};

const SCULPTED_ASTEROID_URLS = [
  './models/asteroid-monolith.glb',
  './models/asteroid-cratered.glb',
  './models/asteroid-shard.glb',
] as const;

const SURFACE_BEACON_URL = './models/surface-beacon.glb';

const ORBIT_PERIOD_DAYS: Record<string, { body: Body; periodDays: number }> = {
  mercury: { body: Body.Mercury, periodDays: 87.97 },
  venus: { body: Body.Venus, periodDays: 224.7 },
  earth: { body: Body.Earth, periodDays: 365.256 },
  mars: { body: Body.Mars, periodDays: 686.98 },
  jupiter: { body: Body.Jupiter, periodDays: 4332.59 },
  saturn: { body: Body.Saturn, periodDays: 10759.22 },
  uranus: { body: Body.Uranus, periodDays: 30688.5 },
  neptune: { body: Body.Neptune, periodDays: 60195 },
};

const ATMOSPHERE_SPECS: Record<string, { color: string; scale: number; intensity: number; power: number }> = {
  venus: { color: '#c4a26d', scale: 1.055, intensity: 0.62, power: 3.3 },
  earth: { color: '#4d9ee0', scale: EARTH_ATMO_RADIUS_SCALE, intensity: 0.82, power: 3.0 },
  mars: { color: '#bf6545', scale: 1.042, intensity: 0.44, power: 3.6 },
  jupiter: { color: '#b59674', scale: 1.046, intensity: 0.40, power: 3.5 },
  saturn: { color: '#bfa878', scale: 1.044, intensity: 0.36, power: 3.6 },
  uranus: { color: '#6cb8cf', scale: 1.055, intensity: 0.56, power: 3.2 },
  neptune: { color: '#4f78d6', scale: 1.056, intensity: 0.64, power: 3.1 },
  titan: { color: '#c99345', scale: 1.055, intensity: 0.56, power: 3.2 },
  'proxima-b': { color: '#b86c50', scale: 1.048, intensity: 0.46, power: 3.4 },
  'trappist-1b': { color: '#cf6436', scale: 1.048, intensity: 0.58, power: 3.1 },
  'trappist-1d': { color: '#9c8b78', scale: 1.046, intensity: 0.42, power: 3.4 },
  'trappist-1e': { color: '#4da3cf', scale: 1.054, intensity: 0.68, power: 3.1 },
  'trappist-1f': { color: '#7db4d4', scale: 1.052, intensity: 0.56, power: 3.2 },
  'kepler-186f': { color: '#b85c48', scale: 1.048, intensity: 0.50, power: 3.3 },
  'kepler-452b': { color: '#56a898', scale: 1.054, intensity: 0.64, power: 3.1 },
  'kepler-22b': { color: '#48a4de', scale: 1.056, intensity: 0.70, power: 3.0 },
  '55-cancri-e': { color: '#e06428', scale: 1.052, intensity: 0.68, power: 3.0 },
  'hd-189733-b': { color: '#3876e8', scale: 1.055, intensity: 0.72, power: 3.0 },
  'k2-18-b': { color: '#42a3c2', scale: 1.056, intensity: 0.68, power: 3.1 },
  '51-pegasi-b': { color: '#cf904b', scale: 1.05, intensity: 0.54, power: 3.2 },
  'wasp-12b': { color: '#e65522', scale: 1.056, intensity: 0.72, power: 2.9 },
  poltergeist: { color: '#6eaad4', scale: 1.05, intensity: 0.52, power: 3.3 },
};

const DISPLACED_CRATERED_WORLDS = new Set([
  'moon',
  'mercury',
  'ceres',
  'vesta',
  'pluto',
  '55-cancri-e',
  'trappist-1e',
  'proxima-b',
]);

const SSS_STRENGTHS: Record<string, number> = {
  europa: 0.85,
  enceladus: 0.92,
  triton: 0.78,
  pluto: 0.65,
  titan: 0.88,
  venus: 0.72,
};

const BELT_SECTORS = 8;
const BLACK_HOLE_RAYMARCH_MIN_RAD = 0.006; // ~0.35° angular diameter
const SUBPIXEL_SHELL_MIN_RAD = 0.0018;

const BELT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSize;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vColor = color;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1e5, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (4.5e8 / (dist + 2.0e8)), 1.6, 8.5);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const BELT_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float alpha = exp(-r * r * 5.2) * uOpacity;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <logdepthbuf_fragment>
}
`;

const PLUME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const PLUME_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uColor;
uniform float uGain;
varying vec2 vUv;
void main() {
  float along = vUv.y;
  float wave = 0.70 + 0.30 * sin(vUv.x * 18.84 + uTime * 3.6 - along * 10.0);
  float fade = smoothstep(0.0, 0.14, along) * pow(max(0.0, 1.0 - along), 1.45);
  float alpha = fade * wave * uGain;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor * (1.15 + 0.55 * (1.0 - along)) * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

const GAS_WORLDS = new Set([
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'venus',
  'hd-189733-b',
  '51-pegasi-b',
]);

const DEG2RAD = Math.PI / 180;
const MS_PER_DAY = 86_400_000;

const SUN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

void main() {
  vUv = uv;
  vLocalDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const SUN_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;
uniform float uTime;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p *= 2.15;
    a *= 0.48;
  }
  return v;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 pDir = normalize(vLocalDir);

  // Volumetric boiling 3D convection granules + chromospheric flares
  float drift = uTime * 0.14;
  float g1 = fbm3(pDir * 5.2 + vec3(drift, -drift * 0.6, drift * 0.3));
  float g2 = fbm3(pDir * 11.5 - vec3(drift * 1.4, drift * 0.9, -drift * 0.5) + g1 * 1.6);
  float spot = smoothstep(0.28, 0.56, g1 * 0.55 + g2 * 0.45);
  float flare = pow(smoothstep(0.58, 0.92, g2), 2.0);

  vec3 texBase = uCoreColor;
  if (uHasMap > 0.5) {
    vec2 uv1 = vec2(fract(vUv.x + uTime * 0.008), vUv.y);
    vec2 uv2 = vec2(fract(vUv.x - uTime * 0.005), clamp(vUv.y + sin(uTime * 0.12 + vUv.x * 6.283) * 0.015, 0.0, 1.0));
    texBase = (texture2D(uMap, uv1).rgb * 0.62 + texture2D(uMap, uv2).rgb * 0.38) * 1.85;
  }

  vec3 limbGrad = mix(uRimColor, uCoreColor, smoothstep(0.06, 0.85, ndv));
  vec3 col = mix(limbGrad * (0.45 + 0.95 * spot), texBase, uHasMap > 0.5 ? 0.36 : 0.0);
  col += uCoreColor * flare * 0.85;
  // Slight fiery limb darkening & edge prominence shimmer
  col *= 0.84 + 0.32 * pow(ndv, 0.6);

  gl_FragColor = vec4(col, 1.0);
  #include <logdepthbuf_fragment>
}
`;

const CORONA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform vec3 uColor;
uniform float uGain;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalDir;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float ang = atan(vLocalDir.y, vLocalDir.x);
  float rays = 0.84 + 0.16 * sin(ang * 9.0 + uTime * 0.9) * cos(vLocalDir.z * 7.0 - uTime * 0.6);
  float alpha = pow(facing, 2.85) * uGain * rays;
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(uColor * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

const PULSAR_JET_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const PULSAR_JET_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float along = vUv.y;
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float wave = 0.70 + 0.30 * sin(along * 22.0 - uTime * 11.0);
  float fade = smoothstep(0.0, 0.08, along) * smoothstep(1.0, 0.08, along);
  float alpha = pow(max(0.0, edge), 2.1) * fade * wave * 0.92;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor * (1.45 + 0.95 * wave) * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

const COMET_TAIL_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const COMET_TAIL_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uColor;
uniform float uGain;
varying vec2 vUv;
void main() {
  // Cone/cylinder uv.y goes 0 at tip -> 1 at base near nucleus
  float along = 1.0 - vUv.y;
  float stream = 0.72 + 0.28 * sin(vUv.x * 25.1327 + uTime * 3.2 - along * 14.0);
  float radial = smoothstep(0.0, 0.22, along) * pow(max(0.0, 1.0 - along), 1.65);
  float alpha = radial * stream * uGain;
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(uColor * (1.0 + 0.8 * (1.0 - along)) * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

const RING_PARTICLE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
uniform float uPixelRatio;
varying vec3 vColor;

void main() {
  vColor = color;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1000.0, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (1.9e5 / (dist + 6.0e4)), 1.5, 9.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const RING_PARTICLE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
varying vec3 vColor;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float glow = exp(-r * r * 5.2);
  float alpha = glow * uOpacity;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <logdepthbuf_fragment>
}
`;

const AURORA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vWorldNormal;
void main() {
  vUv = uv;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const AURORA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform float uIntensity;
uniform float uOpacity;
uniform vec3 uBaseColor;
uniform vec3 uTopColor;
uniform vec3 uSunDir;

varying vec2 vUv;
varying vec3 vWorldNormal;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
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
  if (uOpacity <= 0.01) discard;
  float lon = vUv.x * 6.283185;
  float h = vUv.y;
  float speed = 0.28 + uIntensity * 0.85;
  float n1 = noise2(vec2(lon * 3.8 + uTime * speed, h * 1.4));
  float n2 = noise2(vec2(lon * 9.5 - uTime * speed * 1.25, h * 2.2));
  float curtain = pow(smoothstep(0.28, 0.92, n1 * 0.58 + n2 * 0.42), 1.45);
  float vertical = smoothstep(0.0, 0.22, h) * pow(1.0 - h, 1.4);
  // Brighter across polar nightside while remaining faintly luminous across sunlit ovals
  float nightBoost = mix(1.0, 0.42, smoothstep(-0.25, 0.35, dot(normalize(vWorldNormal), uSunDir)));
  vec3 col = mix(uBaseColor, uTopColor, smoothstep(0.25, 0.95, h));
  float alpha = curtain * vertical * uIntensity * uOpacity * nightBoost;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (0.95 + 1.25 * uIntensity) * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

function createBeaconTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.52, 'rgba(200,225,255,0.16)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Extracts, centers, normalizes to unit radius (1.0), and recomputes normals/bounds
 * so Floating-Origin NEO asteroids NEVER clip, shift off-pivot, or frustum-cull!
 */
function extractFirstGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null;
  root.traverse((child) => {
    if (!found && child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
      const geo = child.geometry.clone();
      geo.center();
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      if (geo.boundingSphere && geo.boundingSphere.radius > 1e-4) {
        const s = 1.0 / geo.boundingSphere.radius;
        geo.scale(s, s, s);
      }
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      found = geo;
    }
  });
  return found;
}

export class SolarLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly texLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly atlas: GlyphAtlasHandle;
  private readonly beaconTexture: THREE.CanvasTexture;
  private readonly textures: THREE.Texture[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly bodyMeshes = new Map<string, THREE.Mesh>();
  private readonly bodyBeacons = new Map<string, THREE.Sprite>();
  private readonly asciiHandles = new Map<string, AsciiSurfaceHandle>();
  private readonly starShaders: THREE.ShaderMaterial[] = [];
  private readonly coronaShaders: THREE.ShaderMaterial[] = [];
  private readonly pulsarJetShaders: THREE.ShaderMaterial[] = [];
  private readonly blackHoles = new Map<string, BlackHoleHandle>();
  private readonly cometTailEntries = new Map<string, {
    pivot: THREE.Group;
    ionMat: THREE.ShaderMaterial;
    dustMat: THREE.ShaderMaterial;
    coma: THREE.Sprite;
  }>();
  private readonly cometOrbitMats: THREE.LineBasicMaterial[] = [];
  private issModel: IssModelHandle | null = null;
  private readonly atmosphereHandles: Array<{ hostId: string; mesh: THREE.Mesh; handle: AtmosphereHandle }> = [];
  private readonly auroraHandles: Array<{
    hostId: string;
    group: THREE.Group;
    mats: THREE.ShaderMaterial[];
  }> = [];
  private readonly plumeEntries: Array<{
    hostId: string;
    pivot: THREE.Group;
    mat: THREE.ShaderMaterial;
    awayFromHost?: boolean;
  }> = [];
  private readonly binaryCompanions: Array<{
    primaryId: string;
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    coronaMat: THREE.ShaderMaterial;
    orbitRadiusKm: number;
    periodSec: number;
    baryRatio: number;
  }> = [];
  private readonly beltSectors: Array<{
    points: THREE.Points;
    geo: THREE.BufferGeometry;
    totalCount: number;
    centroidLocal: THREE.Vector3;
    radiusKm: number;
    kind: 'main' | 'kuiper';
  }> = [];
  private readonly beltGroup = new THREE.Group();
  private mainBeltMat: THREE.ShaderMaterial | null = null;
  private kuiperBeltMat: THREE.ShaderMaterial | null = null;
  private readonly orbitGroup = new THREE.Group();
  private readonly planetOrbitMats: THREE.LineBasicMaterial[] = [];
  private readonly dwarfOrbitMats: THREE.LineBasicMaterial[] = [];
  private readonly parentOrbitGroups = new Map<string, { group: THREE.Group; mats: THREE.LineBasicMaterial[] }>();
  private readonly asteroidGroup = new THREE.Group();
  private readonly asteroidMeshes = new Map<string, { mesh: THREE.Mesh; ascii: AsciiSurfaceHandle; beacon: THREE.Sprite }>();
  private readonly surfaceBeacons: Array<{ hostId: string; group: THREE.Group; ascii: AsciiSurfaceHandle }> = [];

  private sculptedAsteroidGeos: THREE.BufferGeometry[] = [];
  private earthCloudsMesh: THREE.Mesh | null = null;
  private earthCloudsAscii: AsciiSurfaceHandle | null = null;
  private saturnRingHandle: AsciiRingHandle | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;
  private saturnIceBeltMat: THREE.ShaderMaterial | null = null;
  private uranusRingHandle: AsciiRingHandle | null = null;
  private uranusRingMesh: THREE.Mesh | null = null;
  private neptuneRingHandle: AsciiRingHandle | null = null;
  private neptuneRingMesh: THREE.Mesh | null = null;

  private preset: VisualPreset;
  private asciiIntensity: number;
  private layerPrefs: LayerPreferences;
  private atmosphereEnabled = true;
  private nebulaeEnabled = true;
  private aurorasEnabled = true;
  private spaceWeatherEnabled = true;
  private milkyWayDensity = 0.75;
  private spaceWeather: SpaceWeatherState = FALLBACK_SPACE_WEATHER;
  private pickables: PickableEntry[] = [];
  private asteroidSignature = '';
  private disposed = false;

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(
    registry: CelestialRegistry,
    initialPreset: VisualPreset,
    initialAsciiIntensity: number,
    initialLayers: LayerPreferences,
  ) {
    this.registry = registry;
    this.preset = initialPreset;
    this.asciiIntensity = initialAsciiIntensity;
    this.layerPrefs = { ...initialLayers };
    this.atlas = createGlyphAtlas();
    this.beaconTexture = createBeaconTexture();
    this.textures.push(this.beaconTexture);

    this.group.add(this.orbitGroup, this.beltGroup, this.asteroidGroup);

    this.buildBodies();
    this.buildPoissonBelts();
    this.buildPlanetaryOrbits();
    this.buildDwarfOrbits();
    this.buildCometOrbits();
    this.buildMoonOrbitRings();
    this.buildExoplanetOrbitRings();
    this.syncAsteroids();
    this.setLayers(initialLayers);
    void this.loadSculptedModels();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.orbitGroup.visible = layers.orbits;
    for (const entry of this.parentOrbitGroups.values()) {
      entry.group.visible = layers.orbits;
    }
    this.asteroidGroup.visible = layers.asteroids;
    this.beltGroup.visible = layers.asteroids;
    const atmoVis = layers.atmosphere && this.atmosphereEnabled;
    for (const { mesh } of this.atmosphereHandles) {
      mesh.visible = atmoVis;
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.visible = atmoVis;
    }
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.atmosphereEnabled = prefs.atmosphereEnabled;
    this.nebulaeEnabled = prefs.nebulaeEnabled;
    this.aurorasEnabled = prefs.aurorasEnabled;
    this.spaceWeatherEnabled = prefs.spaceWeatherEnabled;
    this.milkyWayDensity = Math.max(0.15, Math.min(1.0, prefs.milkyWayDensity));
    for (const s of this.beltSectors) {
      s.geo.setDrawRange(0, Math.max(12, Math.floor(s.totalCount * this.milkyWayDensity)));
    }
    for (const bh of this.blackHoles.values()) {
      bh.setMaxSteps(prefs.blackHoleSteps);
    }
    this.setLayers(prefs.layers);
    this.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
    for (const au of this.auroraHandles) {
      au.group.visible = this.aurorasEnabled;
    }
  }

  public setSpaceWeather(state: SpaceWeatherState): void {
    this.spaceWeather = state;
  }

  public setExternalSatellitesActive(_active: boolean): void {
    // ISS always stays rendered via our full procedural 3D model in SolarLayer.
  }

  public setVisualPreferences(preset: VisualPreset, asciiIntensity: number): void {
    this.preset = preset;
    this.asciiIntensity = Math.max(0, Math.min(1, asciiIntensity));
    const tuning = getPresetAsciiTuning(preset);

    for (const handle of this.asciiHandles.values()) {
      handle.uniforms.uPreset.value = tuning.mode;
      handle.uniforms.uAmbientFloor.value = tuning.ambientFloor;
      handle.uniforms.uCellBgFill.value = tuning.cellBgFill;
      handle.uniforms.uAsciiIntensity.value = this.asciiIntensity;
      handle.uniforms.uMaxLuminance.value = tuning.maxLuminance;
    }
    if (this.earthCloudsAscii) {
      this.earthCloudsAscii.uniforms.uPreset.value = tuning.mode;
      this.earthCloudsAscii.uniforms.uCellBgFill.value = tuning.cellBgFill;
      this.earthCloudsAscii.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
    if (this.saturnRingHandle) {
      this.saturnRingHandle.uniforms.uPreset.value = tuning.mode;
      this.saturnRingHandle.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
    if (this.uranusRingHandle) {
      this.uranusRingHandle.uniforms.uPreset.value = tuning.mode;
      this.uranusRingHandle.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
    if (this.neptuneRingHandle) {
      this.neptuneRingHandle.uniforms.uPreset.value = tuning.mode;
      this.neptuneRingHandle.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
    for (const { ascii } of this.asteroidMeshes.values()) {
      ascii.uniforms.uPreset.value = tuning.mode;
      ascii.uniforms.uAmbientFloor.value = tuning.ambientFloor;
      ascii.uniforms.uCellBgFill.value = tuning.cellBgFill;
      ascii.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
    for (const b of this.surfaceBeacons) {
      b.ascii.uniforms.uPreset.value = tuning.mode;
      b.ascii.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    const { galaxy, solar } = ctx.scaleWeights;
    const dpr = ctx.dpr ?? 1.0;
    const cellCss = getResponsiveCellSizeCss(ctx.viewportWidth, dpr);

    // Ultra-subtle hairline orbits that fade cleanly at close planet dive & galactic scale
    this.orbitGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    const planetFade = this.layerPrefs.orbits
      ? Math.max(0.0, 0.14 * (0.28 + 0.72 * solar) * (1 - galaxy * 0.92))
      : 0;
    const dwarfFade = this.layerPrefs.orbits
      ? Math.max(0.0, 0.08 * solar * (1 - galaxy * 0.94))
      : 0;
    const cometFade = this.layerPrefs.orbits
      ? Math.max(0.0, 0.11 * solar * (1 - galaxy * 0.94))
      : 0;
    for (const mat of this.planetOrbitMats) mat.opacity = planetFade;
    for (const mat of this.dwarfOrbitMats) mat.opacity = dwarfFade;
    for (const mat of this.cometOrbitMats) mat.opacity = cometFade;

    for (const [parentId, entry] of this.parentOrbitGroups) {
      const pState = this.registry.getBody(parentId);
      if (!pState) continue;
      const pRel = worldToCameraRelative(pState.worldPos, camPos);
      entry.group.position.set(pRel.x, pRel.y, pRel.z);
      const distP = Math.hypot(pRel.x, pRel.y, pRel.z);
      const isStarHost = pState.def.kind === 'star';
      const nearRadius = isStarHost ? pState.def.radiusKm * 120 : pState.def.radiusKm * 55;
      const fadeSpan = isStarHost ? pState.def.radiusKm * 280 : pState.def.radiusKm * 180;
      const nearParent = Math.max(0, Math.min(1, 1 - (distP - nearRadius) / fadeSpan));
      const moonAlpha = this.layerPrefs.orbits
        ? (isStarHost ? 0.24 : 0.14) * nearParent * (isStarHost ? 1 : 1 - galaxy)
        : 0;
      for (const m of entry.mats) m.opacity = moonAlpha;
    }

    const flareAct = this.spaceWeatherEnabled ? this.spaceWeather.flareActivity : 0.22;
    for (const mat of this.starShaders) {
      mat.uniforms.uTime.value = ctx.elapsedSec * (1.0 + flareAct * 0.45);
    }
    for (let i = 0; i < this.coronaShaders.length; i++) {
      const mat = this.coronaShaders[i];
      mat.uniforms.uTime.value = ctx.elapsedSec * (1.0 + flareAct * 0.85);
      // Modulate first pair (Sun) slightly more dramatically by live GOES X-ray flare activity
      if (i < 2) {
        const baseGain = i === 0 ? 0.72 : 0.36;
        mat.uniforms.uGain.value = baseGain * (0.85 + flareAct * 0.55);
      }
    }
    for (const mat of this.pulsarJetShaders) {
      mat.uniforms.uTime.value = ctx.elapsedSec;
    }

    // 8-sector Poisson Main Asteroid Belt (2.2-3.2 AU) & Kuiper Belt (30-50 AU)
    this.beltGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    const showBelts = this.layerPrefs.asteroids && galaxy < 0.72;
    this.beltGroup.visible = showBelts;
    if (showBelts) {
      const beltFade = Math.max(0, 1 - galaxy / 0.72) * (0.38 + 0.62 * solar);
      if (this.mainBeltMat) {
        this.mainBeltMat.uniforms.uPixelRatio.value = dpr;
        this.mainBeltMat.uniforms.uOpacity.value = 0.62 * beltFade;
      }
      if (this.kuiperBeltMat) {
        this.kuiperBeltMat.uniforms.uPixelRatio.value = dpr;
        this.kuiperBeltMat.uniforms.uOpacity.value = 0.48 * beltFade;
      }
      for (const sec of this.beltSectors) {
        const inCone = isSphereInViewCone(
          sunRel.x + sec.centroidLocal.x,
          sunRel.y + sec.centroidLocal.y,
          sunRel.z + sec.centroidLocal.z,
          sec.radiusKm,
          ctx.viewCone,
        );
        sec.points.visible = recordCullDecision(ctx.cullStats, inCone);
      }
    }

    for (const [id, bh] of this.blackHoles) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      const rel = worldToCameraRelative(st.worldPos, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const inCone = isSphereInViewCone(rel.x, rel.y, rel.z, bh.boundRadiusKm, ctx.viewCone);
      const angRad = computeAngularSizeRad(dist, bh.boundRadiusKm * 0.72);
      const runRaymarch = inCone && angRad >= BLACK_HOLE_RAYMARCH_MIN_RAD;
      recordCullDecision(ctx.cullStats, inCone);
      bh.setRaymarchVisible(runRaymarch);
      bh.update(ctx.elapsedSec, rel);
      const beacon = this.bodyBeacons.get(id);
      if (beacon) {
        beacon.position.set(rel.x, rel.y, rel.z);
        beacon.scale.setScalar(Math.max(st.def.radiusKm * 2.5, dist * 0.038));
        beacon.visible = inCone && !runRaymarch;
      }
    }

    const simHours = ctx.simDate.getTime() / 3_600_000;
    // Update detailed 3D International Space Station (ALWAYS visible when satellites ON)
    if (this.issModel) {
      const issSt = this.registry.getBody('iss');
      const earthSt = this.registry.getBody('earth');
      this.issModel.group.visible = this.layerPrefs.satellites;
      if (issSt) {
        const rel = worldToCameraRelative(issSt.worldPos, camPos);
        this.issModel.group.position.set(rel.x, rel.y, rel.z);
        const dist = Math.hypot(rel.x, rel.y, rel.z);
        // Subtle orientation tangent to Earth orbital horizon
        this.issModel.group.rotation.y = simHours * 0.42;
        this.issModel.group.rotation.z = 0.22;
        this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z);
        if (this.tmpVec.lengthSq() > 1e-6) this.tmpVec.normalize();
        else this.tmpVec.set(1, 0.25, 0.4).normalize();
        if (earthSt) {
          const eRel = worldToCameraRelative(earthSt.worldPos, camPos);
          this.tmpVecB.set(eRel.x - rel.x, eRel.y - rel.y, eRel.z - rel.z);
          if (this.tmpVecB.lengthSq() > 1e-6) this.tmpVecB.normalize();
          else this.tmpVecB.set(0, -1, 0);
        } else {
          this.tmpVecB.set(0, -1, 0);
        }
        this.issModel.update(ctx.elapsedSec, this.tmpVec, this.tmpVecB);
        const beacon = this.bodyBeacons.get('iss');
        if (beacon) {
          beacon.position.set(rel.x, rel.y, rel.z);
          beacon.scale.setScalar(Math.max(18, dist * 0.015));
          beacon.visible = this.layerPrefs.satellites && dist > 380;
        }
      }
    }

    for (const [id, mesh] of this.bodyMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      if (id === 'iss') continue;

      const rel = worldToCameraRelative(st.worldPos, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const cullRadius =
        id === 'saturn'
          ? st.def.radiusKm * 2.6
          : st.def.kind === 'comet'
            ? Math.max(st.def.radiusKm * 42, dist * 0.09)
            : st.def.kind === 'star'
              ? st.def.radiusKm * (st.def.isPulsar ? 16 : 2.6)
              : st.def.radiusKm * 1.45;
      const inCone = isSphereInViewCone(rel.x, rel.y, rel.z, cullRadius, ctx.viewCone);
      recordCullDecision(ctx.cullStats, inCone);
      mesh.visible = inCone;
      const beacon = this.bodyBeacons.get(id);
      const cometEntry = this.cometTailEntries.get(id);

      if (!inCone) {
        if (beacon) beacon.visible = false;
        if (cometEntry) {
          cometEntry.pivot.visible = false;
          cometEntry.coma.visible = false;
        }
        continue;
      }

      mesh.position.set(rel.x, rel.y, rel.z);

      // Orbiting binary star barycentric motion (Alpha Centauri A/B & Sirius A/B)
      if (id === 'alpha-centauri') {
        const ang = ctx.elapsedSec * 0.24;
        const sep = st.def.radiusKm * 3.8 * 0.45;
        mesh.position.x += Math.cos(ang) * sep;
        mesh.position.z += Math.sin(ang) * sep;
      }

      if (st.def.isPulsar) {
        // Rapidly spinning magnetized neutron star beam sweep
        mesh.rotation.y = ctx.elapsedSec * 2.8;
        mesh.rotation.z = st.def.axialTiltDeg * DEG2RAD;
        const showJets = this.atmosphereEnabled || this.nebulaeEnabled;
        mesh.children.forEach((ch, idx) => {
          if (idx >= 2) ch.visible = showJets;
        });
      } else if (st.def.rotationPeriodHours !== 0 && st.def.kind !== 'spacecraft') {
        mesh.rotation.y = ((simHours / st.def.rotationPeriodHours) * Math.PI * 2) % (Math.PI * 2);
      }

      // Exoplanets are lit by their OWN host star (not the distant Sun!)
      const hostId = st.def.kind === 'exoplanet' ? st.def.parentId : null;
      const hostSt = hostId && hostId !== 'sgr-a' ? this.registry.getBody(hostId) : undefined;
      if (hostSt) {
        const hRel = worldToCameraRelative(hostSt.worldPos, camPos);
        this.tmpVec.set(hRel.x - rel.x, hRel.y - rel.y, hRel.z - rel.z);
      } else {
        this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z);
      }
      if (this.tmpVec.lengthSq() > 1e-6) {
        this.tmpVec.normalize();
      } else {
        this.tmpVec.set(1, 0.2, 0.4).normalize();
      }

      // Dynamic comet dual tails pointing strictly AWAY from the Sun
      if (cometEntry) {
        cometEntry.pivot.visible = true;
        cometEntry.coma.visible = true;
        cometEntry.pivot.position.set(rel.x, rel.y, rel.z);
        this.tmpVecB.set(-this.tmpVec.x, -this.tmpVec.y, -this.tmpVec.z).normalize();
        cometEntry.pivot.quaternion.setFromUnitVectors(this.tmpUp, this.tmpVecB);
        cometEntry.ionMat.uniforms.uTime.value = ctx.elapsedSec;
        cometEntry.dustMat.uniforms.uTime.value = ctx.elapsedSec;
        const cScale = Math.max(st.def.radiusKm, dist * 0.0045);
        cometEntry.pivot.scale.setScalar(cScale);
        cometEntry.coma.position.set(rel.x, rel.y, rel.z);
        cometEntry.coma.scale.setScalar(Math.max(st.def.radiusKm * 5.2, dist * 0.032));
      }

      const ascii = this.asciiHandles.get(id);
      if (ascii) {
        ascii.uniforms.uSunDir.value.copy(this.tmpVec);
        ascii.uniforms.uTime.value = ctx.elapsedSec;
        ascii.uniforms.uDpr.value = dpr;
        ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        ascii.uniforms.uCameraDistRatio.value = dist / Math.max(1, st.def.radiusKm);

        // Analytical Galilean moon eclipse shadows on Jupiter & lunar eclipse shadow on Earth
        if (id === 'jupiter') {
          const moonIds = ['io', 'europa', 'ganymede', 'callisto'] as const;
          let count = 0;
          for (const mId of moonIds) {
            const ms = this.registry.getBody(mId);
            if (!ms) continue;
            const mr = worldToCameraRelative(ms.worldPos, camPos);
            ascii.uniforms.uMoonShadowPos.value[count].set(mr.x, mr.y, mr.z, ms.def.radiusKm);
            count++;
          }
          ascii.uniforms.uMoonShadowCount.value = count;
        } else if (id === 'earth') {
          const moonSt = this.registry.getBody('moon');
          if (moonSt) {
            const mr = worldToCameraRelative(moonSt.worldPos, camPos);
            ascii.uniforms.uMoonShadowPos.value[0].set(mr.x, mr.y, mr.z, moonSt.def.radiusKm);
            ascii.uniforms.uMoonShadowCount.value = 1;
          }
        }

        // Cheap 1-line analytical Planetshine / Earthshine bounce on major moons
        if (st.def.kind === 'moon' && st.def.parentId) {
          const parentSt = this.registry.getBody(st.def.parentId);
          if (parentSt) {
            const pr = worldToCameraRelative(parentSt.worldPos, camPos);
            ascii.uniforms.uPlanetshineDir.value.set(pr.x - rel.x, pr.y - rel.y, pr.z - rel.z).normalize();
            if (st.def.parentId === 'earth') ascii.uniforms.uPlanetshineColor.value.setRGB(0.16, 0.28, 0.44);
            else if (st.def.parentId === 'jupiter') ascii.uniforms.uPlanetshineColor.value.setRGB(0.28, 0.22, 0.16);
            else if (st.def.parentId === 'saturn') ascii.uniforms.uPlanetshineColor.value.setRGB(0.26, 0.22, 0.15);
            else ascii.uniforms.uPlanetshineColor.value.setRGB(0.12, 0.16, 0.22);
          }
        }
      }

      if (id === 'earth') {
        const earthAltKm = Math.max(0, dist - EARTH_RADIUS_KM);
        const dive = computeAtmosphericDiveMix(earthAltKm);
        mesh.visible = true;
        if (ascii) {
          ascii.uniforms.uOpacity.value = 1.0;
          ascii.uniforms.uCellScale.value = dive.cellScale;
          ascii.material.transparent = false;
          ascii.material.depthWrite = true;
        }
        if (this.earthCloudsMesh && this.earthCloudsAscii) {
          this.earthCloudsMesh.rotation.y = simHours * 0.014;
          this.earthCloudsMesh.visible =
            this.atmosphereEnabled && this.layerPrefs.atmosphere && dive.cloudOpacity > 0.01;
          this.earthCloudsAscii.uniforms.uSunDir.value.copy(this.tmpVec);
          this.earthCloudsAscii.uniforms.uTime.value = ctx.elapsedSec;
          this.earthCloudsAscii.uniforms.uOpacity.value = 0.26 * dive.cloudOpacity;
        }
      }

      if (id === 'saturn' && this.saturnRingHandle && this.saturnRingMesh) {
        this.saturnRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.saturnRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.saturnRingHandle.uniforms.uSunDirLocal.value
          .copy(this.tmpVec)
          .applyQuaternion(this.tmpQuat)
          .normalize();
        if (this.saturnIceBeltMat) {
          this.saturnIceBeltMat.uniforms.uPixelRatio.value = dpr;
          const beltFade = Math.max(
            0,
            Math.min(1, 1 - (dist - st.def.radiusKm * 1.8) / (st.def.radiusKm * 14.0)),
          );
          this.saturnIceBeltMat.uniforms.uOpacity.value = beltFade * 0.72;
        }
      }

      if (id === 'uranus' && this.uranusRingHandle && this.uranusRingMesh) {
        this.uranusRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.uranusRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.uranusRingHandle.uniforms.uSunDirLocal.value
          .copy(this.tmpVec)
          .applyQuaternion(this.tmpQuat)
          .normalize();
      }

      if (id === 'neptune' && this.neptuneRingHandle && this.neptuneRingMesh) {
        this.neptuneRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.neptuneRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.neptuneRingHandle.uniforms.uSunDirLocal.value
          .copy(this.tmpVec)
          .applyQuaternion(this.tmpQuat)
          .normalize();
      }

      if (beacon) {
        beacon.position.set(rel.x, rel.y, rel.z);
        const angularScale =
          st.def.kind === 'star'
            ? 0.056
            : st.def.kind === 'exoplanet'
              ? 0.020
              : st.def.kind === 'moon'
                ? 0.012
                : 0.022;
        const size = Math.max(st.def.radiusKm * 1.35, dist * angularScale);
        beacon.scale.set(size, size, 1);
        const hideClose = st.def.kind !== 'star';
        beacon.visible =
          !(st.def.kind === 'star' && dist < st.def.radiusKm * 14) &&
          (!hideClose || dist > st.def.radiusKm * (28 - solar * 6));
      }
    }

    // Orbiting binary companions (Alpha Centauri B & Sirius B)
    for (const comp of this.binaryCompanions) {
      const pSt = this.registry.getBody(comp.primaryId);
      if (!pSt) continue;
      const pRel = worldToCameraRelative(pSt.worldPos, camPos);
      const inCone = isSphereInViewCone(
        pRel.x,
        pRel.y,
        pRel.z,
        comp.orbitRadiusKm * 1.4,
        ctx.viewCone,
      );
      comp.mesh.visible = inCone;
      if (!inCone) continue;
      const ang = ctx.elapsedSec * (Math.PI * 2 / comp.periodSec) + Math.PI;
      const sep = comp.orbitRadiusKm * comp.baryRatio;
      comp.mesh.position.set(
        pRel.x + Math.cos(ang) * sep,
        pRel.y + Math.sin(ang) * sep * 0.18,
        pRel.z + Math.sin(ang) * sep,
      );
      comp.mat.uniforms.uTime.value = ctx.elapsedSec;
      comp.coronaMat.uniforms.uTime.value = ctx.elapsedSec;
    }

    // Sub-pixel shell LOD on atmospheres (skip non-Earth shells when < 0.0018 rad)
    const atmoBaseVis = this.atmosphereEnabled && this.layerPrefs.atmosphere;
    for (const { hostId, mesh, handle } of this.atmosphereHandles) {
      const parent = mesh.parent;
      if (!parent || !parent.visible || !atmoBaseVis) {
        mesh.visible = false;
        continue;
      }
      const st = this.registry.getBody(hostId);
      if (st && hostId !== 'earth') {
        const dist = parent.position.length();
        if (computeAngularSizeRad(dist, st.def.radiusKm) < SUBPIXEL_SHELL_MIN_RAD) {
          mesh.visible = false;
          continue;
        }
      }
      mesh.visible = true;
      this.tmpVec.set(
        sunRel.x - parent.position.x,
        sunRel.y - parent.position.y,
        sunRel.z - parent.position.z,
      );
      if (this.tmpVec.lengthSq() > 1e-6) {
        handle.uniforms.uSunDir.value.copy(this.tmpVec.normalize());
      }
    }

    // Cryovolcanic plumes (Enceladus & Europa) & WASP-12b evaporating atmospheric tail
    const showPlumes = this.atmosphereEnabled || this.nebulaeEnabled;
    for (const pl of this.plumeEntries) {
      const parent = pl.pivot.parent;
      const st = this.registry.getBody(pl.hostId);
      if (!showPlumes || !parent || !parent.visible || !st) {
        pl.pivot.visible = false;
        continue;
      }
      const dist = parent.position.length();
      if (computeAngularSizeRad(dist, st.def.radiusKm) < SUBPIXEL_SHELL_MIN_RAD) {
        pl.pivot.visible = false;
        continue;
      }
      pl.pivot.visible = true;
      pl.mat.uniforms.uTime.value = ctx.elapsedSec;
      if (pl.awayFromHost) {
        this.tmpVec.set(
          parent.position.x - sunRel.x,
          parent.position.y - sunRel.y,
          parent.position.z - sunRel.z,
        ).normalize();
        pl.pivot.quaternion.setFromUnitVectors(this.tmpUp, this.tmpVec);
      }
    }

    const auroraInt = this.spaceWeatherEnabled ? this.spaceWeather.auroraIntensity : 0.34;
    for (const au of this.auroraHandles) {
      au.group.visible = this.aurorasEnabled;
      if (!this.aurorasEnabled) continue;
      const parent = au.group.parent;
      if (!parent) continue;
      this.tmpVec.set(
        sunRel.x - parent.position.x,
        sunRel.y - parent.position.y,
        sunRel.z - parent.position.z,
      );
      if (this.tmpVec.lengthSq() > 1e-6) this.tmpVec.normalize();
      for (const mat of au.mats) {
        mat.uniforms.uTime.value = ctx.elapsedSec;
        mat.uniforms.uIntensity.value = auroraInt;
        mat.uniforms.uSunDir.value.copy(this.tmpVec);
      }
    }

    for (const b of this.surfaceBeacons) {
      b.ascii.uniforms.uTime.value = ctx.elapsedSec;
    }

    this.syncAsteroids();
    for (const [id, entry] of this.asteroidMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      const rel = worldToCameraRelative(st.worldPos, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const visScale = Math.max(st.def.radiusKm, Math.min(st.def.radiusKm * 36, dist * 0.0085));
      const inCone =
        this.layerPrefs.asteroids &&
        isSphereInViewCone(rel.x, rel.y, rel.z, visScale * 2.0, ctx.viewCone);
      recordCullDecision(ctx.cullStats, inCone);
      entry.mesh.visible = inCone;
      entry.beacon.visible = inCone && dist > visScale * 18;
      if (!inCone) continue;

      entry.mesh.position.set(rel.x, rel.y, rel.z);
      entry.mesh.scale.setScalar(visScale);
      entry.mesh.rotation.set(
        st.def.axialTiltDeg * DEG2RAD,
        ctx.elapsedSec * 0.18 + st.def.radiusKm * 0.1,
        0.15,
      );

      if (entry.beacon.visible) {
        entry.beacon.position.set(rel.x, rel.y, rel.z);
        entry.beacon.scale.setScalar(Math.max(visScale * 1.8, dist * 0.012));
      }

      this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z);
      if (this.tmpVec.lengthSq() > 1e-6) {
        this.tmpVec.normalize();
      } else {
        this.tmpVec.set(0.8, 0.35, 0.45).normalize();
      }
      entry.ascii.uniforms.uSunDir.value.copy(this.tmpVec);
      entry.ascii.uniforms.uTime.value = ctx.elapsedSec;
      entry.ascii.uniforms.uCameraDistRatio.value = dist / Math.max(1.0, visScale);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.issModel?.dispose();
    this.issModel = null;
    for (const bh of this.blackHoles.values()) bh.dispose();
    this.blackHoles.clear();
    for (const d of this.disposables) d.dispose();
    for (const t of this.textures) t.dispose();
    for (const g of this.sculptedAsteroidGeos) g.dispose();
    this.atlas.dispose();
    this.disposables.length = 0;
    this.textures.length = 0;
    this.sculptedAsteroidGeos = [];
  }

  private buildBodies(): void {
    const sphereMars = new THREE.SphereGeometry(1, 96, 64);
    const sphereHi = new THREE.SphereGeometry(1, 64, 48);
    const sphereLo = new THREE.SphereGeometry(1, 32, 22);
    const jetGeo = new THREE.CylinderGeometry(1.4, 0.14, 16.0, 20, 1, true);
    const cometIonGeo = new THREE.CylinderGeometry(2.6, 0.22, 42.0, 16, 1, true);
    cometIonGeo.translate(0, 21.0, 0);
    const cometDustGeo = new THREE.CylinderGeometry(4.8, 0.35, 30.0, 16, 1, true);
    cometDustGeo.translate(0, 15.0, 0);
    this.disposables.push(sphereMars, sphereHi, sphereLo, jetGeo, cometIonGeo, cometDustGeo);

    for (const st of this.registry.getMajorBodies()) {
      const def = st.def;
      if (def.kind === 'galactic-center' || def.kind === 'nebula') continue;

      // Stellar-mass black hole (Cygnus X-1) uses the full Gargantua lensing shader + X-ray jets
      if (def.blackHoleKind) {
        const bh = createBlackHoleObject({
          kind: def.blackHoleKind,
          eventHorizonRadiusKm: def.radiusKm,
          tiltEuler: [0.22, 0.36, -0.28],
        });
        this.group.add(bh.group);
        this.blackHoles.set(def.id, bh);
        this.addBeacon(def);
        continue;
      }

      // Real 3D volumetric star spheres (boiling granulation + dual layered HDR corona + pulsar jets)
      if (def.kind === 'star') {
        const starCol = new THREE.Color(def.color);
        const coreCol = starCol.clone().multiplyScalar(def.isPulsar ? 2.6 : 2.1);
        const rimCol = def.isPulsar
          ? new THREE.Color(0.35, 0.88, 2.2)
          : starCol.clone().multiplyScalar(1.35).lerp(new THREE.Color(1.5, 0.52, 0.14), 0.38);

        const sunMat = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uHasMap: { value: 0 },
            uCoreColor: { value: coreCol },
            uRimColor: { value: rimCol },
            uTime: { value: 0 },
          },
          vertexShader: SUN_VERT,
          fragmentShader: SUN_FRAG,
        });
        this.starShaders.push(sunMat);
        if (def.id === 'sun') {
          this.loadTexAsync(PLANET_TEXTURES.sun, (tex) => {
            sunMat.uniforms.uMap.value = tex;
            sunMat.uniforms.uHasMap.value = 1;
          });
        }

        const sunMesh = new THREE.Mesh(sphereHi, sunMat);
        sunMesh.scale.setScalar(def.radiusKm);
        sunMesh.frustumCulled = false;
        this.group.add(sunMesh);
        this.bodyMeshes.set(def.id, sunMesh);

        // Inner intense corona shell + outer sweeping volumetric halo
        const coronaInnerMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: starCol.clone().multiplyScalar(1.65) },
            uGain: { value: 0.72 },
          },
          vertexShader: SUN_VERT,
          fragmentShader: CORONA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        const coronaOuterMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: rimCol.clone().multiplyScalar(1.05) },
            uGain: { value: 0.36 },
          },
          vertexShader: SUN_VERT,
          fragmentShader: CORONA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        this.coronaShaders.push(coronaInnerMat, coronaOuterMat);
        const coronaInner = new THREE.Mesh(sphereHi, coronaInnerMat);
        coronaInner.scale.setScalar(1.36);
        const coronaOuter = new THREE.Mesh(sphereHi, coronaOuterMat);
        coronaOuter.scale.setScalar(2.05);
        sunMesh.add(coronaInner, coronaOuter);

        // Crab Pulsar twin tilted relativistic polar beams
        if (def.isPulsar) {
          const jetMat = new THREE.ShaderMaterial({
            uniforms: {
              uTime: { value: 0 },
              uColor: { value: new THREE.Color(0.65, 1.55, 2.55) },
            },
            vertexShader: PULSAR_JET_VERT,
            fragmentShader: PULSAR_JET_FRAG,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          });
          this.pulsarJetShaders.push(jetMat);
          const topJet = new THREE.Mesh(jetGeo, jetMat);
          topJet.position.set(0, 8.2, 0);
          const botJet = new THREE.Mesh(jetGeo, jetMat);
          botJet.rotation.x = Math.PI;
          botJet.position.set(0, -8.2, 0);
          sunMesh.add(topJet, botJet);
          this.disposables.push(jetMat);
        }

        this.disposables.push(sunMat, coronaInnerMat, coronaOuterMat);

        // True orbiting binary companions: Alpha Centauri B & Sirius B!
        if (def.id === 'alpha-centauri' || def.id === 'sirius-a') {
          const isSirius = def.id === 'sirius-a';
          const cRadius = isSirius ? def.radiusKm * 0.16 : def.radiusKm * 0.72;
          const cCol = new THREE.Color(isSirius ? '#c2ecff' : '#ffa858');
          const cMat = new THREE.ShaderMaterial({
            uniforms: {
              uMap: { value: null },
              uHasMap: { value: 0 },
              uCoreColor: { value: cCol.clone().multiplyScalar(isSirius ? 3.2 : 1.95) },
              uRimColor: { value: cCol.clone().multiplyScalar(isSirius ? 1.85 : 1.25) },
              uTime: { value: 0 },
            },
            vertexShader: SUN_VERT,
            fragmentShader: SUN_FRAG,
          });
          const cCorMat = new THREE.ShaderMaterial({
            uniforms: {
              uTime: { value: 0 },
              uColor: { value: cCol.clone().multiplyScalar(isSirius ? 2.1 : 1.45) },
              uGain: { value: 0.72 },
            },
            vertexShader: SUN_VERT,
            fragmentShader: CORONA_FRAG,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: THREE.AdditiveBlending,
            side: THREE.BackSide,
          });
          const compMesh = new THREE.Mesh(sphereHi, cMat);
          compMesh.scale.setScalar(cRadius);
          compMesh.frustumCulled = false;
          const compCor = new THREE.Mesh(sphereHi, cCorMat);
          compCor.scale.setScalar(isSirius ? 2.1 : 1.48);
          compMesh.add(compCor);
          this.group.add(compMesh);
          this.binaryCompanions.push({
            primaryId: def.id,
            mesh: compMesh,
            mat: cMat,
            coronaMat: cCorMat,
            orbitRadiusKm: def.radiusKm * (isSirius ? 4.4 : 3.8),
            periodSec: isSirius ? 38 : 26,
            baryRatio: isSirius ? 1.0 : 0.55,
          });
          this.disposables.push(cMat, cCorMat);
        }

        this.addBeacon(def);
        continue;
      }

      if (def.kind === 'spacecraft') {
        // Full detailed procedural 3D International Space Station with golden solar arrays
        this.issModel = createIssModel(16.0);
        this.group.add(this.issModel.group);
        this.addBeacon(def);
        continue;
      }

      const isGas = GAS_WORLDS.has(def.id);
      const isEarth = def.id === 'earth';
      const isMars = def.id === 'mars';
      const isComet = def.kind === 'comet';
      const isSmallWorld =
        def.kind === 'moon' || def.kind === 'dwarf' || def.kind === 'comet' || def.kind === 'exoplanet';
      const ascii = createAsciiSurfaceMaterial({
        atlas: this.atlas.texture,
        baseColor: def.color,
        palette: getCelestialPalette(def.id),
        archetype: def.archetype,
        track: isGas ? 2 : 0,
        cellScale: 1.0,
        detectOcean: isEarth,
        isGas,
        asciiIntensity: this.asciiIntensity,
        preset: this.preset,
        transparent: false,
        depthWrite: true,
        displaceMars: isMars,
        displaceMode: isMars ? 1 : DISPLACED_CRATERED_WORLDS.has(def.id) ? 2 : 0,
        bodyFeatureId: bodyIdToFeatureId(def.id),
        shadowFill: isSmallWorld ? 0.058 : isMars ? 0.036 : 0.022,
        sssStrength: SSS_STRENGTHS[def.id] ?? 0,
        edgeWearStrength: isComet ? 0.72 : def.kind === 'dwarf' ? 0.42 : 0,
        aoStrength: isGas ? 0.22 : isEarth ? 0.35 : 0.72,
      });
      this.asciiHandles.set(def.id, ascii);

      if (def.textureKey && PLANET_TEXTURES[def.textureKey]) {
        this.loadTexAsync(PLANET_TEXTURES[def.textureKey], (tex) => {
          ascii.uniforms.uMap.value = tex;
          ascii.uniforms.uHasMap.value = 1;
        });
      }

      if (isEarth) {
        this.loadTexAsync(PLANET_TEXTURES.earthSpecular, (tex) => {
          ascii.uniforms.uSpecularMap.value = tex;
          ascii.uniforms.uHasSpecularMap.value = 1;
        });
        this.loadTexAsync(PLANET_TEXTURES.earthNight, (tex) => {
          ascii.uniforms.uNightMap.value = tex;
          ascii.uniforms.uHasNightMap.value = 1;
        });
      }

      const geo = isMars ? sphereMars : def.kind === 'moon' || def.kind === 'dwarf' || isComet ? sphereLo : sphereHi;
      const mesh = new THREE.Mesh(geo, ascii.material);
      mesh.scale.setScalar(def.radiusKm * (isEarth ? EARTH_BASE_RADIUS_SCALE : 1.0));
      mesh.rotation.z = def.axialTiltDeg * DEG2RAD;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      if (def.id === 'haumea') {
        mesh.scale.set(def.radiusKm * 1.32, def.radiusKm * 0.72, def.radiusKm * 1.02);
      }
      this.group.add(mesh);
      this.bodyMeshes.set(def.id, mesh);
      this.disposables.push(ascii.material);

      // Attach living glowing coma + dual ion/dust tails to Halley, Hale-Bopp & NEOWISE
      if (isComet) {
        const pivot = new THREE.Group();
        const ionMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color('#66d6ff') },
            uGain: { value: 0.78 },
          },
          vertexShader: COMET_TAIL_VERT,
          fragmentShader: COMET_TAIL_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const dustMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color(def.id === 'comet-neowise' ? '#ffcf7a' : '#ffe3ad') },
            uGain: { value: 0.56 },
          },
          vertexShader: COMET_TAIL_VERT,
          fragmentShader: COMET_TAIL_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const ionTail = new THREE.Mesh(cometIonGeo, ionMat);
        const dustTail = new THREE.Mesh(cometDustGeo, dustMat);
        dustTail.rotation.z = 0.22; // slight Keplerian lag curve relative to straight ion tail
        ionTail.frustumCulled = false;
        dustTail.frustumCulled = false;
        pivot.add(ionTail, dustTail);

        const comaMat = new THREE.SpriteMaterial({
          map: this.beaconTexture,
          color: new THREE.Color(def.color),
          transparent: true,
          opacity: 0.76,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
        });
        const coma = new THREE.Sprite(comaMat);
        coma.frustumCulled = false;
        this.group.add(pivot, coma);
        this.cometTailEntries.set(def.id, { pivot, ionMat, dustMat, coma });
        this.disposables.push(ionMat, dustMat, comaMat);
      }

      const atmoSpec = ATMOSPHERE_SPECS[def.id];
      if (atmoSpec) {
        const atmo = createAtmosphereMaterial(atmoSpec.color, atmoSpec.intensity, atmoSpec.power);
        const atmoMesh = new THREE.Mesh(sphereHi, atmo.material);
        atmoMesh.scale.setScalar(atmoSpec.scale);
        mesh.add(atmoMesh);
        this.atmosphereHandles.push({ hostId: def.id, mesh: atmoMesh, handle: atmo });
        this.disposables.push(atmo.material);
      }

      // Volumetric micro-phenomena: Enceladus/Europa cryovolcanic plumes & WASP-12b evaporating tail
      if (def.id === 'enceladus' || def.id === 'europa') {
        const pGeo = new THREE.CylinderGeometry(0.32, 0.05, 0.95, 14, 1, true);
        pGeo.translate(0, 0.48, 0);
        const pMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color(def.id === 'enceladus' ? '#a6ecff' : '#c4e6ff') },
            uGain: { value: 0.56 },
          },
          vertexShader: PLUME_VERT,
          fragmentShader: PLUME_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const pivot = new THREE.Group();
        const jet = new THREE.Mesh(pGeo, pMat);
        jet.position.set(0, -1.0, 0);
        jet.rotation.x = Math.PI;
        pivot.add(jet);
        mesh.add(pivot);
        this.plumeEntries.push({ hostId: def.id, pivot, mat: pMat });
        this.disposables.push(pGeo, pMat);
      } else if (def.id === 'wasp-12b') {
        const tGeo = new THREE.CylinderGeometry(1.15, 0.42, 4.2, 16, 1, true);
        tGeo.translate(0, 2.1, 0);
        const tMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: new THREE.Color('#ff843d') },
            uGain: { value: 0.65 },
          },
          vertexShader: PLUME_VERT,
          fragmentShader: PLUME_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const pivot = new THREE.Group();
        pivot.add(new THREE.Mesh(tGeo, tMat));
        mesh.add(pivot);
        this.plumeEntries.push({ hostId: def.id, pivot, mat: tMat, awayFromHost: true });
        this.disposables.push(tGeo, tMat);
      }

      if (isEarth) {
        const cloudAscii = createAsciiSurfaceMaterial({
          atlas: this.atlas.texture,
          baseColor: '#e6eff2',
          palette: getCelestialPalette('earth-clouds'),
          track: 2,
          cellScale: 1.0,
          isGas: true,
          asciiIntensity: this.asciiIntensity,
          preset: this.preset,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
          alphaMask: true,
        });
        this.loadTexAsync(PLANET_TEXTURES.earthClouds, (tex) => {
          cloudAscii.uniforms.uMap.value = tex;
          cloudAscii.uniforms.uHasMap.value = 1;
        });
        const clouds = new THREE.Mesh(sphereHi, cloudAscii.material);
        clouds.scale.setScalar(EARTH_CLOUD_RADIUS_SCALE);
        mesh.add(clouds);
        this.earthCloudsMesh = clouds;
        this.earthCloudsAscii = cloudAscii;
        this.disposables.push(cloudAscii.material);

        // North & South shimmering polar aurora curtains driven by NOAA Kp index
        this.attachAuroraCurtains(mesh, 'earth', 0.34, 0.94, 0.14, '#3dffaa', '#9b6bff', 0.85);
      }

      if (def.id === 'jupiter') {
        this.attachAuroraCurtains(mesh, 'jupiter', 0.28, 0.96, 0.11, '#58c8ff', '#a87dff', 0.55);
      }

      if (def.id === 'saturn') {
        const innerR = 1.24;
        const outerR = 2.42;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 160);
        const ringHandle = createAsciiRingMaterial(
          this.atlas.texture,
          innerR,
          outerR,
          this.preset,
          this.asciiIntensity,
          1.0,
          getCelestialPalette('saturn-ring'),
        );
        this.loadTexAsync(PLANET_TEXTURES.saturnRing, (tex) => {
          ringHandle.uniforms.uMap.value = tex;
          ringHandle.uniforms.uHasMap.value = 1;
        });
        const ring = new THREE.Mesh(ringGeo, ringHandle.material);
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        this.saturnRingHandle = ringHandle;
        this.saturnRingMesh = ring;
        this.disposables.push(ringGeo, ringHandle.material);

        // Close-up 3D ice-particle ring belt respecting Cassini & Encke gaps
        const beltCount = 2_800;
        const bPos = new Float32Array(beltCount * 3);
        const bCol = new Float32Array(beltCount * 3);
        const bSize = new Float32Array(beltCount);
        let seed = 918273;
        const rand = (): number => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        const iceCol = new THREE.Color('#f2e5c6');
        for (let i = 0; i < beltCount; i++) {
          let r = innerR + rand() * (outerR - innerR);
          const rn = (r - innerR) / (outerR - innerR);
          if (Math.abs(rn - 0.585) < 0.032) r += 0.068;
          if (Math.abs(rn - 0.848) < 0.01) r += 0.022;
          const a = rand() * Math.PI * 2;
          bPos[i * 3] = Math.cos(a) * r;
          bPos[i * 3 + 1] = (rand() - 0.5) * 0.014;
          bPos[i * 3 + 2] = Math.sin(a) * r;
          const shade = 0.62 + rand() * 0.38;
          bCol[i * 3] = iceCol.r * shade;
          bCol[i * 3 + 1] = iceCol.g * shade;
          bCol[i * 3 + 2] = iceCol.b * shade;
          bSize[i] = 2.0 + rand() * 3.8;
        }
        const bGeo = new THREE.BufferGeometry();
        bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
        bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
        bGeo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
        const bMat = new THREE.ShaderMaterial({
          uniforms: { uPixelRatio: { value: 1 }, uOpacity: { value: 0 } },
          vertexShader: RING_PARTICLE_VERT,
          fragmentShader: RING_PARTICLE_FRAG,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          depthTest: true,
        });
        const belt = new THREE.Points(bGeo, bMat);
        mesh.add(belt);
        this.saturnIceBeltMat = bMat;
        this.disposables.push(bGeo, bMat);
      }

      if (def.id === 'uranus') {
        const innerR = 1.48;
        const outerR = 1.98;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 128);
        const ringHandle = createAsciiRingMaterial(
          this.atlas.texture,
          innerR,
          outerR,
          this.preset,
          this.asciiIntensity,
          1.0,
          getCelestialPalette('uranus-ring'),
          1,
        );
        const ring = new THREE.Mesh(ringGeo, ringHandle.material);
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        this.uranusRingHandle = ringHandle;
        this.uranusRingMesh = ring;
        this.disposables.push(ringGeo, ringHandle.material);
      }

      if (def.id === 'neptune') {
        const innerR = 1.68;
        const outerR = 2.52;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 128);
        const ringHandle = createAsciiRingMaterial(
          this.atlas.texture,
          innerR,
          outerR,
          this.preset,
          this.asciiIntensity,
          1.0,
          getCelestialPalette('uranus-ring'),
          2,
        );
        const ring = new THREE.Mesh(ringGeo, ringHandle.material);
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        this.neptuneRingHandle = ringHandle;
        this.neptuneRingMesh = ring;
        this.disposables.push(ringGeo, ringHandle.material);
      }

      this.addBeacon(def);
    }

    this.rebuildPickables();
  }

  private attachAuroraCurtains(
    hostMesh: THREE.Mesh,
    hostId: string,
    ovalRadius: number,
    poleY: number,
    height: number,
    baseHex: string,
    topHex: string,
    opacity: number,
  ): void {
    const auGroup = new THREE.Group();
    const cylGeo = new THREE.CylinderGeometry(ovalRadius * 1.12, ovalRadius, height, 64, 1, true);
    const mats: THREE.ShaderMaterial[] = [];

    for (const sign of [1, -1] as const) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: this.spaceWeather.auroraIntensity },
          uOpacity: { value: opacity },
          uBaseColor: { value: new THREE.Color(baseHex) },
          uTopColor: { value: new THREE.Color(topHex) },
          uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        },
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const curtain = new THREE.Mesh(cylGeo, mat);
      curtain.position.set(0, sign * poleY, 0);
      if (sign < 0) curtain.rotation.x = Math.PI;
      curtain.renderOrder = 3;
      auGroup.add(curtain);
      mats.push(mat);
      this.disposables.push(mat);
    }

    this.disposables.push(cylGeo);
    hostMesh.add(auGroup);
    this.auroraHandles.push({ hostId, group: auGroup, mats });
  }

  private addBeacon(def: CelestialBodyState['def']): void {
    const mat = new THREE.SpriteMaterial({
      map: this.beaconTexture,
      color: new THREE.Color(def.color),
      transparent: true,
      opacity: def.kind === 'star' ? 0.90 : def.kind === 'moon' ? 0.36 : 0.65,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    this.group.add(sprite);
    this.bodyBeacons.set(def.id, sprite);
    this.disposables.push(mat);
  }

  /**
   * 8-Sector Poisson-Disk Main Asteroid Belt (2.2-3.2 AU) & Kuiper Belt (30-50 AU).
   * Generated deterministically ONCE at startup (0 runtime FPS cost) and culled sector-by-sector.
   */
  private buildPoissonBelts(): void {
    const buildBelt = (
      kind: 'main' | 'kuiper',
      innerAu: number,
      outerAu: number,
      minDistAu: number,
      maxSamples: number,
      seed: number,
      yThicknessKm: number,
      baseColor: string,
      sizeBase: number,
    ): THREE.ShaderMaterial => {
      const pts2d = sampleAnnularPoissonDisk(innerAu, outerAu, minDistAu, maxSamples, seed);
      const secPos: number[][] = Array.from({ length: BELT_SECTORS }, () => []);
      const secCol: number[][] = Array.from({ length: BELT_SECTORS }, () => []);
      const secSize: number[][] = Array.from({ length: BELT_SECTORS }, () => []);
      const c = new THREE.Color(baseColor);

      for (let i = 0; i < pts2d.length; i++) {
        const px = pts2d[i].x * KM_PER_AU;
        const pz = pts2d[i].y * KM_PER_AU;
        const hSeed = Math.sin(i * 127.1 + seed * 0.1) * 43758.5453;
        const frac = hSeed - Math.floor(hSeed);
        const py = (frac - 0.5) * yThicknessKm;
        const ang = ((Math.atan2(pz, px) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const sIdx = Math.min(BELT_SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * BELT_SECTORS));
        const shade = 0.58 + 0.65 * Math.abs(Math.sin(i * 19.3));
        secPos[sIdx].push(px, py, pz);
        secCol[sIdx].push(c.r * shade, c.g * shade, c.b * shade);
        secSize[sIdx].push(sizeBase * (0.65 + frac * 0.9));
      }

      const mat = new THREE.ShaderMaterial({
        uniforms: { uPixelRatio: { value: 1 }, uOpacity: { value: 0.55 } },
        vertexShader: BELT_VERT,
        fragmentShader: BELT_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      this.disposables.push(mat);

      for (let s = 0; s < BELT_SECTORS; s++) {
        const count = secSize[s].length;
        if (count === 0) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(secPos[s], 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(secCol[s], 3));
        geo.setAttribute('aSize', new THREE.Float32BufferAttribute(secSize[s], 1));
        geo.computeBoundingSphere();
        geo.setDrawRange(0, Math.max(8, Math.floor(count * this.milkyWayDensity)));
        const points = new THREE.Points(geo, mat);
        points.frustumCulled = false;
        this.beltGroup.add(points);
        this.disposables.push(geo);
        const bs = geo.boundingSphere!;
        this.beltSectors.push({
          points,
          geo,
          totalCount: count,
          centroidLocal: bs.center.clone(),
          radiusKm: Math.max(KM_PER_AU * 0.4, bs.radius),
          kind,
        });
      }
      return mat;
    };

    this.mainBeltMat = buildBelt('main', 2.2, 3.2, 0.085, 1_400, 2232, 3.5e7, '#c4b8a8', 3.4);
    this.kuiperBeltMat = buildBelt('kuiper', 30.0, 50.0, 1.85, 1_100, 3050, 8.5e8, '#90b4d6', 3.8);
  }

  private buildPlanetaryOrbits(): void {
    const nowMs = Date.now();
    const samples = 144;

    for (const [id, spec] of Object.entries(ORBIT_PERIOD_DAYS)) {
      const st = this.registry.getBody(id);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= samples; i++) {
        const d = new Date(nowMs + (i / samples) * spec.periodDays * MS_PER_DAY);
        const v = HelioVector(spec.body, d);
        pts.push(new THREE.Vector3(v.x * KM_PER_AU, v.z * KM_PER_AU, -v.y * KM_PER_AU));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(st?.def.orbitColor ?? '#3b4659'),
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      });
      this.planetOrbitMats.push(mat);
      this.orbitGroup.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private buildDwarfOrbits(): void {
    const samples = 128;
    for (const spec of DWARF_PLANET_ORBITS) {
      const st = this.registry.getBody(spec.id);
      const pts: THREE.Vector3[] = [];
      const incl = spec.inclinationDeg * DEG2RAD;
      const e = spec.eccentricity;
      for (let i = 0; i <= samples; i++) {
        const E = (i / samples) * Math.PI * 2;
        const x = spec.semiMajorKm * (Math.cos(E) - e);
        const z = spec.semiMajorKm * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
        pts.push(new THREE.Vector3(x, z * Math.sin(incl), z * Math.cos(incl)));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(st?.def.orbitColor ?? '#545b68'),
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      });
      this.dwarfOrbitMats.push(mat);
      this.orbitGroup.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private buildCometOrbits(): void {
    const samples = 128;
    for (const spec of COMET_ORBITS) {
      const st = this.registry.getBody(spec.id);
      const pts: THREE.Vector3[] = [];
      const incl = spec.inclinationDeg * DEG2RAD;
      const e = spec.eccentricity;
      for (let i = 0; i <= samples; i++) {
        const E = (i / samples) * Math.PI * 2;
        const x = spec.semiMajorKm * (Math.cos(E) - e);
        const z = spec.semiMajorKm * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
        pts.push(new THREE.Vector3(x, z * Math.sin(incl), z * Math.cos(incl)));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(st?.def.orbitColor ?? '#4d8299'),
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      });
      this.cometOrbitMats.push(mat);
      this.orbitGroup.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private buildExoplanetOrbitRings(): void {
    for (const exo of EXOPLANET_ORBITS) {
      const st = this.registry.getBody(exo.id);
      let entry = this.parentOrbitGroups.get(exo.hostId);
      if (!entry) {
        const g = new THREE.Group();
        entry = { group: g, mats: [] };
        this.parentOrbitGroups.set(exo.hostId, entry);
        this.group.add(g);
      }
      const pts: THREE.Vector3[] = [];
      const incl = exo.inclinationDeg * DEG2RAD;
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * exo.orbitRadiusKm,
            Math.sin(a) * Math.sin(incl) * exo.orbitRadiusKm,
            Math.sin(a) * Math.cos(incl) * exo.orbitRadiusKm,
          ),
        );
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(st?.def.orbitColor ?? '#5b7294'),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      entry.mats.push(mat);
      entry.group.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private buildMoonOrbitRings(): void {
    const ensureParentGroup = (parentId: string): { group: THREE.Group; mats: THREE.LineBasicMaterial[] } => {
      let entry = this.parentOrbitGroups.get(parentId);
      if (!entry) {
        const g = new THREE.Group();
        entry = { group: g, mats: [] };
        this.parentOrbitGroups.set(parentId, entry);
        this.group.add(g);
      }
      return entry;
    };

    const earthEntry = ensureParentGroup('earth');
    const moonPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const incl = 5.14 * DEG2RAD;
      moonPts.push(
        new THREE.Vector3(
          Math.cos(a) * 384_400,
          Math.sin(a) * Math.sin(incl) * 384_400,
          Math.sin(a) * Math.cos(incl) * 384_400,
        ),
      );
    }
    const mGeo = new THREE.BufferGeometry().setFromPoints(moonPts);
    const mMat = new THREE.LineBasicMaterial({
      color: 0x565d6a,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    });
    earthEntry.mats.push(mMat);
    earthEntry.group.add(new THREE.Line(mGeo, mMat));
    this.disposables.push(mGeo, mMat);

    for (const moon of MAJOR_MOON_ORBITS) {
      const st = this.registry.getBody(moon.id);
      const entry = ensureParentGroup(moon.parentId);
      const pts: THREE.Vector3[] = [];
      const incl = moon.inclinationDeg * DEG2RAD;
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * moon.semiMajorKm,
            Math.sin(a) * Math.sin(incl) * moon.semiMajorKm,
            Math.sin(a) * Math.cos(incl) * moon.semiMajorKm,
          ),
        );
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(st?.def.orbitColor ?? '#5b564a'),
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      });
      entry.mats.push(mat);
      entry.group.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private async loadSculptedModels(): Promise<void> {
    for (const url of SCULPTED_ASTEROID_URLS) {
      try {
        const gltf = await this.gltfLoader.loadAsync(url);
        if (this.disposed) return;
        const geo = extractFirstGeometry(gltf.scene);
        if (geo) this.sculptedAsteroidGeos.push(geo);
      } catch {
        // Keep Octahedron fallback cleanly if offline
      }
    }

    if (this.sculptedAsteroidGeos.length > 0 && !this.disposed) {
      let i = 0;
      for (const entry of this.asteroidMeshes.values()) {
        entry.mesh.geometry = this.sculptedAsteroidGeos[i % this.sculptedAsteroidGeos.length];
        entry.mesh.frustumCulled = false;
        i++;
      }
      // Sculpt icy comet nuclei with Sculta GLBs too
      let ci = 0;
      for (const id of this.cometTailEntries.keys()) {
        const mesh = this.bodyMeshes.get(id);
        if (mesh) {
          mesh.geometry = this.sculptedAsteroidGeos[ci % this.sculptedAsteroidGeos.length];
          mesh.frustumCulled = false;
        }
        ci++;
      }
    }

    try {
      const gltf = await this.gltfLoader.loadAsync(SURFACE_BEACON_URL);
      if (this.disposed) return;
      for (const hostId of ['moon', 'mars'] as const) {
        const hostMesh = this.bodyMeshes.get(hostId);
        if (!hostMesh) continue;
        const ascii = createAsciiSurfaceMaterial({
          atlas: this.atlas.texture,
          baseColor: '#d4b26a',
          palette: getCelestialPalette('beacon'),
          archetype: 'rocky-cratered',
          asciiIntensity: this.asciiIntensity,
          preset: this.preset,
        });
        const beaconGroup = gltf.scene.clone(true);
        beaconGroup.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.material = ascii.material;
            child.frustumCulled = false;
          }
        });
        beaconGroup.position.set(0, 1.0, 0);
        beaconGroup.scale.setScalar(0.032);
        hostMesh.add(beaconGroup);
        this.surfaceBeacons.push({ hostId, group: beaconGroup, ascii });
        this.disposables.push(ascii.material);
      }
    } catch {
      // Optional landing landmark gracefully skipped offline
    }
  }

  private syncAsteroids(): void {
    const list = this.registry.getAsteroids();
    const sig = list.map((a) => a.def.id).join('|');
    if (sig === this.asteroidSignature) return;
    this.asteroidSignature = sig;

    for (const entry of this.asteroidMeshes.values()) {
      this.asteroidGroup.remove(entry.mesh);
      this.asteroidGroup.remove(entry.beacon);
      entry.ascii.material.dispose();
      entry.beacon.material.dispose();
    }
    this.asteroidMeshes.clear();

    const fallbackGeo = new THREE.OctahedronGeometry(1, 2);
    this.disposables.push(fallbackGeo);
    let idx = 0;
    for (const neo of list) {
      const ascii = createAsciiSurfaceMaterial({
        atlas: this.atlas.texture,
        baseColor: neo.meta?.hazardous ? '#c46c56' : '#96a3b5',
        palette: getCelestialPalette(neo.meta?.hazardous ? 'asteroid-hazardous' : 'asteroid'),
        archetype: 'rocky-cratered',
        track: 0,
        cellScale: 1.0,
        asciiIntensity: this.asciiIntensity,
        preset: this.preset,
        depthWrite: true,
        edgeWearStrength: 0.88,
        aoStrength: 0.82,
      });
      const geo =
        this.sculptedAsteroidGeos.length > 0
          ? this.sculptedAsteroidGeos[idx % this.sculptedAsteroidGeos.length]
          : fallbackGeo;
      const mesh = new THREE.Mesh(geo, ascii.material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      const beaconMat = new THREE.SpriteMaterial({
        map: this.beaconTexture,
        color: new THREE.Color(neo.meta?.hazardous ? '#ff8a6b' : '#9ee0ff'),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      const beacon = new THREE.Sprite(beaconMat);
      beacon.frustumCulled = false;
      this.asteroidGroup.add(mesh, beacon);
      this.asteroidMeshes.set(neo.def.id, { mesh, ascii, beacon });
      this.disposables.push(ascii.material, beaconMat);
      idx++;
    }
    this.rebuildPickables();
  }

  private rebuildPickables(): void {
    const next: PickableEntry[] = [];
    for (const [id, bh] of this.blackHoles) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      next.push({
        id,
        name: st.def.name,
        object: bh.pickMesh,
        getWorldPos: () => this.registry.getBody(id)?.worldPos ?? { x: 0, y: 0, z: 0 },
        radiusKm: st.def.radiusKm,
        screenFallbackPx: 28,
      });
    }
    if (this.issModel) {
      const issSt = this.registry.getBody('iss');
      if (issSt) {
        next.push({
          id: 'iss',
          name: issSt.def.name,
          object: this.issModel.pickMesh,
          getWorldPos: () => this.registry.getBody('iss')?.worldPos ?? { x: 0, y: 0, z: 0 },
          radiusKm: 18,
          screenFallbackPx: 22,
        });
      }
    }
    for (const [id, mesh] of this.bodyMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      next.push({
        id,
        name: st.def.name,
        object: mesh,
        getWorldPos: () => this.registry.getBody(id)?.worldPos ?? { x: 0, y: 0, z: 0 },
        radiusKm: st.def.radiusKm,
        screenFallbackPx: id === 'iss' ? 18 : st.def.kind === 'moon' || st.def.kind === 'dwarf' ? 20 : 26,
      });
    }
    for (const [id, entry] of this.asteroidMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      next.push({
        id,
        name: st.def.name,
        object: entry.mesh,
        getWorldPos: () => this.registry.getBody(id)?.worldPos ?? { x: 0, y: 0, z: 0 },
        radiusKm: st.def.radiusKm,
        screenFallbackPx: 16,
      });
    }
    this.pickables = next;
  }

  private loadTexAsync(url: string, onReady: (tex: THREE.Texture) => void): void {
    this.texLoader.load(
      url,
      (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        this.textures.push(tex);
        onReady(tex);
      },
      undefined,
      () => {
        // Keep physical/procedural fallback cleanly if offline
      },
    );
  }
}
