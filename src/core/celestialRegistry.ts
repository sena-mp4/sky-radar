/**
 * Celestial Registry & Cosmic Clock (pure TypeScript + astronomy-engine; zero Three.js/DOM).
 * Expanded known-universe catalog:
 *  - Sagittarius A* (galactic center)
 *  - Sun + 6 iconic real stars in 3D galactic coordinates
 *  - 8 planets + 5 dwarf planets (Pluto, Ceres, Eris, Haumea, Makemake)
 *  - 11 major moons (Moon, Phobos, Deimos, Io, Europa, Ganymede, Callisto, Titan, Enceladus, Triton, Charon)
 *  - 8 confirmed exoplanets in 3D galactic space
 *  - 5 fly-through volumetric nebulae
 *  - Live ISS & dynamic NASA NEO asteroids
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
  | 'dwarf'
  | 'moon'
  | 'exoplanet'
  | 'spacecraft'
  | 'asteroid';

export type SurfaceArchetype =
  | 'earth-ocean'
  | 'rocky-cratered'
  | 'martian-canyon'
  | 'icy-fractured'
  | 'volcanic-lava'
  | 'hycean-ocean'
  | 'gas-banded'
  | 'hazy-amber';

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
  archetype?: SurfaceArchetype;
  hasRings?: boolean;
  hostDistanceLy?: number;
}

export interface CelestialBodyState {
  def: CelestialBodyDef;
  worldPos: Vec3D;
  distanceFromSunKm: number;
  orbitRadiusKm: number;
  meta?: {
    missDistanceKm?: number;
    velocityKmh?: number;
    hazardous?: boolean;
  };
}

export interface TimeScalePreset {
  id: string;
  label: string;
  multiplier: number;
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

export function raDecToUnitVec(raDeg: number, decDeg: number): Vec3D {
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
    radiusKm: 4.8e10,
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
    radiusKm: 7.4e10,
    coreColor: '#ffaa75',
    outerColor: '#3f5f8f',
    accentColor: '#ffd9b0',
    description: 'Expansive star-forming complex (NGC 3372) carved by Eta Carinae.',
    worldPos: scaleVec3(raDecToUnitVec(161.265, -59.867), galacticLyToWorldKm(8_500)),
  },
  {
    id: 'eagle-nebula',
    name: 'Eagle Nebula',
    raDeg: 274.7,
    decDeg: -13.79,
    distanceLy: 5_700,
    radiusKm: 5.8e10,
    coreColor: '#f2c179',
    outerColor: '#356c78',
    accentColor: '#9adfd6',
    description: 'Young open cluster and towering gas pillars (M16) in Serpens.',
    worldPos: scaleVec3(raDecToUnitVec(274.7, -13.79), galacticLyToWorldKm(5_700)),
  },
  {
    id: 'crab-nebula',
    name: 'Crab Nebula',
    raDeg: 83.6331,
    decDeg: 22.0145,
    distanceLy: 6_500,
    radiusKm: 4.4e10,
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
    radiusKm: 5.6e10,
    coreColor: '#ff7fa0',
    outerColor: '#5a3f7a',
    accentColor: '#ffd1dc',
    description: 'Giant interstellar H II cloud (M8) spanning the Sagittarius arm.',
    worldPos: scaleVec3(raDecToUnitVec(270.9219, -24.3802), galacticLyToWorldKm(4_100)),
  },
];

export interface KeplerOrbitSpec {
  id: string;
  parentId: string;
  semiMajorKm: number;
  eccentricity: number;
  periodDays: number;
  inclinationDeg: number;
  phaseOffsetRad: number;
}

/** Dwarf planet heliocentric Keplerian orbits (authentic AU scale, inclination, eccentricity). */
export const DWARF_PLANET_ORBITS: readonly KeplerOrbitSpec[] = [
  { id: 'ceres', parentId: 'sun', semiMajorKm: 2.768 * KM_PER_AU, eccentricity: 0.076, periodDays: 1_681.6, inclinationDeg: 10.59, phaseOffsetRad: 0.8 },
  { id: 'pluto', parentId: 'sun', semiMajorKm: 39.48 * KM_PER_AU, eccentricity: 0.249, periodDays: 90_560, inclinationDeg: 17.16, phaseOffsetRad: 2.6 },
  { id: 'haumea', parentId: 'sun', semiMajorKm: 43.13 * KM_PER_AU, eccentricity: 0.195, periodDays: 103_774, inclinationDeg: 28.21, phaseOffsetRad: 4.1 },
  { id: 'makemake', parentId: 'sun', semiMajorKm: 45.43 * KM_PER_AU, eccentricity: 0.161, periodDays: 111_845, inclinationDeg: 28.98, phaseOffsetRad: 5.2 },
  { id: 'eris', parentId: 'sun', semiMajorKm: 67.78 * KM_PER_AU, eccentricity: 0.441, periodDays: 203_830, inclinationDeg: 44.04, phaseOffsetRad: 1.4 },
];

export interface GalileanMoonOrbit {
  id: string;
  parentId: string;
  semiMajorKm: number;
  periodDays: number;
  inclinationDeg: number;
  phaseOffsetRad: number;
}

/** All 10 major moons orbiting Mars, Jupiter, Saturn, Neptune, plus Charon around Pluto. */
export const MAJOR_MOON_ORBITS: readonly GalileanMoonOrbit[] = [
  { id: 'phobos', parentId: 'mars', semiMajorKm: 9_376, periodDays: 0.3189, inclinationDeg: 1.09, phaseOffsetRad: 0.3 },
  { id: 'deimos', parentId: 'mars', semiMajorKm: 23_463, periodDays: 1.263, inclinationDeg: 0.93, phaseOffsetRad: 2.5 },
  { id: 'io', parentId: 'jupiter', semiMajorKm: 421_700, periodDays: 1.769138, inclinationDeg: 0.05, phaseOffsetRad: 0.4 },
  { id: 'europa', parentId: 'jupiter', semiMajorKm: 671_034, periodDays: 3.551181, inclinationDeg: 0.47, phaseOffsetRad: 2.1 },
  { id: 'ganymede', parentId: 'jupiter', semiMajorKm: 1_070_412, periodDays: 7.154553, inclinationDeg: 0.2, phaseOffsetRad: 4.0 },
  { id: 'callisto', parentId: 'jupiter', semiMajorKm: 1_882_709, periodDays: 16.689018, inclinationDeg: 0.19, phaseOffsetRad: 5.3 },
  { id: 'enceladus', parentId: 'saturn', semiMajorKm: 238_040, periodDays: 1.3702, inclinationDeg: 0.02, phaseOffsetRad: 1.1 },
  { id: 'titan', parentId: 'saturn', semiMajorKm: 1_221_870, periodDays: 15.945, inclinationDeg: 0.35, phaseOffsetRad: 3.7 },
  { id: 'triton', parentId: 'neptune', semiMajorKm: 354_759, periodDays: -5.877, inclinationDeg: 23.0, phaseOffsetRad: 0.9 },
  { id: 'charon', parentId: 'pluto', semiMajorKm: 19_591, periodDays: 6.387, inclinationDeg: 0.08, phaseOffsetRad: 1.8 },
];

export const GALILEAN_MOON_ORBITS: readonly GalileanMoonOrbit[] = MAJOR_MOON_ORBITS.filter(
  (m) => m.parentId === 'jupiter',
);

export interface StarPlacement {
  id: string;
  raDeg: number;
  decDeg: number;
  distanceLy: number;
  worldPos: Vec3D;
}

export const ICONIC_STAR_PLACEMENTS: readonly StarPlacement[] = [
  { id: 'alpha-centauri', raDeg: 219.902, decDeg: -60.834, distanceLy: 4.37, worldPos: scaleVec3(raDecToUnitVec(219.902, -60.834), galacticLyToWorldKm(4.37)) },
  { id: 'sirius-a', raDeg: 101.287, decDeg: -16.716, distanceLy: 8.6, worldPos: scaleVec3(raDecToUnitVec(101.287, -16.716), galacticLyToWorldKm(8.6)) },
  { id: 'vega', raDeg: 279.234, decDeg: 38.784, distanceLy: 25.04, worldPos: scaleVec3(raDecToUnitVec(279.234, 38.784), galacticLyToWorldKm(25.04)) },
  { id: 'betelgeuse', raDeg: 88.793, decDeg: 7.407, distanceLy: 548, worldPos: scaleVec3(raDecToUnitVec(88.793, 7.407), galacticLyToWorldKm(548)) },
  { id: 'rigel', raDeg: 78.634, decDeg: -8.202, distanceLy: 863, worldPos: scaleVec3(raDecToUnitVec(78.634, -8.202), galacticLyToWorldKm(863)) },
  { id: 'polaris', raDeg: 37.955, decDeg: 89.264, distanceLy: 433, worldPos: scaleVec3(raDecToUnitVec(37.955, 89.264), galacticLyToWorldKm(433)) },
];

export interface ExoplanetPlacement {
  id: string;
  raDeg: number;
  decDeg: number;
  distanceLy: number;
  worldPos: Vec3D;
}

export const EXOPLANET_PLACEMENTS: readonly ExoplanetPlacement[] = [
  { id: 'proxima-b', raDeg: 217.429, decDeg: -62.679, distanceLy: 4.24, worldPos: scaleVec3(raDecToUnitVec(217.429, -62.679), galacticLyToWorldKm(4.24)) },
  { id: 'trappist-1e', raDeg: 346.622, decDeg: -5.041, distanceLy: 40.66, worldPos: scaleVec3(raDecToUnitVec(346.622, -5.041), galacticLyToWorldKm(40.66)) },
  { id: 'kepler-186f', raDeg: 298.653, decDeg: 43.955, distanceLy: 582, worldPos: scaleVec3(raDecToUnitVec(298.653, 43.955), galacticLyToWorldKm(582)) },
  { id: 'kepler-452b', raDeg: 296.004, decDeg: 44.278, distanceLy: 1_799, worldPos: scaleVec3(raDecToUnitVec(296.004, 44.278), galacticLyToWorldKm(1_799)) },
  { id: '55-cancri-e', raDeg: 133.149, decDeg: 28.331, distanceLy: 41.0, worldPos: scaleVec3(raDecToUnitVec(133.149, 28.331), galacticLyToWorldKm(41.0)) },
  { id: 'hd-189733-b', raDeg: 300.182, decDeg: 22.711, distanceLy: 64.5, worldPos: scaleVec3(raDecToUnitVec(300.182, 22.711), galacticLyToWorldKm(64.5)) },
  { id: 'k2-18-b', raDeg: 172.56, decDeg: 7.588, distanceLy: 124, worldPos: scaleVec3(raDecToUnitVec(172.56, 7.588), galacticLyToWorldKm(124)) },
  { id: '51-pegasi-b', raDeg: 344.367, decDeg: 20.769, distanceLy: 50.6, worldPos: scaleVec3(raDecToUnitVec(344.367, 20.769), galacticLyToWorldKm(50.6)) },
];

const DWARF_ORBIT_MAP = new Map<string, KeplerOrbitSpec>(DWARF_PLANET_ORBITS.map((o) => [o.id, o]));
const MOON_ORBIT_MAP = new Map<string, GalileanMoonOrbit>(MAJOR_MOON_ORBITS.map((m) => [m.id, m]));
const STAR_POS_MAP = new Map<string, StarPlacement>(ICONIC_STAR_PLACEMENTS.map((s) => [s.id, s]));
const EXO_POS_MAP = new Map<string, ExoplanetPlacement>(EXOPLANET_PLACEMENTS.map((e) => [e.id, e]));
const NEBULA_DEF_MAP = new Map<string, NebulaDef>(NEBULA_DEFS.map((n) => [n.id, n]));

const STATIC_BODIES: readonly CelestialBodyDef[] = [
  {
    id: 'sgr-a',
    name: 'Sagittarius A*',
    kind: 'galactic-center',
    parentId: null,
    radiusKm: 1.8e9,
    color: '#ffe0a3',
    orbitColor: '#5b6d8a',
    axialTiltDeg: 0,
    rotationPeriodHours: 0,
    defaultAltitudeFactor: 65,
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
  // 8 Planets
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', parentId: 'sun', radiusKm: 2_439.7,
    color: '#b8aea0', orbitColor: '#4c5261', axialTiltDeg: 0.03, rotationPeriodHours: 1407.6,
    defaultAltitudeFactor: 3.4, description: 'Airless innermost world with extreme diurnal swings.',
    textureKey: 'mercury', archetype: 'rocky-cratered',
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', parentId: 'sun', radiusKm: 6_051.8,
    color: '#ead6ad', orbitColor: '#6d624d', axialTiltDeg: 177.36, rotationPeriodHours: -5832.5,
    defaultAltitudeFactor: 3.4, description: 'Super-greenhouse world wrapped in sulfuric cloud decks.',
    textureKey: 'venus', archetype: 'hazy-amber',
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', parentId: 'sun', radiusKm: EARTH_RADIUS_KM,
    color: '#6ca6f2', orbitColor: '#3f5b7c', axialTiltDeg: 23.44, rotationPeriodHours: 23.934,
    defaultAltitudeFactor: 3.0, description: 'Our ocean world anchored at 1.00 AU from the Sun.',
    textureKey: 'earthDay', archetype: 'earth-ocean',
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', parentId: 'sun', radiusKm: 3_389.5,
    color: '#d8704e', orbitColor: '#6f4338', axialTiltDeg: 25.19, rotationPeriodHours: 24.623,
    defaultAltitudeFactor: 3.3, description: 'Iron-oxide desert planet hosting Olympus Mons.',
    textureKey: 'mars', archetype: 'martian-canyon',
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', parentId: 'sun', radiusKm: 69_911,
    color: '#dfc096', orbitColor: '#665640', axialTiltDeg: 3.13, rotationPeriodHours: 9.925,
    defaultAltitudeFactor: 3.5, description: 'Largest gas giant, guarding the outer Solar System.',
    textureKey: 'jupiter', archetype: 'gas-banded',
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', parentId: 'sun', radiusKm: 58_232,
    color: '#e0cf9c', orbitColor: '#68614a', axialTiltDeg: 26.73, rotationPeriodHours: 10.656,
    defaultAltitudeFactor: 4.1, description: 'Ringed giant surrounded by expansive ice-particle bands.',
    textureKey: 'saturn', archetype: 'gas-banded', hasRings: true,
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', parentId: 'sun', radiusKm: 25_362,
    color: '#91d8dd', orbitColor: '#3f5f63', axialTiltDeg: 97.77, rotationPeriodHours: -17.24,
    defaultAltitudeFactor: 3.7, description: 'Ice giant rotating nearly sideways with delicate vertical rings.',
    textureKey: 'uranus', archetype: 'gas-banded', hasRings: true,
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', parentId: 'sun', radiusKm: 24_622,
    color: '#5c83e8', orbitColor: '#374870', axialTiltDeg: 28.32, rotationPeriodHours: 16.11,
    defaultAltitudeFactor: 3.6, description: 'Outermost major planet swept by supersonic winds.',
    textureKey: 'neptune', archetype: 'gas-banded',
  },
  // 5 Dwarf Planets
  {
    id: 'ceres', name: 'Ceres', kind: 'dwarf', parentId: 'sun', radiusKm: 473,
    color: '#a3a8b0', orbitColor: '#4a505c', axialTiltDeg: 4.0, rotationPeriodHours: 9.07,
    defaultAltitudeFactor: 3.8, description: 'Largest object in the asteroid belt between Mars and Jupiter.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', parentId: 'sun', radiusKm: 1_188.3,
    color: '#c9b39f', orbitColor: '#5c4e44', axialTiltDeg: 122.5, rotationPeriodHours: -153.3,
    defaultAltitudeFactor: 3.8, description: 'Icy Kuiper Belt dwarf planet featuring Tombaugh Regio.',
    archetype: 'icy-fractured',
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', parentId: 'sun', radiusKm: 816,
    color: '#cfd8df', orbitColor: '#4e5863', axialTiltDeg: 28.2, rotationPeriodHours: 3.92,
    defaultAltitudeFactor: 4.0, description: 'Rapidly spinning ellipsoid dwarf planet in the Kuiper Belt.',
    archetype: 'icy-fractured',
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', parentId: 'sun', radiusKm: 715,
    color: '#c48f70', orbitColor: '#594238', axialTiltDeg: 29.0, rotationPeriodHours: 22.8,
    defaultAltitudeFactor: 4.0, description: 'Reddish methane-ice dwarf planet discovered near Easter.',
    archetype: 'martian-canyon',
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', parentId: 'sun', radiusKm: 1_163,
    color: '#d4dce6', orbitColor: '#4f5866', axialTiltDeg: 78.0, rotationPeriodHours: 25.9,
    defaultAltitudeFactor: 4.0, description: 'Most massive known scattered-disc dwarf planet beyond Neptune.',
    archetype: 'icy-fractured',
  },
  // 11 Major Moons (Earth + Mars + Jupiter + Saturn + Neptune + Pluto's Charon)
  {
    id: 'moon', name: 'Moon', kind: 'moon', parentId: 'earth', radiusKm: 1_737.4,
    color: '#cfd4dc', orbitColor: '#565d6a', axialTiltDeg: 6.68, rotationPeriodHours: 655.72,
    defaultAltitudeFactor: 3.6, description: 'Earth’s natural satellite stabilizing axial obliquity and tides.',
    textureKey: 'moon', archetype: 'rocky-cratered',
  },
  {
    id: 'phobos', name: 'Phobos', kind: 'moon', parentId: 'mars', radiusKm: 11.3,
    color: '#8e7f72', orbitColor: '#54463c', axialTiltDeg: 0, rotationPeriodHours: 7.65,
    defaultAltitudeFactor: 5.5, description: 'Innermost Martian moon scarred by Stickney crater.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'deimos', name: 'Deimos', kind: 'moon', parentId: 'mars', radiusKm: 6.2,
    color: '#9e9082', orbitColor: '#54463c', axialTiltDeg: 0, rotationPeriodHours: 30.3,
    defaultAltitudeFactor: 6.0, description: 'Small smooth outer moon slowly drifting away from Mars.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'io', name: 'Io', kind: 'moon', parentId: 'jupiter', radiusKm: 1_821.6,
    color: '#e8cf6f', orbitColor: '#665b36', axialTiltDeg: 0.05, rotationPeriodHours: 42.46,
    defaultAltitudeFactor: 4.0, description: 'Volcanically active innermost Galilean moon of Jupiter.',
    archetype: 'volcanic-lava',
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', parentId: 'jupiter', radiusKm: 1_560.8,
    color: '#d8d5cc', orbitColor: '#58616e', axialTiltDeg: 0.1, rotationPeriodHours: 85.23,
    defaultAltitudeFactor: 4.0, description: 'Fractured icy Galilean moon harboring a subsurface ocean.',
    archetype: 'icy-fractured',
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', parentId: 'jupiter', radiusKm: 2_634.1,
    color: '#b5aa98', orbitColor: '#56524c', axialTiltDeg: 0.33, rotationPeriodHours: 171.71,
    defaultAltitudeFactor: 3.8, description: 'Largest moon in the Solar System, generating its own magnetosphere.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'callisto', name: 'Callisto', kind: 'moon', parentId: 'jupiter', radiusKm: 2_410.3,
    color: '#8a8072', orbitColor: '#4a4640', axialTiltDeg: 0.2, rotationPeriodHours: 400.54,
    defaultAltitudeFactor: 3.8, description: 'Ancient cratered outermost Galilean moon of Jupiter.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'enceladus', name: 'Enceladus', kind: 'moon', parentId: 'saturn', radiusKm: 252.1,
    color: '#d9eef5', orbitColor: '#4a6875', axialTiltDeg: 0, rotationPeriodHours: 32.9,
    defaultAltitudeFactor: 4.8, description: 'Cryovolcanic Saturnian moon venting icy plumes into the E ring.',
    archetype: 'icy-fractured',
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', parentId: 'saturn', radiusKm: 2_574.7,
    color: '#d9a45b', orbitColor: '#664f2e', axialTiltDeg: 0.3, rotationPeriodHours: 382.7,
    defaultAltitudeFactor: 3.8, description: 'Hazy methane-cloud moon hosting liquid hydrocarbon seas.',
    archetype: 'hazy-amber',
  },
  {
    id: 'triton', name: 'Triton', kind: 'moon', parentId: 'neptune', radiusKm: 1_353.4,
    color: '#b5c4d6', orbitColor: '#46586e', axialTiltDeg: 156.8, rotationPeriodHours: -141.0,
    defaultAltitudeFactor: 3.9, description: 'Retrograde captured Kuiper moon erupting nitrogen geysers.',
    archetype: 'icy-fractured',
  },
  {
    id: 'charon', name: 'Charon', kind: 'moon', parentId: 'pluto', radiusKm: 606,
    color: '#9aa0a8', orbitColor: '#4f5259', axialTiltDeg: 0, rotationPeriodHours: 153.3,
    defaultAltitudeFactor: 4.2, description: 'Pluto’s massive tidally locked companion forming a binary pair.',
    archetype: 'rocky-cratered',
  },
  // 6 Iconic Real Stars in 3D Galactic Coordinates
  {
    id: 'alpha-centauri', name: 'Alpha Centauri', kind: 'star', parentId: 'sgr-a', radiusKm: 8.5e8,
    color: '#ffdf9e', orbitColor: '#6d5e3e', axialTiltDeg: 0, rotationPeriodHours: 500,
    defaultAltitudeFactor: 6.5, description: 'Closest star system to the Sun (4.37 ly away).',
    hostDistanceLy: 4.37,
  },
  {
    id: 'sirius-a', name: 'Sirius A', kind: 'star', parentId: 'sgr-a', radiusKm: 1.2e9,
    color: '#c9e6ff', orbitColor: '#4c6d8a', axialTiltDeg: 0, rotationPeriodHours: 240,
    defaultAltitudeFactor: 6.5, description: 'Brightest star in Earth’s night sky (A1V, 8.6 ly).',
    hostDistanceLy: 8.6,
  },
  {
    id: 'vega', name: 'Vega', kind: 'star', parentId: 'sgr-a', radiusKm: 1.6e9,
    color: '#b8dcff', orbitColor: '#476585', axialTiltDeg: 0, rotationPeriodHours: 12.5,
    defaultAltitudeFactor: 6.5, description: 'Rapidly spinning blue-white star in Lyra (25.0 ly).',
    hostDistanceLy: 25.04,
  },
  {
    id: 'betelgeuse', name: 'Betelgeuse', kind: 'star', parentId: 'sgr-a', radiusKm: 4.5e9,
    color: '#ff8a56', orbitColor: '#7a402c', axialTiltDeg: 0, rotationPeriodHours: 900,
    defaultAltitudeFactor: 6.0, description: 'Red supergiant in Orion nearing the end of its life (548 ly).',
    hostDistanceLy: 548,
  },
  {
    id: 'rigel', name: 'Rigel', kind: 'star', parentId: 'sgr-a', radiusKm: 3.0e9,
    color: '#9ad0ff', orbitColor: '#406088', axialTiltDeg: 0, rotationPeriodHours: 160,
    defaultAltitudeFactor: 6.2, description: 'Luminous blue supergiant illuminating the Orion complex (863 ly).',
    hostDistanceLy: 863,
  },
  {
    id: 'polaris', name: 'Polaris', kind: 'star', parentId: 'sgr-a', radiusKm: 2.2e9,
    color: '#ffebc2', orbitColor: '#6d6346', axialTiltDeg: 0, rotationPeriodHours: 400,
    defaultAltitudeFactor: 6.2, description: 'North Star Cepheid variable anchoring celestial navigation (433 ly).',
    hostDistanceLy: 433,
  },
  // 8 Confirmed Exoplanets (visitable landing/dive-capable ASCII worlds)
  {
    id: 'proxima-b', name: 'Proxima Centauri b', kind: 'exoplanet', parentId: 'alpha-centauri', radiusKm: 7_400,
    color: '#c9886b', orbitColor: '#6b473a', axialTiltDeg: 5, rotationPeriodHours: 268.0,
    defaultAltitudeFactor: 3.4, description: 'Habitable-zone rocky world orbiting Proxima Centauri (4.24 ly).',
    archetype: 'martian-canyon', hostDistanceLy: 4.24,
  },
  {
    id: 'trappist-1e', name: 'TRAPPIST-1e', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 5_860,
    color: '#5fa8c9', orbitColor: '#36586e', axialTiltDeg: 3, rotationPeriodHours: 146.4,
    defaultAltitudeFactor: 3.3, description: 'Temperate Earth-sized ocean world in the TRAPPIST-1 chain (40.7 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 40.66,
  },
  {
    id: 'kepler-186f', name: 'Kepler-186f', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 7_450,
    color: '#ba634f', orbitColor: '#663c33', axialTiltDeg: 14, rotationPeriodHours: 312.0,
    defaultAltitudeFactor: 3.4, description: 'Crimson-lit habitable-zone super-Earth around an M-dwarf (582 ly).',
    archetype: 'martian-canyon', hostDistanceLy: 582,
  },
  {
    id: 'kepler-452b', name: 'Kepler-452b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 10_200,
    color: '#6ca89a', orbitColor: '#3e6159', axialTiltDeg: 21, rotationPeriodHours: 32.0,
    defaultAltitudeFactor: 3.4, description: 'Older Earth cousin orbiting a Sun-like star in Cygnus (1,799 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 1_799,
  },
  {
    id: '55-cancri-e', name: '55 Cancri e', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 11_950,
    color: '#ff7d38', orbitColor: '#7a3d1f', axialTiltDeg: 0, rotationPeriodHours: 17.7,
    defaultAltitudeFactor: 3.4, description: 'Ultra-hot tidally locked lava super-Earth glowing with magma (41 ly).',
    archetype: 'volcanic-lava', hostDistanceLy: 41.0,
  },
  {
    id: 'hd-189733-b', name: 'HD 189733 b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 80_000,
    color: '#3f76d8', orbitColor: '#294885', axialTiltDeg: 1.5, rotationPeriodHours: 53.3,
    defaultAltitudeFactor: 3.8, description: 'Deep cobalt hot Jupiter swept by supersonic silicate glass rain (64.5 ly).',
    archetype: 'gas-banded', hostDistanceLy: 64.5,
  },
  {
    id: 'k2-18-b', name: 'K2-18 b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 16_600,
    color: '#4c9eb8', orbitColor: '#2c5b6b', axialTiltDeg: 8, rotationPeriodHours: 48.0,
    defaultAltitudeFactor: 3.5, description: 'Hycean candidate world shrouded in hydrogen atmosphere over global seas (124 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 124,
  },
  {
    id: '51-pegasi-b', name: '51 Pegasi b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 135_000,
    color: '#d99e57', orbitColor: '#6e522e', axialTiltDeg: 4, rotationPeriodHours: 101.5,
    defaultAltitudeFactor: 3.9, description: 'First discovered exoplanet orbiting a Sun-like star (50.6 ly).',
    archetype: 'gas-banded', hostDistanceLy: 50.6,
  },
  // Live ISS
  {
    id: 'iss', name: 'ISS', kind: 'spacecraft', parentId: 'earth', radiusKm: 0.11,
    color: '#9be7ff', orbitColor: '#4c7b88', axialTiltDeg: 0, rotationPeriodHours: 1.54,
    defaultAltitudeFactor: 120, description: 'International Space Station in low Earth orbit (~420 km).',
  },
  // 5 Volumetric Nebulae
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

function astroVecToWorldKm(v: { x: number; y: number; z: number }): Vec3D {
  return {
    x: v.x * KM_PER_AU,
    y: v.z * KM_PER_AU,
    z: -v.y * KM_PER_AU,
  };
}

function solveKeplerPos(spec: KeplerOrbitSpec, daysSinceEpoch: number): Vec3D {
  const meanAnomaly = spec.phaseOffsetRad + (daysSinceEpoch / spec.periodDays) * Math.PI * 2;
  // Two-step Newton approximation for eccentric anomaly
  const e = spec.eccentricity;
  let E = meanAnomaly;
  for (let i = 0; i < 3; i++) {
    E -= (E - e * Math.sin(E) - meanAnomaly) / (1 - e * Math.cos(E));
  }
  const xOrb = spec.semiMajorKm * (Math.cos(E) - e);
  const zOrb = spec.semiMajorKm * Math.sqrt(Math.max(0, 1 - e * e)) * Math.sin(E);
  const incl = spec.inclinationDeg * DEG2RAD;
  return {
    x: xOrb,
    y: zOrb * Math.sin(incl),
    z: zOrb * Math.cos(incl),
  };
}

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

  public getByKind(kind: CelestialKind): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.kind === kind);
  }

  public update(date: Date, issTelemetry?: IssTelemetry | null): void {
    const daysSinceEpoch = date.getTime() / MS_PER_DAY;
    const planetPos = new Map<string, Vec3D>();

    for (const [id, astroBody] of Object.entries(PLANET_ENGINE_MAP)) {
      planetPos.set(id, astroVecToWorldKm(HelioVector(astroBody, date)));
    }
    const earthVec = planetPos.get('earth')!;

    // Compute dwarf planet positions first so Charon can orbit Pluto cleanly
    const dwarfPos = new Map<string, Vec3D>();
    for (const spec of DWARF_PLANET_ORBITS) {
      dwarfPos.set(spec.id, solveKeplerPos(spec, daysSinceEpoch));
    }

    for (const def of STATIC_BODIES) {
      let worldPos: Vec3D = { x: 0, y: 0, z: 0 };
      let orbitRadiusKm = 0;

      const nebDef = NEBULA_DEF_MAP.get(def.id);
      const dwarfOrbit = DWARF_ORBIT_MAP.get(def.id);
      const moonOrbit = MOON_ORBIT_MAP.get(def.id);
      const starPlace = STAR_POS_MAP.get(def.id);
      const exoPlace = EXO_POS_MAP.get(def.id);

      if (def.id === 'sgr-a') {
        worldPos = { ...GALACTIC_CENTER_WORLD_POS };
      } else if (nebDef) {
        worldPos = { ...nebDef.worldPos };
      } else if (starPlace) {
        worldPos = { ...starPlace.worldPos };
      } else if (exoPlace) {
        worldPos = { ...exoPlace.worldPos };
      } else if (def.id === 'sun') {
        worldPos = { x: 0, y: 0, z: 0 };
      } else if (def.id === 'moon') {
        const geo = astroVecToWorldKm(GeoVector(Body.Moon, date, true));
        worldPos = addVec3(earthVec, geo);
        orbitRadiusKm = Math.hypot(geo.x, geo.y, geo.z);
      } else if (moonOrbit) {
        const parentPos =
          planetPos.get(moonOrbit.parentId) ??
          dwarfPos.get(moonOrbit.parentId) ??
          { x: 0, y: 0, z: 0 };
        const angle =
          moonOrbit.phaseOffsetRad + (daysSinceEpoch / moonOrbit.periodDays) * Math.PI * 2;
        const incl = moonOrbit.inclinationDeg * DEG2RAD;
        const r = moonOrbit.semiMajorKm;
        worldPos = addVec3(parentPos, {
          x: Math.cos(angle) * r,
          y: Math.sin(angle) * Math.sin(incl) * r,
          z: Math.sin(angle) * Math.cos(incl) * r,
        });
        orbitRadiusKm = r;
      } else if (dwarfOrbit) {
        worldPos = dwarfPos.get(dwarfOrbit.id)!;
        orbitRadiusKm = Math.hypot(worldPos.x, worldPos.y, worldPos.z);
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
        const pPos = planetPos.get(def.id);
        if (pPos) {
          worldPos = pPos;
          orbitRadiusKm = Math.hypot(pPos.x, pPos.y, pPos.z);
        }
      }

      this.states.set(def.id, {
        def,
        worldPos,
        distanceFromSunKm: Math.hypot(worldPos.x, worldPos.y, worldPos.z),
        orbitRadiusKm,
      });
    }

    for (const [key, val] of this.states) {
      if (val.def.kind === 'asteroid') this.states.delete(key);
    }

    for (const neo of this.asteroids) {
      const id = `neo-${neo.id}`;
      const seed = hashString(neo.id);
      const angle = seed * Math.PI * 2 + daysSinceEpoch * 0.015 * (0.5 + seed);
      const incl = (seed - 0.5) * 0.5;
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
          archetype: 'rocky-cratered',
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
