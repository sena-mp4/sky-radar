/**
 * Celestial Registry & Cosmic Clock (pure TypeScript + astronomy-engine; zero Three.js/DOM).
 * Full-galaxy catalog (~76 static navigable destinations + dynamic NASA NEOs):
 *  - Sagittarius A* (supermassive Gargantua black hole)
 *  - Sun + 15 iconic stars & exotic objects (including Cygnus X-1 & Crab Pulsar)
 *  - 8 planets + 7 dwarf/belt worlds (Ceres, Vesta, Pluto, Haumea, Makemake, Eris, Sedna)
 *  - 17 major moons (Earth, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto)
 *  - 14 confirmed exoplanets (full TRAPPIST-1 subset, ocean/lava/glass-rain/pulsar worlds)
 *  - 12 deep-sky galactic landmarks (8 nebulae, 3 star clusters, Andromeda M31 near outer rim)
 *  - Live ISS & dynamic NASA NEO asteroids (normalized navigable display radii)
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
  | 'comet'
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

export type DeepSkyKind = 'nebula' | 'cluster' | 'galaxy';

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
  spectralClass?: string;
  blackHoleKind?: 'supermassive' | 'stellar';
  isPulsar?: boolean;
  deepSkyKind?: DeepSkyKind;
  galaxyArchetype?: GalaxyArchetype;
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
    diameterMinM?: number;
    diameterMaxM?: number;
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

export type GalaxyArchetype = 'spiral' | 'open-spiral' | 'irregular' | 'edge-on' | 'interacting';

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
  deepSkyKind: DeepSkyKind;
  galaxyArchetype?: GalaxyArchetype;
}

const placeGalactic = (raDeg: number, decDeg: number, distanceLy: number): Vec3D =>
  addVec3(
    GALACTIC_CENTER_WORLD_POS,
    scaleVec3(raDecToUnitVec(raDeg, decDeg), galacticLyToWorldKm(distanceLy)),
  );

const M31_WORLD_POS: Vec3D = placeGalactic(10.6847, 41.2688, 2_540_000);

export const NEBULA_DEFS: readonly NebulaDef[] = [
  // 8 Volumetric Emission & Planetary Nebulae
  {
    id: 'orion-nebula',
    name: 'Orion Nebula (M42)',
    raDeg: 83.8221,
    decDeg: -5.3911,
    distanceLy: 1_344,
    radiusKm: 5.2e10,
    coreColor: '#ff96b8',
    outerColor: '#4358a8',
    accentColor: '#9ce6ff',
    description: 'Diffuse emission nursery (M42) illuminated by the Trapezium cluster.',
    worldPos: scaleVec3(raDecToUnitVec(83.8221, -5.3911), galacticLyToWorldKm(1_344)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'carina-nebula',
    name: 'Carina Nebula',
    raDeg: 161.265,
    decDeg: -59.867,
    distanceLy: 8_500,
    radiusKm: 7.8e10,
    coreColor: '#ffad70',
    outerColor: '#36588c',
    accentColor: '#ffddb3',
    description: 'Expansive star-forming complex (NGC 3372) sculpted by Eta Carinae.',
    worldPos: scaleVec3(raDecToUnitVec(161.265, -59.867), galacticLyToWorldKm(8_500)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'eagle-nebula',
    name: 'Eagle Nebula (M16)',
    raDeg: 274.7,
    decDeg: -13.79,
    distanceLy: 5_700,
    radiusKm: 6.2e10,
    coreColor: '#f5c376',
    outerColor: '#2d6878',
    accentColor: '#9ee8dc',
    description: 'Pillars of Creation star-forming complex (M16) in Serpens.',
    worldPos: scaleVec3(raDecToUnitVec(274.7, -13.79), galacticLyToWorldKm(5_700)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'crab-nebula',
    name: 'Crab Nebula (M1)',
    raDeg: 83.6331,
    decDeg: 22.0145,
    distanceLy: 6_500,
    radiusKm: 4.8e10,
    coreColor: '#88dcff',
    outerColor: '#b8543d',
    accentColor: '#e0f7ff',
    description: 'Supernova remnant (M1) powered by the central Crab Pulsar.',
    worldPos: scaleVec3(raDecToUnitVec(83.6331, 22.0145), galacticLyToWorldKm(6_500)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'lagoon-nebula',
    name: 'Lagoon Nebula (M8)',
    raDeg: 270.9219,
    decDeg: -24.3802,
    distanceLy: 4_100,
    radiusKm: 5.8e10,
    coreColor: '#ff7fa0',
    outerColor: '#56397a',
    accentColor: '#ffd4e0',
    description: 'Giant H-II emission cloud (M8) spanning the Sagittarius spiral arm.',
    worldPos: scaleVec3(raDecToUnitVec(270.9219, -24.3802), galacticLyToWorldKm(4_100)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'helix-nebula',
    name: 'Helix Nebula (NGC 7293)',
    raDeg: 337.4106,
    decDeg: -20.8371,
    distanceLy: 655,
    radiusKm: 3.4e10,
    coreColor: '#7be0f0',
    outerColor: '#c95c4b',
    accentColor: '#e6f7ff',
    description: 'Nearby planetary nebula glowing like a cosmic eye in Aquarius.',
    worldPos: scaleVec3(raDecToUnitVec(337.4106, -20.8371), galacticLyToWorldKm(655)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'ring-nebula',
    name: 'Ring Nebula (M57)',
    raDeg: 283.3962,
    decDeg: 33.0292,
    distanceLy: 2_570,
    radiusKm: 3.0e10,
    coreColor: '#7ef2c8',
    outerColor: '#cf644c',
    accentColor: '#c9f2ff',
    description: 'Luminous toroidal shell of ionized gas shed by a dying star in Lyra.',
    worldPos: scaleVec3(raDecToUnitVec(283.3962, 33.0292), galacticLyToWorldKm(2_570)),
    deepSkyKind: 'nebula',
  },
  {
    id: 'rosette-nebula',
    name: 'Rosette Nebula',
    raDeg: 98.0,
    decDeg: 5.0,
    distanceLy: 5_200,
    radiusKm: 6.8e10,
    coreColor: '#ff708c',
    outerColor: '#5c3152',
    accentColor: '#9be0ff',
    description: 'Blossom-shaped H-II region (NGC 2237) hollowed by hot O-type stars.',
    worldPos: scaleVec3(raDecToUnitVec(98.0, 5.0), galacticLyToWorldKm(5_200)),
    deepSkyKind: 'nebula',
  },
  // 3 3D Spherical Star Clusters
  {
    id: 'pleiades',
    name: 'Pleiades (M45)',
    raDeg: 56.75,
    decDeg: 24.1167,
    distanceLy: 444,
    radiusKm: 2.8e10,
    coreColor: '#b8e0ff',
    outerColor: '#3a629e',
    accentColor: '#ebf6ff',
    description: 'Seven Sisters open cluster wrapped in gossamer blue reflection dust.',
    worldPos: scaleVec3(raDecToUnitVec(56.75, 24.1167), galacticLyToWorldKm(444)),
    deepSkyKind: 'cluster',
  },
  {
    id: 'omega-centauri',
    name: 'Omega Centauri',
    raDeg: 201.697,
    decDeg: -47.4795,
    distanceLy: 17_090,
    radiusKm: 6.6e10,
    coreColor: '#ffefc2',
    outerColor: '#667a9e',
    accentColor: '#fff7de',
    description: 'Largest globular cluster in the Milky Way (NGC 5139), ~10 million stars.',
    worldPos: scaleVec3(raDecToUnitVec(201.697, -47.4795), galacticLyToWorldKm(17_090)),
    deepSkyKind: 'cluster',
  },
  {
    id: 'hercules-m13',
    name: 'Hercules Cluster (M13)',
    raDeg: 250.4235,
    decDeg: 36.4613,
    distanceLy: 22_200,
    radiusKm: 5.2e10,
    coreColor: '#ffe8b8',
    outerColor: '#5c729c',
    accentColor: '#d9ecff',
    description: 'Ancient dense halo globular cluster containing hundreds of thousands of stars.',
    worldPos: scaleVec3(raDecToUnitVec(250.4235, 36.4613), galacticLyToWorldKm(22_200)),
    deepSkyKind: 'cluster',
  },
  // 6 Explorable Extragalactic Local Group 3D Galaxies
  {
    id: 'andromeda-m31',
    name: 'Andromeda Galaxy (M31)',
    raDeg: 10.6847,
    decDeg: 41.2688,
    distanceLy: 2_540_000,
    radiusKm: 3.1e11,
    coreColor: '#ffdfa8',
    outerColor: '#4868a6',
    accentColor: '#c4e0ff',
    description: 'Grand tilted barred spiral neighbor (2.54M ly) with golden bulge & dust lanes.',
    worldPos: M31_WORLD_POS,
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'spiral',
  },
  {
    id: 'triangulum-m33',
    name: 'Triangulum Galaxy (M33)',
    raDeg: 23.4621,
    decDeg: 30.6599,
    distanceLy: 2_730_000,
    radiusKm: 2.3e11,
    coreColor: '#d9ecff',
    outerColor: '#4c88d8',
    accentColor: '#9be0ff',
    description: 'Blue-white open-arm spiral galaxy in the Local Group (2.73M ly).',
    worldPos: placeGalactic(23.4621, 30.6599, 2_730_000),
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'open-spiral',
  },
  {
    id: 'lmc',
    name: 'Large Magellanic Cloud',
    raDeg: 80.8942,
    decDeg: -69.7561,
    distanceLy: 163_000,
    radiusKm: 1.9e11,
    coreColor: '#ffebf0',
    outerColor: '#567dc2',
    accentColor: '#ff8cb8',
    description: 'Luminous irregular satellite galaxy of the Milky Way (163k ly).',
    worldPos: placeGalactic(80.8942, -69.7561, 163_000),
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'irregular',
  },
  {
    id: 'smc',
    name: 'Small Magellanic Cloud',
    raDeg: 13.1583,
    decDeg: -72.8003,
    distanceLy: 200_000,
    radiusKm: 1.5e11,
    coreColor: '#e8efff',
    outerColor: '#4c6fa8',
    accentColor: '#b8dcff',
    description: 'Companion irregular dwarf galaxy bridged by the Magellanic Stream (200k ly).',
    worldPos: placeGalactic(13.1583, -72.8003, 200_000),
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'irregular',
  },
  {
    id: 'sombrero-m104',
    name: 'Sombrero Galaxy (M104)',
    raDeg: 189.9976,
    decDeg: -11.6231,
    distanceLy: 2_850_000,
    radiusKm: 2.7e11,
    coreColor: '#ffe7b3',
    outerColor: '#5c4b3a',
    accentColor: '#ffd28a',
    description: 'Edge-on blazing bulge encircled by a razor-sharp dark equatorial dust ring (31M ly true).',
    worldPos: placeGalactic(189.9976, -11.6231, 2_850_000),
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'edge-on',
  },
  {
    id: 'whirlpool-m51',
    name: 'Whirlpool Galaxy (M51)',
    raDeg: 202.4696,
    decDeg: 47.1953,
    distanceLy: 3_020_000,
    radiusKm: 2.8e11,
    coreColor: '#ffdfb8',
    outerColor: '#5278c4',
    accentColor: '#ff82ab',
    description: 'Interacting dual-core grand-design spiral with luminous tidal bridge (23M ly true).',
    worldPos: placeGalactic(202.4696, 47.1953, 3_020_000),
    deepSkyKind: 'galaxy',
    galaxyArchetype: 'interacting',
  },
];

/** 3 Iconic Dynamic Comets with sweeping solar-repelled dual ion & dust tails. */
export const COMET_ORBITS: readonly KeplerOrbitSpec[] = [
  { id: 'comet-halley', parentId: 'sun', semiMajorKm: 1.95 * KM_PER_AU, eccentricity: 0.58, periodDays: 3_200, inclinationDeg: 22.0, phaseOffsetRad: 0.65 },
  { id: 'comet-hale-bopp', parentId: 'sun', semiMajorKm: 3.15 * KM_PER_AU, eccentricity: 0.52, periodDays: 5_400, inclinationDeg: 34.0, phaseOffsetRad: 2.45 },
  { id: 'comet-neowise', parentId: 'sun', semiMajorKm: 1.38 * KM_PER_AU, eccentricity: 0.48, periodDays: 2_100, inclinationDeg: -26.5, phaseOffsetRad: 4.35 },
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

/** 7 Dwarf & belt worlds with authentic Keplerian elements. */
export const DWARF_PLANET_ORBITS: readonly KeplerOrbitSpec[] = [
  { id: 'vesta', parentId: 'sun', semiMajorKm: 2.362 * KM_PER_AU, eccentricity: 0.089, periodDays: 1_325.8, inclinationDeg: 7.14, phaseOffsetRad: 3.1 },
  { id: 'ceres', parentId: 'sun', semiMajorKm: 2.768 * KM_PER_AU, eccentricity: 0.076, periodDays: 1_681.6, inclinationDeg: 10.59, phaseOffsetRad: 0.8 },
  { id: 'pluto', parentId: 'sun', semiMajorKm: 39.48 * KM_PER_AU, eccentricity: 0.249, periodDays: 90_560, inclinationDeg: 17.16, phaseOffsetRad: 2.6 },
  { id: 'haumea', parentId: 'sun', semiMajorKm: 43.13 * KM_PER_AU, eccentricity: 0.195, periodDays: 103_774, inclinationDeg: 28.21, phaseOffsetRad: 4.1 },
  { id: 'makemake', parentId: 'sun', semiMajorKm: 45.43 * KM_PER_AU, eccentricity: 0.161, periodDays: 111_845, inclinationDeg: 28.98, phaseOffsetRad: 5.2 },
  { id: 'eris', parentId: 'sun', semiMajorKm: 67.78 * KM_PER_AU, eccentricity: 0.441, periodDays: 203_830, inclinationDeg: 44.04, phaseOffsetRad: 1.4 },
  { id: 'sedna', parentId: 'sun', semiMajorKm: 76.2 * KM_PER_AU, eccentricity: 0.18, periodDays: 245_000, inclinationDeg: 11.93, phaseOffsetRad: 0.3 },
];

export interface GalileanMoonOrbit {
  id: string;
  parentId: string;
  semiMajorKm: number;
  periodDays: number;
  inclinationDeg: number;
  phaseOffsetRad: number;
}

/** 16 non-Earth major moons (+ Earth's Moon computed via astronomy-engine = 17 total). */
export const MAJOR_MOON_ORBITS: readonly GalileanMoonOrbit[] = [
  { id: 'phobos', parentId: 'mars', semiMajorKm: 9_376, periodDays: 0.3189, inclinationDeg: 1.09, phaseOffsetRad: 0.3 },
  { id: 'deimos', parentId: 'mars', semiMajorKm: 23_463, periodDays: 1.263, inclinationDeg: 0.93, phaseOffsetRad: 2.5 },
  { id: 'io', parentId: 'jupiter', semiMajorKm: 421_700, periodDays: 1.769138, inclinationDeg: 0.05, phaseOffsetRad: 0.4 },
  { id: 'europa', parentId: 'jupiter', semiMajorKm: 671_034, periodDays: 3.551181, inclinationDeg: 0.47, phaseOffsetRad: 2.1 },
  { id: 'ganymede', parentId: 'jupiter', semiMajorKm: 1_070_412, periodDays: 7.154553, inclinationDeg: 0.2, phaseOffsetRad: 4.0 },
  { id: 'callisto', parentId: 'jupiter', semiMajorKm: 1_882_709, periodDays: 16.689018, inclinationDeg: 0.19, phaseOffsetRad: 5.3 },
  { id: 'mimas', parentId: 'saturn', semiMajorKm: 185_539, periodDays: 0.9424, inclinationDeg: 1.57, phaseOffsetRad: 0.5 },
  { id: 'enceladus', parentId: 'saturn', semiMajorKm: 238_040, periodDays: 1.3702, inclinationDeg: 0.02, phaseOffsetRad: 1.1 },
  { id: 'rhea', parentId: 'saturn', semiMajorKm: 527_108, periodDays: 4.5182, inclinationDeg: 0.35, phaseOffsetRad: 2.4 },
  { id: 'titan', parentId: 'saturn', semiMajorKm: 1_221_870, periodDays: 15.945, inclinationDeg: 0.35, phaseOffsetRad: 3.7 },
  { id: 'iapetus', parentId: 'saturn', semiMajorKm: 3_560_820, periodDays: 79.3215, inclinationDeg: 15.47, phaseOffsetRad: 5.0 },
  { id: 'miranda', parentId: 'uranus', semiMajorKm: 129_390, periodDays: 1.4135, inclinationDeg: 4.22, phaseOffsetRad: 0.7 },
  { id: 'titania', parentId: 'uranus', semiMajorKm: 435_910, periodDays: 8.7062, inclinationDeg: 0.34, phaseOffsetRad: 2.8 },
  { id: 'oberon', parentId: 'uranus', semiMajorKm: 583_520, periodDays: 13.4632, inclinationDeg: 0.06, phaseOffsetRad: 4.4 },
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

const placeStar = (id: string, raDeg: number, decDeg: number, distanceLy: number): StarPlacement => ({
  id,
  raDeg,
  decDeg,
  distanceLy,
  worldPos: scaleVec3(raDecToUnitVec(raDeg, decDeg), galacticLyToWorldKm(distanceLy)),
});

export const ICONIC_STAR_PLACEMENTS: readonly StarPlacement[] = [
  placeStar('cygnus-x1', 299.5903, 35.2016, 7_200),
  placeStar('crab-pulsar', 83.6331, 22.0145, 6_500),
  placeStar('alpha-centauri', 219.902, -60.834, 4.37),
  placeStar('proxima-centauri', 217.429, -62.679, 4.24),
  placeStar('tau-ceti', 26.017, -15.937, 11.9),
  placeStar('trappist-1', 346.622, -5.041, 40.66),
  placeStar('55-cancri', 133.149, 28.331, 41.0),
  placeStar('51-pegasi', 344.367, 20.769, 50.6),
  placeStar('hd-189733', 300.182, 22.711, 64.5),
  placeStar('k2-18', 172.56, 7.588, 124),
  placeStar('kepler-186', 298.653, 43.955, 582),
  placeStar('sirius-a', 101.287, -16.716, 8.6),
  placeStar('vega', 279.234, 38.784, 25.04),
  placeStar('arcturus', 213.915, 19.182, 36.7),
  placeStar('aldebaran', 68.98, 16.509, 65.3),
  placeStar('polaris', 37.955, 89.264, 433),
  placeStar('betelgeuse', 88.793, 7.407, 548),
  placeStar('antares', 247.352, -26.432, 550),
  placeStar('rigel', 78.634, -8.202, 863),
  placeStar('deneb', 310.358, 45.28, 2_615),
  placeStar('vy-canis-majoris', 110.743, -25.768, 3_840),
  placeStar('eta-carinae', 161.265, -59.685, 7_500),
];

export interface ExoplanetOrbitSpec {
  id: string;
  hostId: string;
  orbitRadiusKm: number;
  periodDays: number;
  inclinationDeg: number;
  phaseOffsetRad: number;
}

/**
 * Real navigable mini-star-system orbits around each exoplanet host star
 * (scaled clearly outside host photospheres for silky close-up system exploration).
 */
export const EXOPLANET_ORBITS: readonly ExoplanetOrbitSpec[] = [
  { id: 'proxima-b', hostId: 'proxima-centauri', orbitRadiusKm: 3.4e9, periodDays: 11.2, inclinationDeg: 3.0, phaseOffsetRad: 0.9 },
  { id: 'trappist-1b', hostId: 'trappist-1', orbitRadiusKm: 2.3e9, periodDays: 1.51, inclinationDeg: 1.2, phaseOffsetRad: 0.2 },
  { id: 'trappist-1d', hostId: 'trappist-1', orbitRadiusKm: 3.8e9, periodDays: 4.05, inclinationDeg: 2.0, phaseOffsetRad: 1.8 },
  { id: 'trappist-1e', hostId: 'trappist-1', orbitRadiusKm: 5.5e9, periodDays: 6.10, inclinationDeg: 1.5, phaseOffsetRad: 3.4 },
  { id: 'trappist-1f', hostId: 'trappist-1', orbitRadiusKm: 7.4e9, periodDays: 9.21, inclinationDeg: 2.5, phaseOffsetRad: 5.0 },
  { id: 'kepler-186f', hostId: 'kepler-186', orbitRadiusKm: 4.8e9, periodDays: 129.9, inclinationDeg: 4.0, phaseOffsetRad: 1.1 },
  { id: '55-cancri-e', hostId: '55-cancri', orbitRadiusKm: 3.2e9, periodDays: 0.74, inclinationDeg: 2.5, phaseOffsetRad: 2.2 },
  { id: 'hd-189733-b', hostId: 'hd-189733', orbitRadiusKm: 4.1e9, periodDays: 2.22, inclinationDeg: 1.8, phaseOffsetRad: 0.6 },
  { id: 'k2-18-b', hostId: 'k2-18', orbitRadiusKm: 4.6e9, periodDays: 32.9, inclinationDeg: 3.2, phaseOffsetRad: 4.1 },
  { id: '51-pegasi-b', hostId: '51-pegasi', orbitRadiusKm: 4.9e9, periodDays: 4.23, inclinationDeg: 2.0, phaseOffsetRad: 3.0 },
];

export interface ExoplanetPlacement {
  id: string;
  raDeg: number;
  decDeg: number;
  distanceLy: number;
  worldPos: Vec3D;
}

const placeExo = (id: string, raDeg: number, decDeg: number, distanceLy: number): ExoplanetPlacement => ({
  id,
  raDeg,
  decDeg,
  distanceLy,
  worldPos: scaleVec3(raDecToUnitVec(raDeg, decDeg), galacticLyToWorldKm(distanceLy)),
});

export const EXOPLANET_PLACEMENTS: readonly ExoplanetPlacement[] = [
  placeExo('proxima-b', 217.52, -62.62, 4.24),
  placeExo('trappist-1b', 346.56, -5.02, 40.66),
  placeExo('trappist-1d', 346.60, -5.07, 40.66),
  placeExo('trappist-1e', 346.622, -5.041, 40.66),
  placeExo('trappist-1f', 346.66, -5.01, 40.66),
  placeExo('kepler-186f', 298.653, 43.955, 582),
  placeExo('kepler-452b', 296.004, 44.278, 1_799),
  placeExo('kepler-22b', 289.217, 47.884, 635),
  placeExo('55-cancri-e', 133.149, 28.331, 41.0),
  placeExo('hd-189733-b', 300.182, 22.711, 64.5),
  placeExo('k2-18-b', 172.56, 7.588, 124),
  placeExo('51-pegasi-b', 344.367, 20.769, 50.6),
  placeExo('wasp-12b', 97.636, 29.672, 1_411),
  placeExo('poltergeist', 195.01, 12.68, 2_300),
];

const DWARF_ORBIT_MAP = new Map<string, KeplerOrbitSpec>(DWARF_PLANET_ORBITS.map((o) => [o.id, o]));
const COMET_ORBIT_MAP = new Map<string, KeplerOrbitSpec>(COMET_ORBITS.map((o) => [o.id, o]));
const MOON_ORBIT_MAP = new Map<string, GalileanMoonOrbit>(MAJOR_MOON_ORBITS.map((m) => [m.id, m]));
const STAR_POS_MAP = new Map<string, StarPlacement>(ICONIC_STAR_PLACEMENTS.map((s) => [s.id, s]));
const EXO_POS_MAP = new Map<string, ExoplanetPlacement>(EXOPLANET_PLACEMENTS.map((e) => [e.id, e]));
const EXO_ORBIT_MAP = new Map<string, ExoplanetOrbitSpec>(EXOPLANET_ORBITS.map((o) => [o.id, o]));
const NEBULA_DEF_MAP = new Map<string, NebulaDef>(NEBULA_DEFS.map((n) => [n.id, n]));

const STATIC_BODIES: readonly CelestialBodyDef[] = [
  {
    id: 'sgr-a',
    name: 'Sagittarius A*',
    kind: 'galactic-center',
    parentId: null,
    radiusKm: 2.2e9,
    color: '#ffe0a3',
    orbitColor: '#5b6d8a',
    axialTiltDeg: 0,
    rotationPeriodHours: 0,
    defaultAltitudeFactor: 14,
    description: 'Supermassive black hole anchoring the core of the Milky Way (Gargantua-class lensing).',
    spectralClass: 'SMBH',
    blackHoleKind: 'supermassive',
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
    defaultAltitudeFactor: 5.0,
    description: 'G2V main-sequence star holding 99.86% of the Solar System mass.',
    textureKey: 'sun',
    spectralClass: 'G2V',
  },
  // 8 Planets
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', parentId: 'sun', radiusKm: 2_439.7,
    color: '#b8aea0', orbitColor: '#4c5261', axialTiltDeg: 0.03, rotationPeriodHours: 1407.6,
    defaultAltitudeFactor: 3.1, description: 'Airless innermost world with extreme diurnal swings.',
    textureKey: 'mercury', archetype: 'rocky-cratered',
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', parentId: 'sun', radiusKm: 6_051.8,
    color: '#ead6ad', orbitColor: '#6d624d', axialTiltDeg: 177.36, rotationPeriodHours: -5832.5,
    defaultAltitudeFactor: 3.1, description: 'Super-greenhouse world wrapped in sulfuric cloud decks.',
    textureKey: 'venus', archetype: 'hazy-amber',
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', parentId: 'sun', radiusKm: EARTH_RADIUS_KM,
    color: '#6ca6f2', orbitColor: '#3f5b7c', axialTiltDeg: 23.44, rotationPeriodHours: 23.934,
    defaultAltitudeFactor: 2.8, description: 'Our ocean world anchored at 1.00 AU from the Sun.',
    textureKey: 'earthDay', archetype: 'earth-ocean',
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', parentId: 'sun', radiusKm: 3_389.5,
    color: '#d8704e', orbitColor: '#6f4338', axialTiltDeg: 25.19, rotationPeriodHours: 24.623,
    defaultAltitudeFactor: 3.0, description: 'Iron-oxide desert planet hosting Olympus Mons and Valles Marineris.',
    textureKey: 'mars', archetype: 'martian-canyon',
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', parentId: 'sun', radiusKm: 69_911,
    color: '#dfc096', orbitColor: '#665640', axialTiltDeg: 3.13, rotationPeriodHours: 9.925,
    defaultAltitudeFactor: 3.2, description: 'Largest gas giant, guarding the outer Solar System.',
    textureKey: 'jupiter', archetype: 'gas-banded',
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', parentId: 'sun', radiusKm: 58_232,
    color: '#e0cf9c', orbitColor: '#68614a', axialTiltDeg: 26.73, rotationPeriodHours: 10.656,
    defaultAltitudeFactor: 4.0, description: 'Ringed giant surrounded by razor-sharp icy ring divisions.',
    textureKey: 'saturn', archetype: 'gas-banded', hasRings: true,
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', parentId: 'sun', radiusKm: 25_362,
    color: '#91d8dd', orbitColor: '#3f5f63', axialTiltDeg: 97.77, rotationPeriodHours: -17.24,
    defaultAltitudeFactor: 3.5, description: 'Ice giant rotating nearly sideways with delicate vertical rings.',
    textureKey: 'uranus', archetype: 'gas-banded', hasRings: true,
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', parentId: 'sun', radiusKm: 24_622,
    color: '#5c83e8', orbitColor: '#374870', axialTiltDeg: 28.32, rotationPeriodHours: 16.11,
    defaultAltitudeFactor: 3.4, description: 'Outermost major planet swept by supersonic methane winds.',
    textureKey: 'neptune', archetype: 'gas-banded',
  },
  // 7 Dwarf & Belt Worlds
  {
    id: 'vesta', name: 'Vesta', kind: 'dwarf', parentId: 'sun', radiusKm: 262.7,
    color: '#a8a298', orbitColor: '#4c4b50', axialTiltDeg: 29.0, rotationPeriodHours: 5.34,
    defaultAltitudeFactor: 3.6, description: 'Second-largest asteroid belt world scarred by Rheasilvia basin.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'ceres', name: 'Ceres', kind: 'dwarf', parentId: 'sun', radiusKm: 473,
    color: '#a3a8b0', orbitColor: '#4a505c', axialTiltDeg: 4.0, rotationPeriodHours: 9.07,
    defaultAltitudeFactor: 3.6, description: 'Largest object in the asteroid belt between Mars and Jupiter.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', parentId: 'sun', radiusKm: 1_188.3,
    color: '#c9b39f', orbitColor: '#5c4e44', axialTiltDeg: 122.5, rotationPeriodHours: -153.3,
    defaultAltitudeFactor: 3.6, description: 'Icy Kuiper Belt dwarf planet featuring Tombaugh Regio.',
    archetype: 'icy-fractured',
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', parentId: 'sun', radiusKm: 816,
    color: '#cfd8df', orbitColor: '#4e5863', axialTiltDeg: 28.2, rotationPeriodHours: 3.92,
    defaultAltitudeFactor: 3.8, description: 'Rapidly spinning ellipsoid dwarf planet in the Kuiper Belt.',
    archetype: 'icy-fractured',
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', parentId: 'sun', radiusKm: 715,
    color: '#c48f70', orbitColor: '#594238', axialTiltDeg: 29.0, rotationPeriodHours: 22.8,
    defaultAltitudeFactor: 3.8, description: 'Reddish methane-ice dwarf planet of the classical Kuiper Belt.',
    archetype: 'martian-canyon',
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', parentId: 'sun', radiusKm: 1_163,
    color: '#d4dce6', orbitColor: '#4f5866', axialTiltDeg: 78.0, rotationPeriodHours: 25.9,
    defaultAltitudeFactor: 3.8, description: 'Most massive known scattered-disc dwarf planet beyond Neptune.',
    archetype: 'icy-fractured',
  },
  {
    id: 'sedna', name: 'Sedna', kind: 'dwarf', parentId: 'sun', radiusKm: 498,
    color: '#b8634f', orbitColor: '#5c3c36', axialTiltDeg: 12.0, rotationPeriodHours: 10.27,
    defaultAltitudeFactor: 3.8, description: 'Crimson inner Oort-cloud world on a vast detached solar orbit.',
    archetype: 'martian-canyon',
  },
  // 17 Major Moons
  {
    id: 'moon', name: 'Moon', kind: 'moon', parentId: 'earth', radiusKm: 1_737.4,
    color: '#cfd4dc', orbitColor: '#565d6a', axialTiltDeg: 6.68, rotationPeriodHours: 655.72,
    defaultAltitudeFactor: 3.2, description: 'Earth’s natural satellite stabilizing axial obliquity and tides.',
    textureKey: 'moon', archetype: 'rocky-cratered',
  },
  {
    id: 'phobos', name: 'Phobos', kind: 'moon', parentId: 'mars', radiusKm: 11.3,
    color: '#8e7f72', orbitColor: '#54463c', axialTiltDeg: 0, rotationPeriodHours: 7.65,
    defaultAltitudeFactor: 4.5, description: 'Innermost Martian moon scarred by Stickney crater.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'deimos', name: 'Deimos', kind: 'moon', parentId: 'mars', radiusKm: 6.2,
    color: '#9e9082', orbitColor: '#54463c', axialTiltDeg: 0, rotationPeriodHours: 30.3,
    defaultAltitudeFactor: 4.8, description: 'Small outer moon slowly spiraling away from Mars.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'io', name: 'Io', kind: 'moon', parentId: 'jupiter', radiusKm: 1_821.6,
    color: '#e8cf6f', orbitColor: '#665b36', axialTiltDeg: 0.05, rotationPeriodHours: 42.46,
    defaultAltitudeFactor: 3.6, description: 'Volcanically active innermost Galilean moon of Jupiter.',
    archetype: 'volcanic-lava',
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', parentId: 'jupiter', radiusKm: 1_560.8,
    color: '#d8d5cc', orbitColor: '#58616e', axialTiltDeg: 0.1, rotationPeriodHours: 85.23,
    defaultAltitudeFactor: 3.6, description: 'Fractured icy Galilean moon harboring a subsurface ocean.',
    archetype: 'icy-fractured',
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', parentId: 'jupiter', radiusKm: 2_634.1,
    color: '#b5aa98', orbitColor: '#56524c', axialTiltDeg: 0.33, rotationPeriodHours: 171.71,
    defaultAltitudeFactor: 3.5, description: 'Largest moon in the Solar System with its own magnetosphere.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'callisto', name: 'Callisto', kind: 'moon', parentId: 'jupiter', radiusKm: 2_410.3,
    color: '#8a8072', orbitColor: '#4a4640', axialTiltDeg: 0.2, rotationPeriodHours: 400.54,
    defaultAltitudeFactor: 3.5, description: 'Ancient heavily cratered outermost Galilean moon of Jupiter.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'mimas', name: 'Mimas', kind: 'moon', parentId: 'saturn', radiusKm: 198.2,
    color: '#cdd4dc', orbitColor: '#4f5761', axialTiltDeg: 0, rotationPeriodHours: 22.6,
    defaultAltitudeFactor: 4.2, description: 'Death-Star-like Saturnian moon dominated by Herschel crater.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'enceladus', name: 'Enceladus', kind: 'moon', parentId: 'saturn', radiusKm: 252.1,
    color: '#d9eef5', orbitColor: '#4a6875', axialTiltDeg: 0, rotationPeriodHours: 32.9,
    defaultAltitudeFactor: 4.2, description: 'Cryovolcanic Saturnian moon venting icy plumes into the E ring.',
    archetype: 'icy-fractured',
  },
  {
    id: 'rhea', name: 'Rhea', kind: 'moon', parentId: 'saturn', radiusKm: 763.8,
    color: '#c6cdd6', orbitColor: '#4f565e', axialTiltDeg: 0.35, rotationPeriodHours: 108.4,
    defaultAltitudeFactor: 3.8, description: 'Second-largest moon of Saturn etched with bright wispy ice cliffs.',
    archetype: 'icy-fractured',
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', parentId: 'saturn', radiusKm: 2_574.7,
    color: '#d9a45b', orbitColor: '#664f2e', axialTiltDeg: 0.3, rotationPeriodHours: 382.7,
    defaultAltitudeFactor: 3.5, description: 'Hazy methane-cloud moon hosting liquid hydrocarbon seas.',
    archetype: 'hazy-amber',
  },
  {
    id: 'iapetus', name: 'Iapetus', kind: 'moon', parentId: 'saturn', radiusKm: 734.5,
    color: '#9e968e', orbitColor: '#4a4642', axialTiltDeg: 0, rotationPeriodHours: 1_903.7,
    defaultAltitudeFactor: 3.8, description: 'Two-toned Saturnian moon ringed by a towering equatorial ridge.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'miranda', name: 'Miranda', kind: 'moon', parentId: 'uranus', radiusKm: 235.8,
    color: '#c2cbd4', orbitColor: '#495663', axialTiltDeg: 0, rotationPeriodHours: 33.9,
    defaultAltitudeFactor: 4.2, description: 'Frankenstein moon of Uranus with dramatic 20 km ice cliffs.',
    archetype: 'icy-fractured',
  },
  {
    id: 'titania', name: 'Titania', kind: 'moon', parentId: 'uranus', radiusKm: 788.4,
    color: '#c4cdd6', orbitColor: '#4f5b66', axialTiltDeg: 0, rotationPeriodHours: 209.0,
    defaultAltitudeFactor: 3.8, description: 'Largest moon of Uranus cut by massive fault canyons.',
    archetype: 'icy-fractured',
  },
  {
    id: 'oberon', name: 'Oberon', kind: 'moon', parentId: 'uranus', radiusKm: 761.4,
    color: '#a89fa1', orbitColor: '#4d484d', axialTiltDeg: 0, rotationPeriodHours: 323.1,
    defaultAltitudeFactor: 3.8, description: 'Dark cratered outermost major Uranian satellite.',
    archetype: 'rocky-cratered',
  },
  {
    id: 'triton', name: 'Triton', kind: 'moon', parentId: 'neptune', radiusKm: 1_353.4,
    color: '#b5c4d6', orbitColor: '#46586e', axialTiltDeg: 156.8, rotationPeriodHours: -141.0,
    defaultAltitudeFactor: 3.6, description: 'Retrograde captured Kuiper moon erupting nitrogen geysers.',
    archetype: 'icy-fractured',
  },
  {
    id: 'charon', name: 'Charon', kind: 'moon', parentId: 'pluto', radiusKm: 606,
    color: '#9aa0a8', orbitColor: '#4f5259', axialTiltDeg: 0, rotationPeriodHours: 153.3,
    defaultAltitudeFactor: 3.9, description: 'Pluto’s massive tidally locked companion forming a binary pair.',
    archetype: 'rocky-cratered',
  },
  // 3 Iconic Living Comets
  {
    id: 'comet-halley', name: 'Halley’s Comet (1P)', kind: 'comet', parentId: 'sun', radiusKm: 24,
    color: '#9ee8ff', orbitColor: '#3f6f85', axialTiltDeg: 18, rotationPeriodHours: 52.8,
    defaultAltitudeFactor: 10.5, description: 'Periodic icy comet (15 km real nucleus) trailing twin blue ion & golden dust tails.',
    archetype: 'icy-fractured',
  },
  {
    id: 'comet-hale-bopp', name: 'Comet Hale-Bopp', kind: 'comet', parentId: 'sun', radiusKm: 34,
    color: '#c2f0ff', orbitColor: '#486c82', axialTiltDeg: 24, rotationPeriodHours: 11.4,
    defaultAltitudeFactor: 10.5, description: 'Great Comet of 1997 (60 km real nucleus) blazing across the Solar System.',
    archetype: 'icy-fractured',
  },
  {
    id: 'comet-neowise', name: 'Comet NEOWISE', kind: 'comet', parentId: 'sun', radiusKm: 18,
    color: '#ffe0a8', orbitColor: '#755c3a', axialTiltDeg: 12, rotationPeriodHours: 7.5,
    defaultAltitudeFactor: 10.5, description: 'Retrograde long-period comet (C/2020 F3) crowned by sweeping sodium-gold dust tail.',
    archetype: 'icy-fractured',
  },
  // 15+7 Iconic Stars, Exoplanet Host Systems & Exotic Objects (Cygnus X-1, Crab Pulsar, TRAPPIST-1, Giants, Neighbors)
  {
    id: 'tau-ceti', name: 'Tau Ceti', kind: 'star', parentId: 'sgr-a', radiusKm: 6.2e8,
    color: '#ffe2ad', orbitColor: '#6d5e3e', axialTiltDeg: 0, rotationPeriodHours: 816,
    defaultAltitudeFactor: 5.5, description: 'Nearby Sun-like G8.5V star surrounded by a rich dusty debris disc (11.9 ly).',
    hostDistanceLy: 11.9, spectralClass: 'G8.5V',
  },
  {
    id: 'trappist-1', name: 'TRAPPIST-1', kind: 'star', parentId: 'sgr-a', radiusKm: 3.1e8,
    color: '#ff6a42', orbitColor: '#783424', axialTiltDeg: 0, rotationPeriodHours: 79,
    defaultAltitudeFactor: 22.0, description: 'Ultra-cool M8V dwarf hosting 7 resonant rocky worlds (4 modeled live, 40.7 ly).',
    hostDistanceLy: 40.66, spectralClass: 'M8V',
  },
  {
    id: '55-cancri', name: '55 Cancri A', kind: 'star', parentId: 'sgr-a', radiusKm: 7.2e8,
    color: '#ffd68a', orbitColor: '#6e5836', axialTiltDeg: 0, rotationPeriodHours: 1020,
    defaultAltitudeFactor: 10.5, description: 'Orange-yellow G8V star system hosting molten lava super-Earth 55 Cancri e (41 ly).',
    hostDistanceLy: 41.0, spectralClass: 'G8V',
  },
  {
    id: '51-pegasi', name: '51 Pegasi', kind: 'star', parentId: 'sgr-a', radiusKm: 8.6e8,
    color: '#ffe4a8', orbitColor: '#6e5f3e', axialTiltDeg: 0, rotationPeriodHours: 528,
    defaultAltitudeFactor: 11.0, description: 'Sun-like host of the first exoplanet ever discovered around a main-sequence star (50.6 ly).',
    hostDistanceLy: 50.6, spectralClass: 'G2.5IV',
  },
  {
    id: 'hd-189733', name: 'HD 189733', kind: 'star', parentId: 'sgr-a', radiusKm: 5.9e8,
    color: '#ffbe78', orbitColor: '#735032', axialTiltDeg: 0, rotationPeriodHours: 288,
    defaultAltitudeFactor: 11.5, description: 'Active orange K-dwarf illuminated by deep cobalt hot Jupiter HD 189733 b (64.5 ly).',
    hostDistanceLy: 64.5, spectralClass: 'K1.5V',
  },
  {
    id: 'k2-18', name: 'K2-18', kind: 'star', parentId: 'sgr-a', radiusKm: 4.3e8,
    color: '#ff8a5c', orbitColor: '#753f2c', axialTiltDeg: 0, rotationPeriodHours: 950,
    defaultAltitudeFactor: 14.0, description: 'Red dwarf host of the temperate Hycean ocean candidate K2-18 b (124 ly).',
    hostDistanceLy: 124, spectralClass: 'M2.5V',
  },
  {
    id: 'kepler-186', name: 'Kepler-186', kind: 'star', parentId: 'sgr-a', radiusKm: 4.8e8,
    color: '#ff8454', orbitColor: '#753b29', axialTiltDeg: 0, rotationPeriodHours: 808,
    defaultAltitudeFactor: 14.0, description: 'Red dwarf hosting Earth-sized habitable-zone world Kepler-186f (582 ly).',
    hostDistanceLy: 582, spectralClass: 'M1V',
  },
  // Original 15 Iconic Stars & Exotic Objects (Cygnus X-1, Crab Pulsar, Giants, Neighbors)
  {
    id: 'cygnus-x1', name: 'Cygnus X-1', kind: 'star', parentId: 'sgr-a', radiusKm: 1.4e9,
    color: '#9ad8ff', orbitColor: '#3f6d94', axialTiltDeg: 18, rotationPeriodHours: 0,
    defaultAltitudeFactor: 14, description: 'Stellar-mass black hole siphoning blue supergiant plasma into X-ray jets.',
    hostDistanceLy: 7_200, spectralClass: 'BH', blackHoleKind: 'stellar',
  },
  {
    id: 'crab-pulsar', name: 'Crab Pulsar (PSR B0531+21)', kind: 'star', parentId: 'crab-nebula', radiusKm: 5.5e8,
    color: '#b8f0ff', orbitColor: '#4b86a8', axialTiltDeg: 28, rotationPeriodHours: 0.01,
    defaultAltitudeFactor: 8.5, description: '30 Hz magnetized neutron star launching twin relativistic polar beams.',
    hostDistanceLy: 6_500, spectralClass: 'PSR', isPulsar: true,
  },
  {
    id: 'alpha-centauri', name: 'Alpha Centauri A', kind: 'star', parentId: 'sgr-a', radiusKm: 9.2e8,
    color: '#ffdf9e', orbitColor: '#6d5e3e', axialTiltDeg: 0, rotationPeriodHours: 500,
    defaultAltitudeFactor: 5.2, description: 'Closest Sun-like star system to Earth (G2V, 4.37 ly).',
    hostDistanceLy: 4.37, spectralClass: 'G2V',
  },
  {
    id: 'proxima-centauri', name: 'Proxima Centauri', kind: 'star', parentId: 'sgr-a', radiusKm: 4.2e8,
    color: '#ff7d5c', orbitColor: '#753c30', axialTiltDeg: 0, rotationPeriodHours: 1_900,
    defaultAltitudeFactor: 5.6, description: 'Flare-active red dwarf nearest to the Sun (M5.5Ve, 4.24 ly).',
    hostDistanceLy: 4.24, spectralClass: 'M5.5V',
  },
  {
    id: 'sirius-a', name: 'Sirius A', kind: 'star', parentId: 'sgr-a', radiusKm: 1.35e9,
    color: '#c9e6ff', orbitColor: '#4c6d8a', axialTiltDeg: 0, rotationPeriodHours: 240,
    defaultAltitudeFactor: 5.2, description: 'Brightest star in Earth’s night sky (A1V, 8.6 ly).',
    hostDistanceLy: 8.6, spectralClass: 'A1V',
  },
  {
    id: 'vega', name: 'Vega', kind: 'star', parentId: 'sgr-a', radiusKm: 1.65e9,
    color: '#b8dcff', orbitColor: '#476585', axialTiltDeg: 0, rotationPeriodHours: 12.5,
    defaultAltitudeFactor: 5.2, description: 'Rapidly spinning blue-white A0V star in Lyra (25.0 ly).',
    hostDistanceLy: 25.04, spectralClass: 'A0V',
  },
  {
    id: 'arcturus', name: 'Arcturus', kind: 'star', parentId: 'sgr-a', radiusKm: 2.3e9,
    color: '#ffb469', orbitColor: '#754f2d', axialTiltDeg: 0, rotationPeriodHours: 640,
    defaultAltitudeFactor: 5.2, description: 'Brightest orange giant in Boötes (K1.5III, 36.7 ly).',
    hostDistanceLy: 36.7, spectralClass: 'K1.5III',
  },
  {
    id: 'aldebaran', name: 'Aldebaran', kind: 'star', parentId: 'sgr-a', radiusKm: 2.8e9,
    color: '#ff9957', orbitColor: '#784629', axialTiltDeg: 0, rotationPeriodHours: 800,
    defaultAltitudeFactor: 5.2, description: 'Fiery red giant eye of Taurus (K5+III, 65.3 ly).',
    hostDistanceLy: 65.3, spectralClass: 'K5III',
  },
  {
    id: 'polaris', name: 'Polaris', kind: 'star', parentId: 'sgr-a', radiusKm: 2.5e9,
    color: '#ffebc2', orbitColor: '#6d6346', axialTiltDeg: 0, rotationPeriodHours: 400,
    defaultAltitudeFactor: 5.2, description: 'North Star Cepheid supergiant anchoring navigation (433 ly).',
    hostDistanceLy: 433, spectralClass: 'F7Ib',
  },
  {
    id: 'betelgeuse', name: 'Betelgeuse', kind: 'star', parentId: 'sgr-a', radiusKm: 5.2e9,
    color: '#ff7d47', orbitColor: '#7a3c24', axialTiltDeg: 0, rotationPeriodHours: 900,
    defaultAltitudeFactor: 4.8, description: 'Colossal red supergiant in Orion nearing core collapse (548 ly).',
    hostDistanceLy: 548, spectralClass: 'M1-M2',
  },
  {
    id: 'antares', name: 'Antares', kind: 'star', parentId: 'sgr-a', radiusKm: 4.9e9,
    color: '#ff6f42', orbitColor: '#7a3224', axialTiltDeg: 0, rotationPeriodHours: 950,
    defaultAltitudeFactor: 4.8, description: 'Heart of Scorpius — blazing crimson supergiant (M1.5Iab, 550 ly).',
    hostDistanceLy: 550, spectralClass: 'M1.5Iab',
  },
  {
    id: 'rigel', name: 'Rigel', kind: 'star', parentId: 'sgr-a', radiusKm: 3.4e9,
    color: '#9ad0ff', orbitColor: '#406088', axialTiltDeg: 0, rotationPeriodHours: 160,
    defaultAltitudeFactor: 5.0, description: 'Luminous blue supergiant illuminating the Orion complex (863 ly).',
    hostDistanceLy: 863, spectralClass: 'B8Ia',
  },
  {
    id: 'deneb', name: 'Deneb', kind: 'star', parentId: 'sgr-a', radiusKm: 4.2e9,
    color: '#e0f2ff', orbitColor: '#546b82', axialTiltDeg: 0, rotationPeriodHours: 310,
    defaultAltitudeFactor: 5.0, description: 'Hyper-luminous white-blue supergiant tail of Cygnus (2,615 ly).',
    hostDistanceLy: 2_615, spectralClass: 'A2Ia',
  },
  {
    id: 'vy-canis-majoris', name: 'VY Canis Majoris', kind: 'star', parentId: 'sgr-a', radiusKm: 7.4e9,
    color: '#ff5e30', orbitColor: '#7a2c1c', axialTiltDeg: 0, rotationPeriodHours: 1_200,
    defaultAltitudeFactor: 4.6, description: 'Extreme red hypergiant dwarfing main-sequence stars (3,840 ly).',
    hostDistanceLy: 3_840, spectralClass: 'M3-M4.5',
  },
  {
    id: 'eta-carinae', name: 'Eta Carinae', kind: 'star', parentId: 'sgr-a', radiusKm: 5.8e9,
    color: '#b8e8ff', orbitColor: '#4c7594', axialTiltDeg: 0, rotationPeriodHours: 480,
    defaultAltitudeFactor: 4.8, description: 'Hypergiant binary system carving the Carina Nebula (7,500 ly).',
    hostDistanceLy: 7_500, spectralClass: 'LBV',
  },
  // 14 Confirmed Exoplanets
  {
    id: 'proxima-b', name: 'Proxima Centauri b', kind: 'exoplanet', parentId: 'proxima-centauri', radiusKm: 7_400,
    color: '#c9886b', orbitColor: '#6b473a', axialTiltDeg: 5, rotationPeriodHours: 268.0,
    defaultAltitudeFactor: 3.1, description: 'Habitable-zone rocky world orbiting Proxima Centauri (4.24 ly).',
    archetype: 'martian-canyon', hostDistanceLy: 4.24,
  },
  {
    id: 'trappist-1b', name: 'TRAPPIST-1b', kind: 'exoplanet', parentId: 'trappist-1', radiusKm: 7_110,
    color: '#c76e4b', orbitColor: '#6b3e2e', axialTiltDeg: 1, rotationPeriodHours: 36.2,
    defaultAltitudeFactor: 3.1, description: 'Scorched innermost rocky planet in the TRAPPIST-1 resonance chain.',
    archetype: 'volcanic-lava', hostDistanceLy: 40.66,
  },
  {
    id: 'trappist-1d', name: 'TRAPPIST-1d', kind: 'exoplanet', parentId: 'trappist-1', radiusKm: 4_960,
    color: '#a89a87', orbitColor: '#5c5448', axialTiltDeg: 2, rotationPeriodHours: 97.2,
    defaultAltitudeFactor: 3.2, description: 'Sub-Earth twilight world skirting the inner habitable edge.',
    archetype: 'rocky-cratered', hostDistanceLy: 40.66,
  },
  {
    id: 'trappist-1e', name: 'TRAPPIST-1e', kind: 'exoplanet', parentId: 'trappist-1', radiusKm: 5_860,
    color: '#5fa8c9', orbitColor: '#36586e', axialTiltDeg: 3, rotationPeriodHours: 146.4,
    defaultAltitudeFactor: 3.0, description: 'Temperate Earth-sized ocean world in the TRAPPIST-1 chain (40.7 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 40.66,
  },
  {
    id: 'trappist-1f', name: 'TRAPPIST-1f', kind: 'exoplanet', parentId: 'trappist-1', radiusKm: 6_650,
    color: '#b8d8e8', orbitColor: '#486070', axialTiltDeg: 2, rotationPeriodHours: 220.8,
    defaultAltitudeFactor: 3.1, description: 'Glacial ocean-ice world in outer TRAPPIST-1 habitable zone.',
    archetype: 'icy-fractured', hostDistanceLy: 40.66,
  },
  {
    id: 'kepler-186f', name: 'Kepler-186f', kind: 'exoplanet', parentId: 'kepler-186', radiusKm: 7_450,
    color: '#ba634f', orbitColor: '#663c33', axialTiltDeg: 14, rotationPeriodHours: 312.0,
    defaultAltitudeFactor: 3.1, description: 'Crimson-lit habitable-zone super-Earth around an M-dwarf (582 ly).',
    archetype: 'martian-canyon', hostDistanceLy: 582,
  },
  {
    id: 'kepler-452b', name: 'Kepler-452b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 10_200,
    color: '#6ca89a', orbitColor: '#3e6159', axialTiltDeg: 21, rotationPeriodHours: 32.0,
    defaultAltitudeFactor: 3.1, description: 'Older Earth cousin orbiting a Sun-like star in Cygnus (1,799 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 1_799,
  },
  {
    id: 'kepler-22b', name: 'Kepler-22b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 15_200,
    color: '#4ea1d4', orbitColor: '#2e5c78', axialTiltDeg: 9, rotationPeriodHours: 40.0,
    defaultAltitudeFactor: 3.2, description: 'Deep ocean super-Earth candidate bathed in gentle G-star light (635 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 635,
  },
  {
    id: '55-cancri-e', name: '55 Cancri e', kind: 'exoplanet', parentId: '55-cancri', radiusKm: 11_950,
    color: '#ff7d38', orbitColor: '#7a3d1f', axialTiltDeg: 0, rotationPeriodHours: 17.7,
    defaultAltitudeFactor: 3.1, description: 'Ultra-hot tidally locked lava super-Earth glowing with magma (41 ly).',
    archetype: 'volcanic-lava', hostDistanceLy: 41.0,
  },
  {
    id: 'hd-189733-b', name: 'HD 189733 b', kind: 'exoplanet', parentId: 'hd-189733', radiusKm: 80_000,
    color: '#3f76d8', orbitColor: '#294885', axialTiltDeg: 1.5, rotationPeriodHours: 53.3,
    defaultAltitudeFactor: 3.5, description: 'Deep cobalt hot Jupiter swept by supersonic silicate glass rain (64.5 ly).',
    archetype: 'gas-banded', hostDistanceLy: 64.5,
  },
  {
    id: 'k2-18-b', name: 'K2-18 b', kind: 'exoplanet', parentId: 'k2-18', radiusKm: 16_600,
    color: '#4c9eb8', orbitColor: '#2c5b6b', axialTiltDeg: 8, rotationPeriodHours: 48.0,
    defaultAltitudeFactor: 3.3, description: 'Hycean candidate world shrouded in hydrogen atmosphere over global seas (124 ly).',
    archetype: 'hycean-ocean', hostDistanceLy: 124,
  },
  {
    id: '51-pegasi-b', name: '51 Pegasi b', kind: 'exoplanet', parentId: '51-pegasi', radiusKm: 135_000,
    color: '#d99e57', orbitColor: '#6e522e', axialTiltDeg: 4, rotationPeriodHours: 101.5,
    defaultAltitudeFactor: 3.6, description: 'First discovered exoplanet orbiting a Sun-like star (50.6 ly).',
    archetype: 'gas-banded', hostDistanceLy: 50.6,
  },
  {
    id: 'wasp-12b', name: 'WASP-12b', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 130_000,
    color: '#ff6629', orbitColor: '#6e2e1a', axialTiltDeg: 0, rotationPeriodHours: 26.2,
    defaultAltitudeFactor: 3.5, description: 'Tidally stretched charcoal hot Jupiter stripped by its host star.',
    archetype: 'volcanic-lava', hostDistanceLy: 1_411,
  },
  {
    id: 'poltergeist', name: 'PSR B1257+12 b (Poltergeist)', kind: 'exoplanet', parentId: 'sgr-a', radiusKm: 9_800,
    color: '#88c4e8', orbitColor: '#3f5f75', axialTiltDeg: 11, rotationPeriodHours: 140.0,
    defaultAltitudeFactor: 3.2, description: 'Eerie radiation-bathed pulsar super-Earth in Virgo (2,300 ly).',
    archetype: 'icy-fractured', hostDistanceLy: 2_300,
  },
  // Live ISS
  {
    id: 'iss', name: 'ISS', kind: 'spacecraft', parentId: 'earth', radiusKm: 0.11,
    color: '#9be7ff', orbitColor: '#4c7b88', axialTiltDeg: 0, rotationPeriodHours: 1.54,
    defaultAltitudeFactor: 120, description: 'International Space Station in low Earth orbit (~420 km).',
  },
  // Deep-Sky Landmarks (8 Nebulae, 3 Star Clusters, 6 Explorable Local Group Galaxies)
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
    defaultAltitudeFactor: n.deepSkyKind === 'galaxy' ? 2.3 : n.deepSkyKind === 'cluster' ? 1.1 : 0.72,
    description: n.description,
    hostDistanceLy: n.distanceLy,
    deepSkyKind: n.deepSkyKind,
    galaxyArchetype: n.galaxyArchetype,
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

  public getGalaxies(): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.deepSkyKind === 'galaxy');
  }

  public getComets(): CelestialBodyState[] {
    return this.getAllBodies().filter((b) => b.def.kind === 'comet');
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

    const dwarfPos = new Map<string, Vec3D>();
    for (const spec of DWARF_PLANET_ORBITS) {
      dwarfPos.set(spec.id, solveKeplerPos(spec, daysSinceEpoch));
    }

    for (const def of STATIC_BODIES) {
      let worldPos: Vec3D = { x: 0, y: 0, z: 0 };
      let orbitRadiusKm = 0;

      const nebDef = NEBULA_DEF_MAP.get(def.id);
      const dwarfOrbit = DWARF_ORBIT_MAP.get(def.id);
      const cometOrbit = COMET_ORBIT_MAP.get(def.id);
      const moonOrbit = MOON_ORBIT_MAP.get(def.id);
      const starPlace = STAR_POS_MAP.get(def.id);
      const exoOrbit = EXO_ORBIT_MAP.get(def.id);
      const exoPlace = EXO_POS_MAP.get(def.id);

      if (def.id === 'sgr-a') {
        worldPos = { ...GALACTIC_CENTER_WORLD_POS };
      } else if (nebDef) {
        worldPos = { ...nebDef.worldPos };
      } else if (starPlace) {
        worldPos = { ...starPlace.worldPos };
      } else if (exoOrbit) {
        const host = STAR_POS_MAP.get(exoOrbit.hostId);
        const hostPos = host?.worldPos ?? { x: 0, y: 0, z: 0 };
        const angle =
          exoOrbit.phaseOffsetRad + (daysSinceEpoch / exoOrbit.periodDays) * Math.PI * 2;
        const incl = exoOrbit.inclinationDeg * DEG2RAD;
        const r = exoOrbit.orbitRadiusKm;
        worldPos = addVec3(hostPos, {
          x: Math.cos(angle) * r,
          y: Math.sin(angle) * Math.sin(incl) * r,
          z: Math.sin(angle) * Math.cos(incl) * r,
        });
        orbitRadiusKm = r;
      } else if (exoPlace) {
        worldPos = { ...exoPlace.worldPos };
      } else if (cometOrbit) {
        worldPos = solveKeplerPos(cometOrbit, daysSinceEpoch);
        orbitRadiusKm = Math.hypot(worldPos.x, worldPos.y, worldPos.z);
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
      // Visual inspection radius well above CAMERA_NEAR (0.25 km) so close fly-to cleanly
      // frames every sculpted Sculta .glb rock (real diameters remain in meta).
      const rawDiamM = Math.max(25, neo.diameterMaxM || 110);
      const radiusKm = Math.max(12, Math.min(90, Math.sqrt(rawDiamM) * 1.65));

      this.states.set(id, {
        def: {
          id,
          name: neo.name,
          kind: 'asteroid',
          parentId: 'earth',
          radiusKm,
          color: neo.hazardous ? '#ff6f59' : '#b2becf',
          orbitColor: '#48505e',
          axialTiltDeg: (seed * 32) | 0,
          rotationPeriodHours: 6 + seed * 10,
          defaultAltitudeFactor: 2.35,
          description: `Near-Earth Object (${neo.closeApproachDate}, ~${Math.round(rawDiamM)} m est.)`,
          archetype: 'rocky-cratered',
        },
        worldPos,
        distanceFromSunKm: Math.hypot(worldPos.x, worldPos.y, worldPos.z),
        orbitRadiusKm: distKm,
        meta: {
          missDistanceKm: neo.missDistanceKm,
          velocityKmh: neo.velocityKmh,
          hazardous: neo.hazardous,
          diameterMinM: neo.diameterMinM,
          diameterMaxM: neo.diameterMaxM,
        },
      });
    }
  }
}
