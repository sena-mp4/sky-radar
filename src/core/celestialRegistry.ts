/**
 * Celestial Registry & Cosmic Clock (pure TypeScript + astronomy-engine; zero Three.js/DOM).
 * Holds navigable bodies across all 4 scales (Sagittarius A*, Sun, 8 planets, Moon,
 * live ISS, and NASA NEOs from asteroids.json) and updates Float64 world positions in km.
 */

import { Body, GeoVector, HelioVector } from 'astronomy-engine';
import type { AsteroidItem } from '../services/spaceFeeds';
import type { IssTelemetry } from '../astronomy/satelliteMath';
import {
  EARTH_RADIUS_KM,
  GALAXY_SUN_DISTANCE_LY,
  KM_PER_AU,
  Vec3D,
  addVec3,
  galacticLyToWorldKm,
  normalizeVec3,
  scaleVec3,
} from './universeScale';

export type CelestialKind =
  | 'galactic-center'
  | 'nebula'
  | 'star'
  | 'planet'
  | 'moon'
  | 'spacecraft'
  | 'asteroid';

export interface CelestialBodyDef {
  id: string;
  name: string;
  kind: CelestialKind;
  parentId: string | null;
  radiusKm: number;
  color: string;
  orbitColor: string;
  axialTiltDeg: number;
  rotationPeriodHours: number;
  defaultAltitudeFactor: number;
  description: string;
  textureKey?: string;
}

export interface CelestialBodyState {
  def: CelestialBodyDef;
  worldPos: Vec3D;
  distanceFromSunKm: number;
  orbitRadiusKm: number;
  /** Optional metadata for asteroids / spacecraft. */
  meta?: {
    missDistanceKm?: number;
    velocityKmh?: number;
    hazardous?: boolean;
  };
}

export interface TimeScalePreset {
  id: string;
  label: string;
  multiplier: number; // simulated seconds per real second
}

export const TIME_SCALE_PRESETS: readonly TimeScalePreset[] = [
  { id: 'live', label: '1× Live', multiplier: 1 },
  { id: '1m', label: '1m/s', multiplier: 60 },
  { id: '1h', label: '1h/s', multiplier: 3_600 },
  { id: '1d', label: '1d/s', multiplier: 86_400 },
  { id: '1mo', label: '1mo/s', multiplier: 2_629_746 },
];

const DEG2RAD = Math.PI / 180;
const MS_PER_DAY = 86_400_000;

/**
 * Galactic Center (Sagittarius A*) direction in equatorial J2000 mapped to our Y-up frame:
 * RA = 17h 45m 40s (266.4168°), Dec = -29° 00' 28" (-29.0078°).
 */
function raDecToUnitVec(raDeg: number, decDeg: number): Vec3D {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  return normalizeVec3({
    x: Math.cos(dec) * Math.cos(ra),
    y: Math.sin(dec),
    z: -Math.cos(dec) * Math.sin(ra),
  });
}

const SGR_A_DIR: Vec3D = raDecToUnitVec(266.4168, -29.0078);

export const GALACTIC_CENTER_WORLD_POS: Vec3D = scaleVec3(
  SGR_A_DIR,
  galacticLyToWorldKm(GALAXY_SUN_DISTANCE_LY),
);

export interface NebulaDef {
  id: string;
  name: string;
  raDeg: number;
  decDeg: number;
  distanceLy: number;
  radiusKm: number;
  coreColor: string;
  outerColor: string;
  accentColor: string;
  description: string;
  worldPos: Vec3D;
}

export const NEBULA_DEFS: readonly NebulaDef[] = [
  {
    id: 'orion-nebula',
    name: 'Orion Nebula',
    raDeg: 83.8221,
    decDeg: -5.3911,
    distanceLy: 1_344,
    radiusKm: 3.4e9,
    coreColor: '#ff96b8',
    outerColor: '#4c5fa8',
    accentColor: '#9be0ff',
    description: 'Diffuse emission nursery (M42) lit by the Trapezium cluster.',
    worldPos: scaleVec3(raDecToUnitVec(83.8221, -5.3911), galacticLyToWorldKm(1_344)),
  },
  {
    id: 'carina-nebula',
    name: 'Carina Nebula',
    raDeg: 161.265,
    decDeg: -59.867,
    distanceLy: 8_500,
    radiusKm: 5.2e9,
    coreColor: '#ffaa75',
    outerColor: '#3f5f8f',
    accentColor: '#ffd9b0',
    description: 'Expansive star-forming complex (NGC 3372) carved by Eta Carinae.',
    worldPos: scaleVec3(raDecToUnitVec(161.265, -59.867), galacticLyToWorldKm(8_500)),
  },
  {
    id: 'eagle-nebula',
    name: 'Eagle Nebula',
    raDeg: 274.700,
    decDeg: -13.790,
    distanceLy: 5_700,
    radiusKm: 4.1e9,
    coreColor: '#f2c179',
    outerColor: '#356c78',
    accentColor: '#9adfd6',
    description: 'Young open cluster and towering gas pillars (M16) in Serpens.',
    worldPos: scaleVec3(raDecToUnitVec(274.700, -13.790), galacticLyToWorldKm(5_700)),
  },
  {
    id: 'crab-nebula',
    name: 'Crab Nebula',
    raDeg: 83.6331,
    decDeg: 22.0145,
    distanceLy: 6_500,
    radiusKm: 3.1e9,
    coreColor: '#8ad8ff',
    outerColor: '#b35c44',
    accentColor: '#d9f4ff',
    description: 'Supernova remnant (M1) energized by a rapidly spinning pulsar.',
    worldPos: scaleVec3(raDecToUnitVec(83.6331, 22.0145), galacticLyToWorldKm(6_500)),
  },
  {
    id: 'lagoon-nebula',
    name: 'Lagoon Nebula',
    raDeg: 270.9219,
    decDeg: -24.3802,
    distanceLy: 4_100,
    radiusKm: 4.0e9,
    coreColor: '#ff7fa0',
    outerColor: '#5a3f7a',
    accentColor: '#ffd1dc',
    description: 'Giant interstellar H II cloud (M8) spanning the Sagittarius arm.',
    worldPos: scaleVec3(raDecToUnitVec(270.9219, -24.3802), galacticLyToWorldKm(4_100)),
  },
];

export interface GalileanMoonOrbit {
  id: string;
  semiMajorKm: number;
  periodDays: number;
  inclinationDeg: number;
  phaseOffsetRad: number;
}

export const GALILEAN_MOON_ORBITS: readonly GalileanMoonOrbit[] = [
  { id: 'io', semiMajorKm: 421_700, periodDays: 1.769138, inclinationDeg: 0.05, phaseOffsetRad: 0.4 },
  { id: 'europa', semiMajorKm: 671_034, periodDays: 3.551181, inclinationDeg: 0.47, phaseOffsetRad: 2.1 },
  { id: 'ganymede', semiMajorKm: 1_070_412, periodDays: 7.154553, inclinationDeg: 0.2, phaseOffsetRad: 4.0 },
  { id: 'callisto', semiMajorKm: 1_882_709, periodDays: 16.689018, inclinationDeg: 0.19, phaseOffsetRad: 5.3 },
];

const GALILEAN_ORBIT_MAP = new Map<string, GalileanMoonOrbit>(
  GALILEAN_MOON_ORBITS.map((m) => [m.id, m]),
);
const NEBULA_DEF_MAP = new Map<string, NebulaDef>(NEBULA_DEFS.map((n) => [n.id, n]));

const STATIC_BODIES: readonly CelestialBodyDef[] = [
  {
    id: 'sgr-a',
    name: 'Sagittarius A*',
    kind: 'galactic-center',
    parentId: null,
    radiusKm: 1.2e7,
    color: '#ffe0a3',
    orbitColor: '#5b6d8a',
    axialTiltDeg: 0,
    rotationPeriodHours: 0,
    defaultAltitudeFactor: 6000,
    description: 'Supermassive black hole anchoring the core of the Milky Way.',
  },
  {
    id: 'sun',
    name: 'Sun',
    kind: 'star',
    parentId: 'sgr-a',
    radiusKm: 696_340,
    color: '#ffd27a',
    orbitColor: '#6d5e3e',
    axialTiltDeg: 7.25,
    rotationPeriodHours: 609.12,
    defaultAltitudeFactor: 5.5,
    description: 'G2V main-sequence star holding 99.86% of the Solar System mass.',
    textureKey: 'sun',
  },
  {
    id: 'mercury',
    name: 'Mercury',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 2_439.7,
    color: '#b8aea0',
    orbitColor: '#4c5261',
    axialTiltDeg: 0.03,
    rotationPeriodHours: 1407.6,
    defaultAltitudeFactor: 3.4,
    description: 'Airless innermost world with extreme diurnal swings.',
    textureKey: 'mercury',
  },
  {
    id: 'venus',
    name: 'Venus',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 6_051.8,
    color: '#ead6ad',
    orbitColor: '#6d624d',
    axialTiltDeg: 177.36,
    rotationPeriodHours: -5832.5,
    defaultAltitudeFactor: 3.4,
    description: 'Super-greenhouse world wrapped in sulfuric cloud decks.',
    textureKey: 'venus',
  },
  {
    id: 'earth',
    name: 'Earth',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: EARTH_RADIUS_KM,
    color: '#6ca6f2',
    orbitColor: '#3f5b7c',
    axialTiltDeg: 23.44,
    rotationPeriodHours: 23.934,
    defaultAltitudeFactor: 3.0,
    description: 'Our ocean world anchored at 1.00 AU from the Sun.',
    textureKey: 'earthDay',
  },
  {
    id: 'moon',
    name: 'Moon',
    kind: 'moon',
    parentId: 'earth',
    radiusKm: 1_737.4,
    color: '#cfd4dc',
    orbitColor: '#565d6a',
    axialTiltDeg: 6.68,
    rotationPeriodHours: 655.72,
    defaultAltitudeFactor: 3.6,
    description: 'Earth’s natural satellite stabilizing axial obliquity and tides.',
    textureKey: 'moon',
  },
  {
    id: 'mars',
    name: 'Mars',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 3_389.5,
    color: '#d8704e',
    orbitColor: '#6f4338',
    axialTiltDeg: 25.19,
    rotationPeriodHours: 24.623,
    defaultAltitudeFactor: 3.3,
    description: 'Iron-oxide desert planet hosting Olympus Mons.',
    textureKey: 'mars',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 69_911,
    color: '#dfc096',
    orbitColor: '#665640',
    axialTiltDeg: 3.13,
    rotationPeriodHours: 9.925,
    defaultAltitudeFactor: 3.5,
    description: 'Largest gas giant, guarding the outer Solar System.',
    textureKey: 'jupiter',
  },
  {
    id: 'io',
    name: 'Io',
    kind: 'moon',
    parentId: 'jupiter',
    radiusKm: 1_821.6,
    color: '#e8cf6f',
    orbitColor: '#665b36',
    axialTiltDeg: 0.05,
    rotationPeriodHours: 42.46,
    defaultAltitudeFactor: 4.0,
    description: 'Volcanically active innermost Galilean moon of Jupiter.',
  },
  {
    id: 'europa',
    name: 'Europa',
    kind: 'moon',
    parentId: 'jupiter',
    radiusKm: 1_560.8,
    color: '#d8d5cc',
    orbitColor: '#58616e',
    axialTiltDeg: 0.1,
    rotationPeriodHours: 85.23,
    defaultAltitudeFactor: 4.0,
    description: 'Fractured icy Galilean moon harboring a subsurface ocean.',
  },
  {
    id: 'ganymede',
    name: 'Ganymede',
    kind: 'moon',
    parentId: 'jupiter',
    radiusKm: 2_634.1,
    color: '#b5aa98',
    orbitColor: '#56524c',
    axialTiltDeg: 0.33,
    rotationPeriodHours: 171.71,
    defaultAltitudeFactor: 3.8,
    description: 'Largest moon in the Solar System, generating its own magnetosphere.',
  },
  {
    id: 'callisto',
    name: 'Callisto',
    kind: 'moon',
    parentId: 'jupiter',
    radiusKm: 2_410.3,
    color: '#8a8072',
    orbitColor: '#4a4640',
    axialTiltDeg: 0.2,
    rotationPeriodHours: 400.54,
    defaultAltitudeFactor: 3.8,
    description: 'Ancient cratered outermost Galilean moon of Jupiter.',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 58_232,
    color: '#e0cf9c',
    orbitColor: '#68614a',
    axialTiltDeg: 26.73,
    rotationPeriodHours: 10.656,
    defaultAltitudeFactor: 4.0,
    description: 'Ringed giant surrounded by expansive ice-particle bands.',
    textureKey: 'saturn',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 25_362,
    color: '#91d8dd',
    orbitColor: '#3f5f63',
    axialTiltDeg: 97.77,
    rotationPeriodHours: -17.24,
    defaultAltitudeFactor: 3.6,
    description: 'Ice giant rotating nearly sideways along its orbital plane.',
    textureKey: 'uranus',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    kind: 'planet',
    parentId: 'sun',
    radiusKm: 24_622,
    color: '#5c83e8',
    orbitColor: '#374870',
    axialTiltDeg: 28.32,
    rotationPeriodHours: 16.11,
    defaultAltitudeFactor: 3.6,
    description: 'Outermost known major planet swept by supersonic winds.',
    textureKey: 'neptune',
  },
  {
    id: 'iss',
    name: 'ISS',
    kind: 'spacecraft',
    parentId: 'earth',
    radiusKm: 0.11,
    color: '#9be7ff',
    orbitColor: '#4c7b88',
    axialTiltDeg: 0,
    rotationPeriodHours: 1.54,
    defaultAltitudeFactor: 120,
    description: 'International Space Station in low Earth orbit (~420 km).',
  },
  ...NEBULA_DEFS.map((n): CelestialBodyDef => ({
    id: n.id,
    name: n.name,
    kind: 'nebula',
    parentId: 'sgr-a',
    radiusKm: n.radiusKm,
    color: n.coreColor,
    orbitColor: n.outerColor,
    axialTiltDeg: 0,
    rotationPeriodHours: 0,
    defaultAltitudeFactor: 0.55,
    description: n.description,
  })),
];

const PLANET_ENGINE_MAP: Record<string, Body> = {
  mercury: Body.Mercury,
  venus: Body.Venus,
  earth: Body.Earth,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
};

/** Maps astronomy-engine equatorial J2000 AU vector to our Y-up world km vector. */
function astroVecToWorldKm(v: { x: number; y: number; z: number }): Vec3D {
  return {
    x: v.x * KM_PER_AU,
    y: v.z * KM_PER_AU,
    z: -v.y * KM_PER_AU,
  };
}

/** Simple deterministic hash for spreading asteroid angles around Earth's shell. */
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

export class CosmicClock {
  private simTimeMs: number;
  private presetIndex = 0;
  private paused = false;

  constructor(initialTimeMs = Date.now()) {
    this.simTimeMs = initialTimeMs;
  }

  public advance(dtSec: number): void {
    if (this.paused || !Number.isFinite(dtSec) || dtSec <= 0) return;
    const clampedDt = Math.min(dtSec, 0.25);
    this.simTimeMs += clampedDt * this.getMultiplier() * 1000;
  }

  public getDate(): Date {
    return new Date(this.simTimeMs);
  }

  public getTimeMs(): number {
    return this.simTimeMs;
  }

  public setTimeMs(ms: number): void {
    if (Number.isFinite(ms)) this.simTimeMs = ms;
  }

  public jumpToNow(): void {
    this.simTimeMs = Date.now();
    this.presetIndex = 0;
    this.paused = false;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    return this.paused;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public getPreset(): TimeScalePreset {
    return TIME_SCALE_PRESETS[this.presetIndex];
  }

  public getMultiplier(): number {
    return this.paused ? 0 : TIME_SCALE_PRESETS[this.presetIndex].multiplier;
  }

  public stepPreset(direction: -1 | 1): TimeScalePreset {
    this.presetIndex = Math.max(
      0,
      Math.min(TIME_SCALE_PRESETS.length - 1, this.presetIndex + direction),
    );
    return TIME_SCALE_PRESETS[this.presetIndex];
  }

  public setPresetById(id: string): void {
    const idx = TIME_SCALE_PRESETS.findIndex((p) => p.id === id);
    if (idx >= 0) this.presetIndex = idx;
  }
}

export class CelestialRegistry {
  private states = new Map<string, CelestialBodyState>();
  private asteroids: AsteroidItem[] = [];

  constructor() {
    this.update(new Date());
  }

  public setAsteroids(items: AsteroidItem[]): void {
    this.asteroids = items.slice(0, 48);
  }

  public getBody(id: string): CelestialBodyState | undefined {
    return this.states.get(id);
  }

  public getAllBodies(): CelestialBodyState[] {
    return Array.from(this.states.values());
  }

  public getMajorBodies(): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.kind !== 'asteroid');
  }

  public getAsteroids(): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.kind === 'asteroid');
  }

  public getNebulae(): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.kind === 'nebula');
  }

  /** Computes fresh Float64 world coordinates for all bodies at the given simulation Date. */
  public update(date: Date, issTelemetry?: IssTelemetry | null): void {
    const earthVec = astroVecToWorldKm(HelioVector(Body.Earth, date));
    const jupiterVec = astroVecToWorldKm(HelioVector(Body.Jupiter, date));
    const daysSinceEpoch = date.getTime() / MS_PER_DAY;

    for (const def of STATIC_BODIES) {
      let worldPos: Vec3D = { x: 0, y: 0, z: 0 };
      let orbitRadiusKm = 0;

      const nebDef = NEBULA_DEF_MAP.get(def.id);
      const galOrbit = GALILEAN_ORBIT_MAP.get(def.id);

      if (def.id === 'sgr-a') {
        worldPos = { ...GALACTIC_CENTER_WORLD_POS };
      } else if (nebDef) {
        worldPos = { ...nebDef.worldPos };
      } else if (def.id === 'sun') {
        worldPos = { x: 0, y: 0, z: 0 };
      } else if (def.id === 'moon') {
        const geo = astroVecToWorldKm(GeoVector(Body.Moon, date, true));
        worldPos = addVec3(earthVec, geo);
        orbitRadiusKm = Math.hypot(geo.x, geo.y, geo.z);
      } else if (galOrbit) {
        const angle = galOrbit.phaseOffsetRad + (daysSinceEpoch / galOrbit.periodDays) * Math.PI * 2;
        const incl = galOrbit.inclinationDeg * DEG2RAD;
        const r = galOrbit.semiMajorKm;
        worldPos = addVec3(jupiterVec, {
          x: Math.cos(angle) * r,
          y: Math.sin(angle) * Math.sin(incl) * r,
          z: Math.sin(angle) * Math.cos(incl) * r,
        });
        orbitRadiusKm = r;
      } else if (def.id === 'iss') {
        const altKm = issTelemetry?.altitudeKm ?? 420;
        const r = EARTH_RADIUS_KM + altKm;
        const latRad = (issTelemetry?.latitude ?? 0) * DEG2RAD;
        const lonRad = (issTelemetry?.longitude ?? 0) * DEG2RAD;
        const fallbackPhase = (date.getTime() / (92.9 * 60_000)) * Math.PI * 2;
        const useLive = issTelemetry !== null && issTelemetry !== undefined;
        const phi = useLive ? lonRad : fallbackPhase;
        const theta = useLive ? latRad : Math.sin(fallbackPhase) * (51.6 * DEG2RAD);
        worldPos = addVec3(earthVec, {
          x: r * Math.cos(theta) * Math.cos(phi),
          y: r * Math.sin(theta),
          z: -r * Math.cos(theta) * Math.sin(phi),
        });
        orbitRadiusKm = r;
      } else {
        const astroBody = PLANET_ENGINE_MAP[def.id];
        if (astroBody) {
          worldPos = astroVecToWorldKm(HelioVector(astroBody, date));
          orbitRadiusKm = Math.hypot(worldPos.x, worldPos.y, worldPos.z);
        }
      }

      this.states.set(def.id, {
        def,
        worldPos,
        distanceFromSunKm: Math.hypot(worldPos.x, worldPos.y, worldPos.z),
        orbitRadiusKm,
      });
    }

    // Clear stale asteroids and place active catalog NEOs around Earth's miss-distance shell
    for (const [key, val] of this.states) {
      if (val.def.kind === 'asteroid') this.states.delete(key);
    }

    for (const neo of this.asteroids) {
      const id = `neo-${neo.id}`;
      const seed = hashString(neo.id);
      const angle = seed * Math.PI * 2 + daysSinceEpoch * 0.015 * (0.5 + seed);
      const incl = (seed - 0.5) * 0.5;
      // Keep minimum visual clearance outside Moon orbit noise while honoring real distance
      const distKm = Math.max(EARTH_RADIUS_KM * 6, Math.min(neo.missDistanceKm, 45_000_000));
      const worldPos = addVec3(earthVec, {
        x: Math.cos(angle) * Math.cos(incl) * distKm,
        y: Math.sin(incl) * distKm,
        z: Math.sin(angle) * Math.cos(incl) * distKm,
      });
      const radiusKm = Math.max(0.05, (neo.diameterMaxM || 50) / 2000);

      this.states.set(id, {
        def: {
          id,
          name: neo.name,
          kind: 'asteroid',
          parentId: 'earth',
          radiusKm,
          color: neo.hazardous ? '#ff6f59' : '#9aa6ba',
          orbitColor: '#48505e',
          axialTiltDeg: 0,
          rotationPeriodHours: 8,
          defaultAltitudeFactor: 120,
          description: `Near-Earth Object (${neo.closeApproachDate})`,
        },
        worldPos,
        distanceFromSunKm: Math.hypot(worldPos.x, worldPos.y, worldPos.z),
        orbitRadiusKm: distKm,
        meta: {
          missDistanceKm: neo.missDistanceKm,
          velocityKmh: neo.velocityKmh,
          hazardous: neo.hazardous,
        },
      });
    }
  }
}
