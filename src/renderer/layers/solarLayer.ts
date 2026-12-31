/**
 * Living Solar, Dwarf, Moon, Exoplanet, Star & Sculta GLB Layer (100% Universal ASCII):
 *  - Boiling HDR ASCII Sun + 6 iconic real stars with soft corona driving selective Bloom.
 *  - Base Earth sphere stays ALWAYS opaque (`depthWrite: true, visible: true`) at radius 1.0
 *    to cover ±85.05°..±90° polar caps and occlude stars/nebulae at every altitude 18 km..∞.
 *  - All 8 planets, 5 dwarf planets, 11 major moons, and 8 confirmed exoplanets wear
 *    procedural-relief 3-track AsciiSurfaceMaterial + strictly sunlit Fresnel atmosphere halos.
 *  - Saturn high-contrast ASCII rings + close-up 3D ASCII Ice Ring Particle Belt + Uranus rings.
 *  - Sculpted watertight Sculta `.glb` assets mounted via GLTFLoader (`asteroid-*.glb` for NASA NEOs
 *    and `surface-beacon.glb` landmarks on Moon & Mars), with graceful procedural fallbacks.
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Body, HelioVector } from 'astronomy-engine';
import {
  DWARF_PLANET_ORBITS,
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
import type { LayerPreferences, VisualPreset } from '../../core/preferences';
import { EARTH_RADIUS_KM, KM_PER_AU, worldToCameraRelative } from '../../core/universeScale';
import {
  createAsciiRingMaterial,
  createAsciiSurfaceMaterial,
  createAtmosphereMaterial,
  getPresetAsciiTuning,
  type AsciiRingHandle,
  type AsciiSurfaceHandle,
  type AtmosphereHandle,
} from '../ascii/asciiSurfaceMaterial';
import {
  createCelestialGlyphSpriteSheet,
  STAR_GLYPH_COUNT,
  type CelestialGlyphSpriteHandle,
} from '../ascii/celestialGlyphSprites';
import { getCelestialPalette } from '../ascii/celestialPalette';
import {
  createGlyphAtlas,
  getResponsiveCellSizeCss,
  type GlyphAtlasHandle,
} from '../ascii/glyphAtlas';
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
  venus: { color: '#bfa271', scale: 1.06, intensity: 0.62, power: 3.2 },
  earth: { color: '#569bc2', scale: EARTH_ATMO_RADIUS_SCALE, intensity: 0.78, power: 3.0 },
  mars: { color: '#b56347', scale: 1.045, intensity: 0.48, power: 3.5 },
  jupiter: { color: '#b39574', scale: 1.05, intensity: 0.48, power: 3.3 },
  saturn: { color: '#bda77b', scale: 1.048, intensity: 0.44, power: 3.4 },
  uranus: { color: '#6cb3c7', scale: 1.058, intensity: 0.58, power: 3.1 },
  neptune: { color: '#567bc2', scale: 1.058, intensity: 0.64, power: 3.0 },
  titan: { color: '#c2904a', scale: 1.055, intensity: 0.56, power: 3.2 },
  'proxima-b': { color: '#b56e52', scale: 1.05, intensity: 0.48, power: 3.3 },
  'trappist-1e': { color: '#569ec2', scale: 1.055, intensity: 0.64, power: 3.1 },
  'kepler-186f': { color: '#b35c49', scale: 1.05, intensity: 0.52, power: 3.2 },
  'kepler-452b': { color: '#5da696', scale: 1.055, intensity: 0.62, power: 3.1 },
  '55-cancri-e': { color: '#d9632b', scale: 1.055, intensity: 0.66, power: 3.0 },
  'hd-189733-b': { color: '#3f78db', scale: 1.055, intensity: 0.68, power: 3.0 },
  'k2-18-b': { color: '#4c9eb8', scale: 1.058, intensity: 0.66, power: 3.1 },
  '51-pegasi-b': { color: '#c98e4e', scale: 1.052, intensity: 0.56, power: 3.2 },
};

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

void main() {
  vUv = uv;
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

uniform sampler2D uAtlas;
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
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
float sampleTrack2(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 uv = vec2((col + clamp(cellUv.x, 0.04, 0.96)) / 16.0, (2.0 + clamp(1.0 - cellUv.y, 0.04, 0.96)) / 3.0);
  return texture2D(uAtlas, uv).r;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  vec2 uv1 = vec2(fract(vUv.x + uTime * 0.008), vUv.y);
  vec2 uv2 = vec2(fract(vUv.x - uTime * 0.005), clamp(vUv.y + sin(uTime * 0.1 + vUv.x * 6.283) * 0.015, 0.0, 1.0));
  vec3 base = uHasMap > 0.5 ? (texture2D(uMap, uv1).rgb * 0.65 + texture2D(uMap, uv2).rgb * 0.35) : uCoreColor;

  float plasma = noise(vUv * 18.0 + vec2(uTime * 0.22, -uTime * 0.14))
    * 0.6 + noise(vUv * 38.0 - vec2(uTime * 0.16, uTime * 0.28)) * 0.4;

  vec3 photoCol = mix(uRimColor, uCoreColor, smoothstep(0.1, 0.82, ndv)) * (0.78 + 0.46 * plasma);
  photoCol = mix(photoCol, base * 1.9, 0.38);

  // Unified boiling ASCII chromosphere
  vec2 cellSizePx = max(vec2(3.5, 5.5), uCellSizeCss * uDpr);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);
  float lum = clamp(0.28 + 0.55 * plasma + 0.28 * ndv, 0.0, 1.0);
  float glyph = smoothstep(0.14, 0.72, sampleTrack2(lum, cellLocal));
  vec3 darkEmber = uRimColor * 0.18;
  vec3 asciiCol = mix(darkEmber, photoCol * 1.08, glyph);

  gl_FragColor = vec4(mix(photoCol, asciiCol, uAsciiIntensity), 1.0);
  #include <logdepthbuf_fragment>
}
`;

const CORONA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform vec3 uColor;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float pulse = 0.92 + 0.08 * sin(uTime * 0.75);
  float alpha = pow(facing, 2.75) * 0.78 * pulse;
  gl_FragColor = vec4(uColor * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

const RING_PARTICLE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
attribute float aGlyph;
uniform float uPixelRatio;
varying float vGlyph;
varying vec3 vColor;

void main() {
  vColor = color;
  vGlyph = aGlyph;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1000.0, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (1.8e5 / (dist + 6.0e4)), 2.5, 11.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const RING_PARTICLE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uSpriteSheet;
uniform float uOpacity;
varying float vGlyph;
varying vec3 vColor;

void main() {
  float col = clamp(floor(vGlyph), 0.0, ${(STAR_GLYPH_COUNT - 1).toFixed(1)});
  vec2 uv = vec2((col + clamp(gl_PointCoord.x, 0.05, 0.95)) / ${STAR_GLYPH_COUNT.toFixed(1)}, clamp(1.0 - gl_PointCoord.y, 0.05, 0.95));
  float g = smoothstep(0.16, 0.76, texture2D(uSpriteSheet, uv).r);
  float alpha = g * uOpacity;
  if (alpha < 0.04) discard;
  gl_FragColor = vec4(vColor, alpha);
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
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.65, 'rgba(200,220,255,0.14)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function extractFirstGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null;
  root.traverse((child) => {
    if (!found && child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
      const geo = child.geometry.clone();
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      // Normalize so radius fits unit sphere (~1.0)
      if (geo.boundingSphere && geo.boundingSphere.radius > 1e-4) {
        const s = 1.0 / geo.boundingSphere.radius;
        geo.scale(s, s, s);
      }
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
  private readonly spriteSheet: CelestialGlyphSpriteHandle;
  private readonly beaconTexture: THREE.CanvasTexture;
  private readonly textures: THREE.Texture[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly bodyMeshes = new Map<string, THREE.Mesh>();
  private readonly bodyBeacons = new Map<string, THREE.Sprite>();
  private readonly asciiHandles = new Map<string, AsciiSurfaceHandle>();
  private readonly starShaders: THREE.ShaderMaterial[] = [];
  private readonly coronaShaders: THREE.ShaderMaterial[] = [];
  private readonly atmosphereHandles: Array<{ mesh: THREE.Mesh; handle: AtmosphereHandle }> = [];
  private readonly orbitGroup = new THREE.Group();
  private readonly orbitMats: THREE.LineBasicMaterial[] = [];
  private readonly parentOrbitGroups = new Map<string, THREE.Group>();
  private readonly asteroidGroup = new THREE.Group();
  private readonly asteroidMeshes = new Map<string, { mesh: THREE.Mesh; ascii: AsciiSurfaceHandle }>();
  private readonly surfaceBeacons: Array<{ hostId: string; group: THREE.Group; ascii: AsciiSurfaceHandle }> = [];

  private sculptedAsteroidGeos: THREE.BufferGeometry[] = [];
  private earthCloudsMesh: THREE.Mesh | null = null;
  private earthCloudsAscii: AsciiSurfaceHandle | null = null;
  private saturnRingHandle: AsciiRingHandle | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;
  private saturnIceBeltMat: THREE.ShaderMaterial | null = null;
  private uranusRingHandle: AsciiRingHandle | null = null;
  private uranusRingMesh: THREE.Mesh | null = null;

  private preset: VisualPreset;
  private asciiIntensity: number;
  private layerPrefs: LayerPreferences;
  private pickables: PickableEntry[] = [];
  private asteroidSignature = '';
  private externalSatellitesActive = false;
  private disposed = false;

  private readonly tmpVec = new THREE.Vector3();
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
    this.spriteSheet = createCelestialGlyphSpriteSheet();
    this.beaconTexture = createBeaconTexture();
    this.textures.push(this.beaconTexture);

    this.group.add(this.orbitGroup, this.asteroidGroup);

    this.buildBodies();
    this.buildPlanetaryOrbits();
    this.buildDwarfOrbits();
    this.buildMoonOrbitRings();
    this.syncAsteroids();
    this.setLayers(initialLayers);
    void this.loadSculptedModels();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.orbitGroup.visible = layers.orbits;
    for (const grp of this.parentOrbitGroups.values()) {
      grp.visible = layers.orbits;
    }
    this.asteroidGroup.visible = layers.asteroids;
    for (const { mesh } of this.atmosphereHandles) {
      mesh.visible = layers.atmosphere;
    }
  }

  public setExternalSatellitesActive(active: boolean): void {
    this.externalSatellitesActive = active;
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
    for (const mat of this.starShaders) {
      mat.uniforms.uAsciiIntensity.value = this.asciiIntensity;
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

    this.orbitGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    const orbitOpacityBase = this.layerPrefs.orbits ? Math.max(0.05, 0.34 * (1 - galaxy * 0.85)) : 0;
    for (const mat of this.orbitMats) {
      mat.opacity = orbitOpacityBase;
    }

    for (const [parentId, grp] of this.parentOrbitGroups) {
      const pState = this.registry.getBody(parentId);
      if (!pState) continue;
      const pRel = worldToCameraRelative(pState.worldPos, camPos);
      grp.position.set(pRel.x, pRel.y, pRel.z);
    }

    for (const mat of this.starShaders) {
      mat.uniforms.uTime.value = ctx.elapsedSec;
      mat.uniforms.uDpr.value = dpr;
      mat.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
    }
    for (const mat of this.coronaShaders) {
      mat.uniforms.uTime.value = ctx.elapsedSec;
    }

    const simHours = ctx.simDate.getTime() / 3_600_000;
    for (const [id, mesh] of this.bodyMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      if (id === 'iss') mesh.visible = this.layerPrefs.satellites && !this.externalSatellitesActive;

      const rel = worldToCameraRelative(st.worldPos, camPos);
      mesh.position.set(rel.x, rel.y, rel.z);
      const dist = Math.hypot(rel.x, rel.y, rel.z);

      if (st.def.rotationPeriodHours !== 0 && st.def.kind !== 'spacecraft') {
        mesh.rotation.y = ((simHours / st.def.rotationPeriodHours) * Math.PI * 2) % (Math.PI * 2);
      }

      this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z);
      if (this.tmpVec.lengthSq() > 1e-6) {
        this.tmpVec.normalize();
      } else {
        this.tmpVec.set(1, 0.2, 0.4).normalize();
      }

      const ascii = this.asciiHandles.get(id);
      if (ascii) {
        ascii.uniforms.uSunDir.value.copy(this.tmpVec);
        ascii.uniforms.uTime.value = ctx.elapsedSec;
        ascii.uniforms.uDpr.value = dpr;
        ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        ascii.uniforms.uCameraDistRatio.value = dist / Math.max(1, st.def.radiusKm);
      }

      if (id === 'earth') {
        const earthAltKm = Math.max(0, dist - EARTH_RADIUS_KM);
        const dive = computeAtmosphericDiveMix(earthAltKm);
        // PERMANENT FIX: Base Earth sphere stays ALWAYS opaque and visible (covers poles & occludes stars/nebulae!)
        mesh.visible = true;
        if (ascii) {
          ascii.uniforms.uOpacity.value = 1.0;
          ascii.uniforms.uCellScale.value = dive.cellScale;
          ascii.material.transparent = false;
          ascii.material.depthWrite = true;
        }
        if (this.earthCloudsMesh && this.earthCloudsAscii) {
          this.earthCloudsMesh.rotation.y = simHours * 0.014;
          this.earthCloudsMesh.visible = dive.cloudOpacity > 0.01;
          this.earthCloudsAscii.uniforms.uSunDir.value.copy(this.tmpVec);
          this.earthCloudsAscii.uniforms.uTime.value = ctx.elapsedSec;
          this.earthCloudsAscii.uniforms.uDpr.value = dpr;
          this.earthCloudsAscii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
          this.earthCloudsAscii.uniforms.uOpacity.value = 0.28 * dive.cloudOpacity;
          this.earthCloudsAscii.uniforms.uCameraDistRatio.value = dist / Math.max(1, st.def.radiusKm);
        }
      }

      if (id === 'saturn' && this.saturnRingHandle && this.saturnRingMesh) {
        this.saturnRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.saturnRingHandle.uniforms.uDpr.value = dpr;
        this.saturnRingHandle.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        this.saturnRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.saturnRingHandle.uniforms.uSunDirLocal.value.copy(this.tmpVec).applyQuaternion(this.tmpQuat).normalize();
        if (this.saturnIceBeltMat) {
          this.saturnIceBeltMat.uniforms.uPixelRatio.value = dpr;
          const beltFade = Math.max(0, Math.min(1, 1 - (dist - st.def.radiusKm * 1.8) / (st.def.radiusKm * 12.0)));
          this.saturnIceBeltMat.uniforms.uOpacity.value = beltFade * (0.28 + 0.56 * this.asciiIntensity);
        }
      }

      if (id === 'uranus' && this.uranusRingHandle && this.uranusRingMesh) {
        this.uranusRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.uranusRingHandle.uniforms.uDpr.value = dpr;
        this.uranusRingHandle.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        this.uranusRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.uranusRingHandle.uniforms.uSunDirLocal.value.copy(this.tmpVec).applyQuaternion(this.tmpQuat).normalize();
      }

      const beacon = this.bodyBeacons.get(id);
      if (beacon) {
        beacon.position.set(rel.x, rel.y, rel.z);
        const angularScale = st.def.kind === 'star' ? 0.056 : st.def.kind === 'exoplanet' ? 0.022 : st.def.kind === 'moon' ? 0.015 : 0.024;
        const size = Math.max(st.def.radiusKm * 1.4, dist * angularScale);
        beacon.scale.set(size, size, 1);
        const hideClose = st.def.kind !== 'star';
        beacon.visible =
          !(id === 'iss' && (!this.layerPrefs.satellites || this.externalSatellitesActive)) &&
          !(st.def.kind === 'star' && dist < st.def.radiusKm * 14) &&
          (!hideClose || dist > st.def.radiusKm * (26 - solar * 6));
      }
    }

    for (const { mesh, handle } of this.atmosphereHandles) {
      const parent = mesh.parent;
      if (!parent) continue;
      this.tmpVec.set(sunRel.x - parent.position.x, sunRel.y - parent.position.y, sunRel.z - parent.position.z);
      if (this.tmpVec.lengthSq() > 1e-6) handle.uniforms.uSunDir.value.copy(this.tmpVec.normalize());
    }

    for (const b of this.surfaceBeacons) {
      b.ascii.uniforms.uTime.value = ctx.elapsedSec;
      b.ascii.uniforms.uDpr.value = dpr;
      b.ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
    }

    this.syncAsteroids();
    for (const [id, entry] of this.asteroidMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      const rel = worldToCameraRelative(st.worldPos, camPos);
      entry.mesh.position.set(rel.x, rel.y, rel.z);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const visScale = Math.max(st.def.radiusKm, dist * 0.0055);
      entry.mesh.scale.setScalar(visScale);
      entry.mesh.rotation.y = ctx.elapsedSec * 0.25 + st.def.radiusKm;

      this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z).normalize();
      entry.ascii.uniforms.uSunDir.value.copy(this.tmpVec);
      entry.ascii.uniforms.uTime.value = ctx.elapsedSec;
      entry.ascii.uniforms.uDpr.value = dpr;
      entry.ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
      entry.ascii.uniforms.uCameraDistRatio.value = dist / Math.max(0.05, visScale);
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    for (const t of this.textures) t.dispose();
    for (const g of this.sculptedAsteroidGeos) g.dispose();
    this.atlas.dispose();
    this.spriteSheet.dispose();
    this.disposables.length = 0;
    this.textures.length = 0;
    this.sculptedAsteroidGeos = [];
  }

  private buildBodies(): void {
    const sphereHi = new THREE.SphereGeometry(1, 56, 42);
    const sphereLo = new THREE.SphereGeometry(1, 24, 18);
    this.disposables.push(sphereHi, sphereLo);

    for (const st of this.registry.getMajorBodies()) {
      const def = st.def;
      if (def.kind === 'galactic-center' || def.kind === 'nebula') continue;

      if (def.kind === 'star') {
        const starCol = new THREE.Color(def.color);
        const coreCol = starCol.clone().multiplyScalar(1.9);
        const rimCol = starCol.clone().multiplyScalar(1.25).lerp(new THREE.Color(1.4, 0.55, 0.18), 0.35);

        const sunMat = new THREE.ShaderMaterial({
          uniforms: {
            uAtlas: { value: this.atlas.texture },
            uMap: { value: null },
            uHasMap: { value: 0 },
            uCoreColor: { value: coreCol },
            uRimColor: { value: rimCol },
            uTime: { value: 0 },
            uAsciiIntensity: { value: this.asciiIntensity },
            uDpr: { value: 1 },
            uCellSizeCss: { value: new THREE.Vector2(5.5, 8.5) },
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
        this.group.add(sunMesh);
        this.bodyMeshes.set(def.id, sunMesh);

        const coronaMat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uColor: { value: starCol.clone().multiplyScalar(1.45) },
          },
          vertexShader: SUN_VERT,
          fragmentShader: CORONA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        this.coronaShaders.push(coronaMat);
        const coronaMesh = new THREE.Mesh(sphereHi, coronaMat);
        coronaMesh.scale.setScalar(1.42);
        sunMesh.add(coronaMesh);

        this.disposables.push(sunMat, coronaMat);
        this.addBeacon(def);
        continue;
      }

      if (def.kind === 'spacecraft') {
        const issMat = new THREE.MeshBasicMaterial({ color: 0xaeeeff });
        const issMesh = new THREE.Mesh(sphereLo, issMat);
        issMesh.scale.setScalar(1.8);
        this.group.add(issMesh);
        this.bodyMeshes.set(def.id, issMesh);
        this.disposables.push(issMat);
        this.addBeacon(def);
        continue;
      }

      const isGas = GAS_WORLDS.has(def.id);
      const isEarth = def.id === 'earth';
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

      const geo = def.kind === 'moon' || def.kind === 'dwarf' ? sphereLo : sphereHi;
      const mesh = new THREE.Mesh(geo, ascii.material);
      mesh.scale.setScalar(def.radiusKm * (isEarth ? EARTH_BASE_RADIUS_SCALE : 1.0));
      mesh.rotation.z = def.axialTiltDeg * DEG2RAD;
      mesh.renderOrder = 1;
      // Haumea is famously ellipsoid
      if (def.id === 'haumea') {
        mesh.scale.set(def.radiusKm * 1.32, def.radiusKm * 0.72, def.radiusKm * 1.02);
      }
      this.group.add(mesh);
      this.bodyMeshes.set(def.id, mesh);
      this.disposables.push(ascii.material);

      const atmoSpec = ATMOSPHERE_SPECS[def.id];
      if (atmoSpec) {
        const atmo = createAtmosphereMaterial(atmoSpec.color, atmoSpec.intensity, atmoSpec.power);
        const atmoMesh = new THREE.Mesh(sphereHi, atmo.material);
        atmoMesh.scale.setScalar(atmoSpec.scale);
        mesh.add(atmoMesh);
        this.atmosphereHandles.push({ mesh: atmoMesh, handle: atmo });
        this.disposables.push(atmo.material);
      }

      if (isEarth) {
        const cloudAscii = createAsciiSurfaceMaterial({
          atlas: this.atlas.texture,
          baseColor: '#e6eff2',
          palette: getCelestialPalette('earth-clouds'),
          track: 2,
          cellScale: 1.0,
          isGas: true,
          asciiIntensity: this.asciiIntensity * 0.72,
          preset: this.preset,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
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
      }

      if (def.id === 'saturn') {
        const innerR = 1.24;
        const outerR = 2.42;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 128);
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

        // Close-up 3D ASCII ice-particle ring belt
        const beltCount = 1_800;
        const bPos = new Float32Array(beltCount * 3);
        const bCol = new Float32Array(beltCount * 3);
        const bSize = new Float32Array(beltCount);
        const bGlyph = new Float32Array(beltCount);
        let seed = 918273;
        const rand = (): number => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        const iceCol = new THREE.Color('#f0e2c0');
        for (let i = 0; i < beltCount; i++) {
          let r = innerR + rand() * (outerR - innerR);
          // Respect Cassini Division
          const rn = (r - innerR) / (outerR - innerR);
          if (Math.abs(rn - 0.58) < 0.03) r += 0.06;
          const a = rand() * Math.PI * 2;
          bPos[i * 3] = Math.cos(a) * r;
          bPos[i * 3 + 1] = (rand() - 0.5) * 0.018;
          bPos[i * 3 + 2] = Math.sin(a) * r;
          const shade = 0.65 + rand() * 0.35;
          bCol[i * 3] = iceCol.r * shade;
          bCol[i * 3 + 1] = iceCol.g * shade;
          bCol[i * 3 + 2] = iceCol.b * shade;
          bSize[i] = 2.6 + rand() * 4.2;
          bGlyph[i] = Math.floor(rand() * 5);
        }
        const bGeo = new THREE.BufferGeometry();
        bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
        bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
        bGeo.setAttribute('aSize', new THREE.BufferAttribute(bSize, 1));
        bGeo.setAttribute('aGlyph', new THREE.BufferAttribute(bGlyph, 1));
        const bMat = new THREE.ShaderMaterial({
          uniforms: {
            uSpriteSheet: { value: this.spriteSheet.texture },
            uPixelRatio: { value: 1 },
            uOpacity: { value: 0 },
          },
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
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96);
        const ringHandle = createAsciiRingMaterial(
          this.atlas.texture,
          innerR,
          outerR,
          this.preset,
          this.asciiIntensity,
          1.0,
          getCelestialPalette('uranus-ring'),
        );
        const ring = new THREE.Mesh(ringGeo, ringHandle.material);
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        this.uranusRingHandle = ringHandle;
        this.uranusRingMesh = ring;
        this.disposables.push(ringGeo, ringHandle.material);
      }

      this.addBeacon(def);
    }

    this.rebuildPickables();
  }

  private addBeacon(def: CelestialBodyState['def']): void {
    const mat = new THREE.SpriteMaterial({
      map: this.beaconTexture,
      color: new THREE.Color(def.color),
      transparent: true,
      opacity: def.kind === 'star' ? 0.85 : def.kind === 'moon' ? 0.48 : 0.72,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    this.group.add(sprite);
    this.bodyBeacons.set(def.id, sprite);
    this.disposables.push(mat);
  }

  private buildPlanetaryOrbits(): void {
    const nowMs = Date.now();
    const samples = 128;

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
        opacity: id === 'earth' ? 0.52 : 0.30,
        depthWrite: false,
      });
      this.orbitMats.push(mat);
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
        opacity: 0.22,
        depthWrite: false,
      });
      this.orbitMats.push(mat);
      this.orbitGroup.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private buildMoonOrbitRings(): void {
    const ensureParentGroup = (parentId: string): THREE.Group => {
      let g = this.parentOrbitGroups.get(parentId);
      if (!g) {
        g = new THREE.Group();
        this.parentOrbitGroups.set(parentId, g);
        this.group.add(g);
      }
      return g;
    };

    // Earth's Moon ring
    const earthGrp = ensureParentGroup('earth');
    const moonPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const incl = 5.14 * DEG2RAD;
      moonPts.push(new THREE.Vector3(Math.cos(a) * 384_400, Math.sin(a) * Math.sin(incl) * 384_400, Math.sin(a) * Math.cos(incl) * 384_400));
    }
    const mGeo = new THREE.BufferGeometry().setFromPoints(moonPts);
    const mMat = new THREE.LineBasicMaterial({ color: 0x565d6a, transparent: true, opacity: 0.34, depthWrite: false });
    this.orbitMats.push(mMat);
    earthGrp.add(new THREE.Line(mGeo, mMat));
    this.disposables.push(mGeo, mMat);

    // Mars, Jupiter, Saturn, Neptune, and Pluto moons
    for (const moon of MAJOR_MOON_ORBITS) {
      const st = this.registry.getBody(moon.id);
      const grp = ensureParentGroup(moon.parentId);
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
        opacity: 0.28,
        depthWrite: false,
      });
      this.orbitMats.push(mat);
      grp.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
    }
  }

  private async loadSculptedModels(): Promise<void> {
    // Load 3 sculpted Sculta asteroid variants
    for (const url of SCULPTED_ASTEROID_URLS) {
      try {
        const gltf = await this.gltfLoader.loadAsync(url);
        if (this.disposed) return;
        const geo = extractFirstGeometry(gltf.scene);
        if (geo) {
          this.sculptedAsteroidGeos.push(geo);
        }
      } catch {
        // Keep Octahedron fallback cleanly if offline
      }
    }

    if (this.sculptedAsteroidGeos.length > 0 && !this.disposed) {
      let i = 0;
      for (const entry of this.asteroidMeshes.values()) {
        entry.mesh.geometry = this.sculptedAsteroidGeos[i % this.sculptedAsteroidGeos.length];
        i++;
      }
    }

    // Load obsidian-and-brass landing monolith beacon and mount on Moon & Mars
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
          }
        });
        // Sit monolith proudly on the upper-equatorial landing ridge (unit sphere space)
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
      entry.ascii.material.dispose();
    }
    this.asteroidMeshes.clear();

    const fallbackGeo = new THREE.OctahedronGeometry(1, 1);
    this.disposables.push(fallbackGeo);
    let idx = 0;
    for (const neo of list) {
      const ascii = createAsciiSurfaceMaterial({
        atlas: this.atlas.texture,
        baseColor: neo.meta?.hazardous ? '#a65a48' : '#7b8794',
        palette: getCelestialPalette(neo.meta?.hazardous ? 'asteroid-hazardous' : 'asteroid'),
        archetype: 'rocky-cratered',
        track: 0,
        cellScale: 1.0,
        asciiIntensity: this.asciiIntensity,
        preset: this.preset,
      });
      const geo =
        this.sculptedAsteroidGeos.length > 0
          ? this.sculptedAsteroidGeos[idx % this.sculptedAsteroidGeos.length]
          : fallbackGeo;
      const mesh = new THREE.Mesh(geo, ascii.material);
      this.asteroidGroup.add(mesh);
      this.asteroidMeshes.set(neo.def.id, { mesh, ascii });
      this.disposables.push(ascii.material);
      idx++;
    }
    this.rebuildPickables();
  }

  private rebuildPickables(): void {
    const next: PickableEntry[] = [];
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
        screenFallbackPx: 14,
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
