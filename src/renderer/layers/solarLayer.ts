/**
 * Living Solar System layer:
 *  - Blazing HDR Sun (animated plasma surface + soft volumetric corona driving selective Bloom).
 *  - All 8 planets + Earth's Moon + 4 Galilean moons wearing 3-track AsciiSurfaceMaterial.
 *  - Soft non-ASCII Fresnel atmosphere halos around atmospheric worlds.
 *  - Saturn's rings wearing Track 2 wispy ASCII shader with analytical planet shadow.
 *  - ISS marker & NASA NEO rocky ASCII asteroids (ready for Slice 4 .glb swaps).
 *  - Ultra-thin orbital tracks fading gracefully with ScaleWeights.
 */

import * as THREE from 'three';
import { Body, HelioVector } from 'astronomy-engine';
import {
  GALILEAN_MOON_ORBITS,
  type CelestialBodyState,
  type CelestialRegistry,
} from '../../core/celestialRegistry';
import { computeAtmosphericDiveMix } from '../../core/earthTiles';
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
  venus: { color: '#bfa271', scale: 1.07, intensity: 0.62, power: 3.2 },
  earth: { color: '#569bc2', scale: 1.075, intensity: 0.78, power: 3.0 },
  mars: { color: '#b56347', scale: 1.055, intensity: 0.48, power: 3.5 },
  jupiter: { color: '#b39574', scale: 1.06, intensity: 0.50, power: 3.3 },
  saturn: { color: '#bda77b', scale: 1.06, intensity: 0.46, power: 3.4 },
  uranus: { color: '#6cb3c7', scale: 1.07, intensity: 0.60, power: 3.1 },
  neptune: { color: '#567bc2', scale: 1.07, intensity: 0.66, power: 3.0 },
};

const GAS_WORLDS = new Set(['jupiter', 'saturn', 'uranus', 'neptune', 'venus']);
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

uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;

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

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);

  vec2 uv1 = vec2(fract(vUv.x + uTime * 0.008), vUv.y);
  vec2 uv2 = vec2(fract(vUv.x - uTime * 0.005), clamp(vUv.y + sin(uTime * 0.1 + vUv.x * 6.283) * 0.015, 0.0, 1.0));
  vec3 base = uHasMap > 0.5 ? (texture2D(uMap, uv1).rgb * 0.65 + texture2D(uMap, uv2).rgb * 0.35) : vec3(1.0, 0.72, 0.32);

  float plasma = noise(vUv * 18.0 + vec2(uTime * 0.22, -uTime * 0.14))
    * 0.6 + noise(vUv * 38.0 - vec2(uTime * 0.16, uTime * 0.28)) * 0.4;

  // Blazing HDR emission (> 1.45) drives selective Bloom softly
  vec3 hotCore = vec3(1.95, 1.52, 0.88);
  vec3 rimOrange = vec3(1.75, 0.82, 0.24);
  vec3 col = mix(rimOrange, hotCore, smoothstep(0.1, 0.82, ndv)) * (0.78 + 0.46 * plasma);
  col = mix(col, base * 1.95, 0.45);

  gl_FragColor = vec4(col, 1.0);
  #include <logdepthbuf_fragment>
}
`;

const CORONA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float facing = clamp(dot(N, -V), 0.0, 1.0);
  float pulse = 0.92 + 0.08 * sin(uTime * 0.75);
  float alpha = pow(facing, 2.75) * 0.82 * pulse;
  vec3 col = vec3(1.65, 1.05, 0.45) * alpha;
  gl_FragColor = vec4(col, alpha);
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

export class SolarLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly texLoader = new THREE.TextureLoader();
  private readonly atlas: GlyphAtlasHandle;
  private readonly beaconTexture: THREE.CanvasTexture;
  private readonly textures: THREE.Texture[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly bodyMeshes = new Map<string, THREE.Mesh>();
  private readonly bodyBeacons = new Map<string, THREE.Sprite>();
  private readonly asciiHandles = new Map<string, AsciiSurfaceHandle>();
  private readonly atmosphereHandles: Array<{ mesh: THREE.Mesh; handle: AtmosphereHandle }> = [];
  private readonly orbitGroup = new THREE.Group();
  private readonly orbitMats: THREE.LineBasicMaterial[] = [];
  private readonly jupiterOrbitGroup = new THREE.Group();
  private readonly moonOrbitLine: THREE.Line;
  private readonly asteroidGroup = new THREE.Group();
  private readonly asteroidMeshes = new Map<string, { mesh: THREE.Mesh; ascii: AsciiSurfaceHandle }>();

  private sunShader: THREE.ShaderMaterial | null = null;
  private sunCoronaShader: THREE.ShaderMaterial | null = null;
  private earthCloudsMesh: THREE.Mesh | null = null;
  private earthCloudsAscii: AsciiSurfaceHandle | null = null;
  private saturnRingHandle: AsciiRingHandle | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;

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
    this.beaconTexture = createBeaconTexture();
    this.textures.push(this.beaconTexture);

    this.group.add(this.orbitGroup, this.jupiterOrbitGroup, this.asteroidGroup);

    this.buildBodies();
    this.buildPlanetaryOrbits();
    this.moonOrbitLine = this.buildMoonOrbitRing();
    this.orbitGroup.add(this.moonOrbitLine);
    this.buildGalileanOrbitRings();
    this.syncAsteroids();
    this.setLayers(initialLayers);
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.orbitGroup.visible = layers.orbits;
    this.jupiterOrbitGroup.visible = layers.orbits;
    this.asteroidGroup.visible = layers.asteroids;
    for (const { mesh } of this.atmosphereHandles) {
      mesh.visible = layers.atmosphere;
    }
  }

  public setExternalSatellitesActive(active: boolean): void {
    this.externalSatellitesActive = active;
  }

  /** Live-updates ASCII shader uniforms with zero scene rebuild. */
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
    for (const { ascii } of this.asteroidMeshes.values()) {
      ascii.uniforms.uPreset.value = tuning.mode;
      ascii.uniforms.uAmbientFloor.value = tuning.ambientFloor;
      ascii.uniforms.uCellBgFill.value = tuning.cellBgFill;
      ascii.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    }
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    const { galaxy, solar } = ctx.scaleWeights;

    // Anchor solar orbit tracks at the Sun (Floating Origin)
    this.orbitGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    const orbitOpacityBase = this.layerPrefs.orbits ? Math.max(0.06, 0.36 * (1 - galaxy * 0.78)) : 0;
    for (const mat of this.orbitMats) {
      mat.opacity = orbitOpacityBase;
    }

    // Moon orbit anchored at Earth
    const earthState = this.registry.getBody('earth');
    if (earthState) {
      const eRel = worldToCameraRelative(earthState.worldPos, camPos);
      this.moonOrbitLine.position.set(eRel.x - sunRel.x, eRel.y - sunRel.y, eRel.z - sunRel.z);
    }

    // Galilean moon orbits anchored at Jupiter
    const jupiterState = this.registry.getBody('jupiter');
    if (jupiterState) {
      const jRel = worldToCameraRelative(jupiterState.worldPos, camPos);
      this.jupiterOrbitGroup.position.set(jRel.x, jRel.y, jRel.z);
    }

    // Sun plasma shaders
    if (this.sunShader) this.sunShader.uniforms.uTime.value = ctx.elapsedSec;
    if (this.sunCoronaShader) this.sunCoronaShader.uniforms.uTime.value = ctx.elapsedSec;

    const simHours = ctx.simDate.getTime() / 3_600_000;
    const cellCss = getResponsiveCellSizeCss(ctx.viewportWidth);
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

      // Compute exact world-space sun direction pointing from body toward Sun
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
        ascii.uniforms.uDpr.value = ctx.dpr ?? 1.0;
        ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        ascii.uniforms.uCameraDistRatio.value = dist / Math.max(1, st.def.radiusKm);
      }

      if (id === 'earth') {
        const earthAltKm = Math.max(0, dist - EARTH_RADIUS_KM);
        const dive = computeAtmosphericDiveMix(earthAltKm);
        // Crossfade base Earth sphere smoothly out when EarthDetailLayer takes over (zero z-fight)
        mesh.visible = dive.detailMix < 0.99;
        if (ascii) {
          ascii.uniforms.uOpacity.value = 1 - dive.detailMix;
          ascii.uniforms.uCellScale.value = dive.cellScale;
          ascii.material.transparent = dive.detailMix > 0.01;
          ascii.material.depthWrite = dive.detailMix < 0.95;
        }
        if (this.earthCloudsMesh && this.earthCloudsAscii) {
          this.earthCloudsMesh.rotation.y = simHours * 0.014;
          this.earthCloudsMesh.visible = dive.cloudOpacity > 0.01;
          this.earthCloudsAscii.uniforms.uSunDir.value.copy(this.tmpVec);
          this.earthCloudsAscii.uniforms.uTime.value = ctx.elapsedSec;
          this.earthCloudsAscii.uniforms.uDpr.value = ctx.dpr ?? 1.0;
          this.earthCloudsAscii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
          this.earthCloudsAscii.uniforms.uOpacity.value = 0.30 * dive.cloudOpacity;
          this.earthCloudsAscii.uniforms.uCameraDistRatio.value = dist / Math.max(1, st.def.radiusKm);
        }
      }

      if (id === 'saturn' && this.saturnRingHandle && this.saturnRingMesh) {
        this.saturnRingHandle.uniforms.uTime.value = ctx.elapsedSec;
        this.saturnRingHandle.uniforms.uDpr.value = ctx.dpr ?? 1.0;
        this.saturnRingHandle.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        this.saturnRingMesh.getWorldQuaternion(this.tmpQuat).invert();
        this.saturnRingHandle.uniforms.uSunDirLocal.value.copy(this.tmpVec).applyQuaternion(this.tmpQuat).normalize();
      }

      // Distant subtle beacons keep planets discoverable across vast scales
      const beacon = this.bodyBeacons.get(id);
      if (beacon) {
        beacon.position.set(rel.x, rel.y, rel.z);
        const angularScale = id === 'sun' ? 0.068 : st.def.kind === 'moon' ? 0.016 : 0.025;
        const size = Math.max(st.def.radiusKm * 1.4, dist * angularScale);
        beacon.scale.set(size, size, 1);
        const hideClose = st.def.kind === 'planet' || st.def.kind === 'moon';
        beacon.visible =
          !(id === 'iss' && (!this.layerPrefs.satellites || this.externalSatellitesActive)) &&
          !(id === 'sun' && dist < st.def.radiusKm * 14) &&
          (!hideClose || dist > st.def.radiusKm * (26 - solar * 6));
      }
    }

    // Update atmosphere halos' sun direction
    for (const { mesh, handle } of this.atmosphereHandles) {
      const parent = mesh.parent;
      if (!parent) continue;
      this.tmpVec.set(sunRel.x - parent.position.x, sunRel.y - parent.position.y, sunRel.z - parent.position.z);
      if (this.tmpVec.lengthSq() > 1e-6) handle.uniforms.uSunDir.value.copy(this.tmpVec.normalize());
    }

    // Sync & update NASA NEO asteroids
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
      entry.ascii.uniforms.uDpr.value = ctx.dpr ?? 1.0;
      entry.ascii.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    for (const t of this.textures) t.dispose();
    this.atlas.dispose();
    this.disposables.length = 0;
    this.textures.length = 0;
  }

  private buildBodies(): void {
    const sphereHi = new THREE.SphereGeometry(1, 56, 42);
    const sphereLo = new THREE.SphereGeometry(1, 20, 14);
    this.disposables.push(sphereHi, sphereLo);

    for (const st of this.registry.getMajorBodies()) {
      const def = st.def;
      if (def.kind === 'galactic-center' || def.kind === 'nebula') continue;

      if (def.kind === 'star') {
        const sunMat = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uHasMap: { value: 0 },
            uTime: { value: 0 },
          },
          vertexShader: SUN_VERT,
          fragmentShader: SUN_FRAG,
        });
        this.sunShader = sunMat;
        this.loadTexAsync(PLANET_TEXTURES.sun, (tex) => {
          sunMat.uniforms.uMap.value = tex;
          sunMat.uniforms.uHasMap.value = 1;
        });

        const sunMesh = new THREE.Mesh(sphereHi, sunMat);
        sunMesh.scale.setScalar(def.radiusKm);
        this.group.add(sunMesh);
        this.bodyMeshes.set(def.id, sunMesh);

        // Soft non-ASCII volumetric solar corona
        const coronaMat = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 } },
          vertexShader: SUN_VERT,
          fragmentShader: CORONA_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        });
        this.sunCoronaShader = coronaMat;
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

      // Planetary bodies, Earth's Moon, and Galilean moons wear unified nocturnal 3-track ASCII shaders
      const isGas = GAS_WORLDS.has(def.id);
      const isEarth = def.id === 'earth';
      const ascii = createAsciiSurfaceMaterial({
        atlas: this.atlas.texture,
        baseColor: def.color,
        palette: getCelestialPalette(def.id),
        track: isGas ? 2 : 0,
        cellScale: 1.0,
        detectOcean: isEarth,
        isGas,
        asciiIntensity: this.asciiIntensity,
        preset: this.preset,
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

      const geo = def.kind === 'moon' ? sphereLo : sphereHi;
      const mesh = new THREE.Mesh(geo, ascii.material);
      mesh.scale.setScalar(def.radiusKm);
      mesh.rotation.z = def.axialTiltDeg * DEG2RAD;
      this.group.add(mesh);
      this.bodyMeshes.set(def.id, mesh);
      this.disposables.push(ascii.material);

      // Soft non-ASCII Fresnel atmosphere halo
      const atmoSpec = ATMOSPHERE_SPECS[def.id];
      if (atmoSpec) {
        const atmo = createAtmosphereMaterial(atmoSpec.color, atmoSpec.intensity, atmoSpec.power);
        const atmoMesh = new THREE.Mesh(sphereHi, atmo.material);
        atmoMesh.scale.setScalar(atmoSpec.scale);
        mesh.add(atmoMesh);
        this.atmosphereHandles.push({ mesh: atmoMesh, handle: atmo });
        this.disposables.push(atmo.material);
      }

      // Earth Track 2 wispy cloud shell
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
          opacity: 0.30,
          depthWrite: false,
        });
        this.loadTexAsync(PLANET_TEXTURES.earthClouds, (tex) => {
          cloudAscii.uniforms.uMap.value = tex;
          cloudAscii.uniforms.uHasMap.value = 1;
        });
        const clouds = new THREE.Mesh(sphereHi, cloudAscii.material);
        clouds.scale.setScalar(1.015);
        mesh.add(clouds);
        this.earthCloudsMesh = clouds;
        this.earthCloudsAscii = cloudAscii;
        this.disposables.push(cloudAscii.material);
      }

      // Saturn Track 2 wispy ASCII rings with analytical sphere shadow
      if (def.id === 'saturn') {
        const innerR = 1.28;
        const outerR = 2.38;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 96);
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
      opacity: def.kind === 'star' ? 0.85 : def.kind === 'moon' ? 0.52 : 0.72,
      depthWrite: false,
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

  private buildMoonOrbitRing(): THREE.Line {
    const segments = 96;
    const radius = 384_400;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const incl = 5.14 * DEG2RAD;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * Math.sin(incl) * radius, Math.sin(a) * Math.cos(incl) * radius));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0x565d6a,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.orbitMats.push(mat);
    this.disposables.push(geo, mat);
    return new THREE.Line(geo, mat);
  }

  private buildGalileanOrbitRings(): void {
    const segments = 72;
    for (const moon of GALILEAN_MOON_ORBITS) {
      const st = this.registry.getBody(moon.id);
      const pts: THREE.Vector3[] = [];
      const incl = moon.inclinationDeg * DEG2RAD;
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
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
      this.jupiterOrbitGroup.add(new THREE.Line(geo, mat));
      this.disposables.push(geo, mat);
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

    const geo = new THREE.OctahedronGeometry(1, 1);
    this.disposables.push(geo);
    for (const neo of list) {
      const ascii = createAsciiSurfaceMaterial({
        atlas: this.atlas.texture,
        baseColor: neo.meta?.hazardous ? '#a65a48' : '#7b8794',
        palette: getCelestialPalette(neo.meta?.hazardous ? 'asteroid-hazardous' : 'asteroid'),
        track: 0,
        cellScale: 1.0,
        asciiIntensity: this.asciiIntensity,
        preset: this.preset,
      });
      const mesh = new THREE.Mesh(geo, ascii.material);
      this.asteroidGroup.add(mesh);
      this.asteroidMeshes.set(neo.def.id, { mesh, ascii });
      this.disposables.push(ascii.material);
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
        screenFallbackPx: id === 'iss' ? 18 : st.def.kind === 'moon' ? 20 : 26,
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
        // Keep physical base color fallback if offline or missing texture
      },
    );
  }
}
