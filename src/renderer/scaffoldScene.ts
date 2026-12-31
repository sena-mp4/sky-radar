/**
 * Lean continuous-scale scaffold scene (ready for upgrade by Slices 2–5):
 *  - Crisp distant starfield loaded from public/data/stars.json (sky sphere at infinity).
 *  - Rotating Milky Way spiral point cloud anchored at Sagittarius A*.
 *  - Sun, 8 planets, Moon using existing public/textures/planets/ + real orbital tracks.
 *  - Subtle distant body beacons, ISS marker, and NASA NEOs from asteroids.json.
 */

import * as THREE from 'three';
import { Body, HelioVector } from 'astronomy-engine';
import type { CelestialBodyState, CelestialRegistry } from '../core/celestialRegistry';
import { GALACTIC_CENTER_WORLD_POS } from '../core/celestialRegistry';
import type { LayerPreferences } from '../core/preferences';
import {
  GALAXY_RADIUS_LY,
  KM_PER_AU,
  galacticLyToWorldKm,
  worldToCameraRelative,
} from '../core/universeScale';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from './universeEngine';

type StarRecord = [number, number, number, number, string?];

const PLANET_TEXTURES: Record<string, string> = {
  sun: './textures/planets/sun.jpg',
  mercury: './textures/planets/mercury.jpg',
  venus: './textures/planets/venus.jpg',
  earthDay: './textures/planets/earth-day.jpg',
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

const DEG2RAD = Math.PI / 180;
const MS_PER_DAY = 86_400_000;

function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.35, Math.min(2.0, bv));
  if (t < 0.0) return [0.76, 0.85, 1.0];
  if (t < 0.4) return [0.92, 0.94, 1.0];
  if (t < 0.8) return [1.0, 0.96, 0.88];
  if (t < 1.3) return [1.0, 0.84, 0.66];
  return [1.0, 0.7, 0.52];
}

function createGlowTexture(innerHex: string, outerAlpha = 0): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerHex);
  g.addColorStop(0.28, innerHex);
  g.addColorStop(0.65, 'rgba(200, 220, 255, 0.14)');
  g.addColorStop(1, `rgba(0, 0, 0, ${outerAlpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ScaffoldScene implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly texLoader = new THREE.TextureLoader();
  private readonly textures: THREE.Texture[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly bodyMeshes = new Map<string, THREE.Mesh>();
  private readonly bodyBeacons = new Map<string, THREE.Sprite>();
  private readonly orbitGroup = new THREE.Group();
  private readonly moonOrbitLine: THREE.Line;
  private readonly galaxyGroup = new THREE.Group();
  private readonly asteroidGroup = new THREE.Group();
  private readonly asteroidMeshes = new Map<string, THREE.Mesh>();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly ambientLight: THREE.HemisphereLight;
  private readonly starPointsGroup = new THREE.Group();
  private readonly beaconTexture: THREE.CanvasTexture;
  private readonly starSpriteTexture: THREE.CanvasTexture;

  private earthCloudsMesh: THREE.Mesh | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;
  private starMaterial: THREE.PointsMaterial | null = null;
  private galaxyPointsMat: THREE.PointsMaterial | null = null;
  private layerPrefs: LayerPreferences = {
    stars: true,
    milkyWay: true,
    orbits: true,
    asteroids: true,
    labels: true,
    satellites: true,
    atmosphere: true,
    grid: false,
  };

  private pickables: PickableEntry[] = [];
  private asteroidSignature = '';
  private disposed = false;

  constructor(registry: CelestialRegistry) {
    this.registry = registry;
    this.beaconTexture = createGlowTexture('rgba(255,255,255,0.95)', 0);
    this.starSpriteTexture = createGlowTexture('rgba(255,255,255,1.0)', 0);
    this.textures.push(this.beaconTexture, this.starSpriteTexture);

    // Subtle deep-space illumination
    this.ambientLight = new THREE.HemisphereLight(0x28364d, 0x090d14, 0.55);
    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
    this.group.add(this.ambientLight, this.sunLight);

    this.group.add(this.starPointsGroup, this.galaxyGroup, this.orbitGroup, this.asteroidGroup);

    this.buildMilkyWay();
    this.buildSolarSystemBodies();
    this.buildPlanetaryOrbits();
    this.moonOrbitLine = this.buildMoonOrbitRing();
    this.orbitGroup.add(this.moonOrbitLine);
    this.syncAsteroids();
    void this.loadCatalogStars();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = layers;
    this.starPointsGroup.visible = layers.stars;
    this.galaxyGroup.visible = layers.milkyWay;
    this.orbitGroup.visible = layers.orbits;
    this.asteroidGroup.visible = layers.asteroids;
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    const { galaxy, solar } = ctx.scaleWeights;

    // Anchor orbit tracks at the Sun (Floating Origin)
    this.orbitGroup.position.set(sunRel.x, sunRel.y, sunRel.z);

    // Anchor galactic disk at Sagittarius A* with gentle continuous rotation
    const sgrRel = worldToCameraRelative(GALACTIC_CENTER_WORLD_POS, camPos);
    this.galaxyGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    this.galaxyGroup.rotation.y = ctx.elapsedSec * 0.008;
    if (this.galaxyPointsMat) {
      this.galaxyPointsMat.opacity = this.layerPrefs.milkyWay
        ? 0.24 + galaxy * 0.58 + solar * 0.12
        : 0;
    }

    // Update distant star brightness softly across scales
    if (this.starMaterial) {
      this.starMaterial.opacity = this.layerPrefs.stars ? 0.72 + galaxy * 0.2 : 0;
    }

    // Point sunlight from Sun toward the currently focused body
    const focusState = this.registry.getBody(ctx.cameraPose.focusId);
    if (focusState && focusState.def.id !== 'sun') {
      const fRel = worldToCameraRelative(focusState.worldPos, camPos);
      this.sunLight.position.set(sunRel.x - fRel.x, sunRel.y - fRel.y, sunRel.z - fRel.z).normalize();
    } else {
      this.sunLight.position.set(1, 0.4, 0.8).normalize();
    }

    // Update Earth's Moon orbit ring anchor
    const earthState = this.registry.getBody('earth');
    if (earthState) {
      const eRel = worldToCameraRelative(earthState.worldPos, camPos);
      this.moonOrbitLine.position.set(
        eRel.x - sunRel.x,
        eRel.y - sunRel.y,
        eRel.z - sunRel.z,
      );
    }

    // Position all major bodies via Floating Origin
    const simHours = ctx.simDate.getTime() / 3_600_000;
    for (const [id, mesh] of this.bodyMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      if (id === 'iss') {
        mesh.visible = this.layerPrefs.satellites;
      }
      const rel = worldToCameraRelative(st.worldPos, camPos);
      mesh.position.set(rel.x, rel.y, rel.z);

      if (st.def.rotationPeriodHours !== 0 && st.def.kind !== 'spacecraft') {
        const spin = ((simHours / st.def.rotationPeriodHours) * Math.PI * 2) % (Math.PI * 2);
        mesh.rotation.y = spin;
      }
      if (id === 'earth' && this.earthCloudsMesh) {
        this.earthCloudsMesh.rotation.y = simHours * 0.015;
      }

      const beacon = this.bodyBeacons.get(id);
      if (beacon) {
        beacon.position.set(rel.x, rel.y, rel.z);
        const dist = Math.hypot(rel.x, rel.y, rel.z);
        // Scale beacon proportionally to camera distance so planets stay discoverable in Solar view
        const angularScale = id === 'sgr-a' ? 0.06 : id === 'sun' ? 0.055 : 0.024;
        const size = Math.max(st.def.radiusKm * 1.4, dist * angularScale);
        beacon.scale.set(size, size, 1);
        const hideWhenClose = st.def.kind === 'planet' || st.def.kind === 'moon';
        beacon.visible =
          !(id === 'iss' && !this.layerPrefs.satellites) &&
          (!hideWhenClose || dist > st.def.radiusKm * 28);
      }
    }

    // Sync & position live NASA asteroids
    this.syncAsteroids();
    for (const [id, mesh] of this.asteroidMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      const rel = worldToCameraRelative(st.worldPos, camPos);
      mesh.position.set(rel.x, rel.y, rel.z);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const visScale = Math.max(st.def.radiusKm, dist * 0.0055);
      mesh.scale.setScalar(visScale);
    }

    if (this.saturnRingMesh) {
      this.saturnRingMesh.visible = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    for (const t of this.textures) t.dispose();
    this.disposables.length = 0;
    this.textures.length = 0;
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
      const skyRadius = 5e11;

      for (let i = 0; i < count; i++) {
        const [raHours, decDeg, mag, bv] = stars[i];
        const ra = raHours * 15 * DEG2RAD;
        const dec = decDeg * DEG2RAD;
        const cosDec = Math.cos(dec);
        positions[i * 3] = skyRadius * cosDec * Math.cos(ra);
        positions[i * 3 + 1] = skyRadius * Math.sin(dec);
        positions[i * 3 + 2] = -skyRadius * cosDec * Math.sin(ra);

        const brightness = Math.max(0.18, Math.min(1.0, (6.4 - mag) / 6.8));
        const [r, g, b] = bvToRgb(bv);
        colors[i * 3] = r * brightness;
        colors[i * 3 + 1] = g * brightness;
        colors[i * 3 + 2] = b * brightness;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.PointsMaterial({
        size: 2.1,
        sizeAttenuation: false,
        vertexColors: true,
        map: this.starSpriteTexture,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.starMaterial = mat;
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.starPointsGroup.add(pts);
      this.disposables.push(geo, mat);
    } catch {
      // Graceful offline fallback: Milky Way spiral & bodies remain visible
    }
  }

  private buildMilkyWay(): void {
    const count = 11_000;
    const arms = 4;
    const maxRadius = galacticLyToWorldKm(GALAXY_RADIUS_LY);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    // Deterministic PRNG for stable star positions across reloads
    let seed = 42_1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const coreColor = new THREE.Color('#ffdcb0');
    const armColor = new THREE.Color('#7fa2d9');
    const dustColor = new THREE.Color('#3d4e70');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const rNorm = Math.pow(rand(), 1.65);
      const r = rNorm * maxRadius;
      const armIndex = i % arms;
      const armAngle = (armIndex / arms) * Math.PI * 2;
      const spiralTwist = rNorm * 4.4;
      const spread = (rand() - 0.5) * (0.45 + rNorm * 0.9);
      const angle = armAngle + spiralTwist + spread;
      const height = (rand() - 0.5) * maxRadius * (0.045 + 0.08 * Math.exp(-rNorm * 4));

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      if (rNorm < 0.22) {
        tmp.copy(coreColor).lerp(armColor, rNorm / 0.22);
      } else {
        tmp.copy(armColor).lerp(dustColor, Math.min(1, (rNorm - 0.22) * 1.15));
      }
      const jitter = 0.55 + rand() * 0.45;
      colors[i * 3] = tmp.r * jitter;
      colors[i * 3 + 1] = tmp.g * jitter;
      colors[i * 3 + 2] = tmp.b * jitter;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 2.8,
      sizeAttenuation: false,
      vertexColors: true,
      map: this.starSpriteTexture,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.galaxyPointsMat = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    // Slight inclination matching galactic plane relative to ecliptic
    this.galaxyGroup.rotation.set(0.45, 0.2, -0.3);
    this.galaxyGroup.add(pts);
    this.disposables.push(geo, mat);
  }

  private buildSolarSystemBodies(): void {
    const unitSphereGeo = new THREE.SphereGeometry(1, 48, 36);
    const lowSphereGeo = new THREE.SphereGeometry(1, 16, 12);
    this.disposables.push(unitSphereGeo, lowSphereGeo);

    for (const st of this.registry.getMajorBodies()) {
      const def = st.def;
      if (def.kind === 'galactic-center') {
        const coreMat = new THREE.MeshBasicMaterial({ color: 0x050608 });
        const coreMesh = new THREE.Mesh(lowSphereGeo, coreMat);
        coreMesh.scale.setScalar(def.radiusKm);
        this.group.add(coreMesh);
        this.bodyMeshes.set(def.id, coreMesh);
        this.disposables.push(coreMat);
        this.addBeacon(def, st);
        continue;
      }

      let mat: THREE.Material;
      if (def.kind === 'star') {
        const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
        if (def.textureKey && PLANET_TEXTURES[def.textureKey]) {
          this.loadTexAsync(PLANET_TEXTURES[def.textureKey], (tex) => {
            sunMat.map = tex;
            sunMat.needsUpdate = true;
          });
        }
        mat = sunMat;
      } else if (def.kind === 'spacecraft') {
        mat = new THREE.MeshStandardMaterial({
          color: 0xaeeeff,
          emissive: 0x2c6b80,
          emissiveIntensity: 0.7,
          roughness: 0.35,
          metalness: 0.7,
        });
      } else {
        const stdMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(def.color),
          roughness: def.id === 'earth' ? 0.65 : 0.88,
          metalness: 0.04,
        });
        if (def.textureKey && PLANET_TEXTURES[def.textureKey]) {
          this.loadTexAsync(PLANET_TEXTURES[def.textureKey], (tex) => {
            stdMat.map = tex;
            stdMat.color.setHex(0xffffff);
            stdMat.needsUpdate = true;
          });
        }
        mat = stdMat;
      }

      const geo = def.kind === 'spacecraft' ? lowSphereGeo : unitSphereGeo;
      const mesh = new THREE.Mesh(geo, mat);
      const visRadius = def.kind === 'spacecraft' ? 1.8 : def.radiusKm;
      mesh.scale.setScalar(visRadius);
      mesh.rotation.z = def.axialTiltDeg * DEG2RAD;
      this.group.add(mesh);
      this.bodyMeshes.set(def.id, mesh);
      this.disposables.push(mat);

      if (def.id === 'earth') {
        const cloudMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          roughness: 0.9,
        });
        this.loadTexAsync(PLANET_TEXTURES.earthClouds, (tex) => {
          cloudMat.map = tex;
          cloudMat.needsUpdate = true;
        });
        const clouds = new THREE.Mesh(unitSphereGeo, cloudMat);
        clouds.scale.setScalar(1.012);
        mesh.add(clouds);
        this.earthCloudsMesh = clouds;
        this.disposables.push(cloudMat);
      }

      if (def.id === 'saturn') {
        const ringGeo = new THREE.RingGeometry(1.28, 2.38, 72);
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const r = Math.hypot(x, y);
          uv.setXY(i, (r - 1.28) / (2.38 - 1.28), 0.5);
        }
        const ringMat = new THREE.MeshStandardMaterial({
          color: 0xdccaa2,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.82,
          roughness: 0.85,
          depthWrite: false,
        });
        this.loadTexAsync(PLANET_TEXTURES.saturnRing, (tex) => {
          ringMat.map = tex;
          ringMat.needsUpdate = true;
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
        this.saturnRingMesh = ring;
        this.disposables.push(ringGeo, ringMat);
      }

      this.addBeacon(def, st);
    }

    this.rebuildPickables();
  }

  private addBeacon(def: CelestialBodyState['def'], _st: CelestialBodyState): void {
    const mat = new THREE.SpriteMaterial({
      map: this.beaconTexture,
      color: new THREE.Color(def.color),
      transparent: true,
      opacity: def.kind === 'star' || def.kind === 'galactic-center' ? 0.85 : 0.72,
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
        opacity: id === 'earth' ? 0.62 : 0.36,
        depthWrite: false,
      });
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
      opacity: 0.42,
      depthWrite: false,
    });
    this.disposables.push(geo, mat);
    return new THREE.Line(geo, mat);
  }

  private syncAsteroids(): void {
    const list = this.registry.getAsteroids();
    const sig = list.map((a) => a.def.id).join('|');
    if (sig === this.asteroidSignature) return;
    this.asteroidSignature = sig;

    for (const mesh of this.asteroidMeshes.values()) {
      this.asteroidGroup.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.asteroidMeshes.clear();

    const geo = new THREE.OctahedronGeometry(1, 0);
    this.disposables.push(geo);
    for (const neo of list) {
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(neo.def.color),
        emissive: neo.meta?.hazardous ? 0x5a1912 : 0x1a202c,
        emissiveIntensity: 0.55,
        roughness: 0.9,
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.asteroidGroup.add(mesh);
      this.asteroidMeshes.set(neo.def.id, mesh);
      this.disposables.push(mat);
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
        screenFallbackPx: id === 'iss' ? 18 : 26,
      });
    }
    for (const [id, mesh] of this.asteroidMeshes) {
      const st = this.registry.getBody(id);
      if (!st) continue;
      next.push({
        id,
        name: st.def.name,
        object: mesh,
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
        // Keep flat physical color fallback if offline or missing texture
      },
    );
  }
}
