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

export type CelestialKind = 'galactic-center' | 'star' | 'planet' | 'moon' | 'spacecraft' | 'asteroid';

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
const SGR_A_RA_RAD = 266.4168 * DEG2RAD;
const SGR_A_DEC_RAD = -29.0078 * DEG2RAD;
const SGR_A_DIR: Vec3D = normalizeVec3({
  x: Math.cos(SGR_A_DEC_RAD) * Math.cos(SGR_A_RA_RAD),
  y: Math.sin(SGR_A_DEC_RAD),
  z: -Math.cos(SGR_A_DEC_RAD) * Math.sin(SGR_A_RA_RAD),
});

export const GALACTIC_CENTER_WORLD_POS: Vec3D = scaleVec3(
  SGR_A_DIR,
  galacticLyToWorldKm(GALAXY_SUN_DISTANCE_LY),
);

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

  /** Computes fresh Float64 world coordinates for all bodies at the given simulation Date. */
  public update(date: Date, issTelemetry?: IssTelemetry | null): void {
    const earthVec = astroVecToWorldKm(HelioVector(Body.Earth, date));

    for (const def of STATIC_BODIES) {
      let worldPos: Vec3D = { x: 0, y: 0, z: 0 };
      let orbitRadiusKm = 0;

      if (def.id === 'sgr-a') {
        worldPos = { ...GALACTIC_CENTER_WORLD_POS };
      } else if (def.id === 'sun') {
        worldPos = { x: 0, y: 0, z: 0 };
      } else if (def.id === 'moon') {
        const geo = astroVecToWorldKm(GeoVector(Body.Moon, date, true));
        worldPos = addVec3(earthVec, geo);
        orbitRadiusKm = Math.hypot(geo.x, geo.y, geo.z);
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

    const daysSinceEpoch = date.getTime() / MS_PER_DAY;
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
