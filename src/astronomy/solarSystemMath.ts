import { Body, HelioVector } from 'astronomy-engine';
import type { Vec3 } from './globeMath';

const DEG2RAD = Math.PI / 180;
const AU_KM = 149_597_870.7;
const SOLAR_MU_KM3_S2 = 1.327_124_4e11;

export interface HeliocentricBodyPose {
  id: string;
  name: string;
  kind: 'planet';
  color: string;
  /** Compressed logarithmic scenic orbital radius (scene units) */
  orbitalRadiusScene: number;
  /** True heliocentric angle in the ecliptic XZ plane (radians) */
  angleRad: number;
  /** True heliocentric distance in AU */
  distanceSunAu: number;
  /** Approximate orbital speed in km/s via vis-viva equation */
  speedKmS: number;
  /** Axial tilt (obliquity) in degrees */
  axialTiltDeg: number;
  /** Scenic sphere radius in Solar System view */
  visualRadius: number;
  /** Scene-space position around the Sun at (0, 0, 0) */
  position: Vec3;
  /** Normalized ecliptic direction */
  direction: Vec3;
}

export interface MajorMoonOffset {
  id: string;
  name: string;
  parentId: 'Earth' | 'Jupiter' | 'Saturn';
  color: string;
  visualRadius: number;
  orbitRadiusScene: number;
  angleRad: number;
  periodDays: number;
  offset: Vec3;
}

interface OrbitSpec {
  id: string;
  name: string;
  body: Body;
  color: string;
  semiMajorAu: number;
  orbitalRadiusScene: number;
  axialTiltDeg: number;
  visualRadius: number;
}

const PLANET_SPECS: OrbitSpec[] = [
  {
    id: 'Mercury',
    name: 'Mercúrio',
    body: Body.Mercury,
    color: '#c4b8a6',
    semiMajorAu: 0.387,
    orbitalRadiusScene: 12,
    axialTiltDeg: 0.03,
    visualRadius: 1.05,
  },
  {
    id: 'Venus',
    name: 'Vênus',
    body: Body.Venus,
    color: '#f2dfb3',
    semiMajorAu: 0.723,
    orbitalRadiusScene: 18,
    axialTiltDeg: 177.36,
    visualRadius: 1.55,
  },
  {
    id: 'Earth',
    name: 'Terra',
    body: Body.Earth,
    color: '#5fa4f5',
    semiMajorAu: 1.0,
    orbitalRadiusScene: 25,
    axialTiltDeg: 23.44,
    visualRadius: 1.75,
  },
  {
    id: 'Mars',
    name: 'Marte',
    body: Body.Mars,
    color: '#e66e4c',
    semiMajorAu: 1.524,
    orbitalRadiusScene: 33,
    axialTiltDeg: 25.19,
    visualRadius: 1.3,
  },
  {
    id: 'Jupiter',
    name: 'Júpiter',
    body: Body.Jupiter,
    color: '#e8c494',
    semiMajorAu: 5.204,
    orbitalRadiusScene: 46,
    axialTiltDeg: 3.13,
    visualRadius: 4.1,
  },
  {
    id: 'Saturn',
    name: 'Saturno',
    body: Body.Saturn,
    color: '#e5d198',
    semiMajorAu: 9.583,
    orbitalRadiusScene: 61,
    axialTiltDeg: 26.73,
    visualRadius: 3.45,
  },
  {
    id: 'Uranus',
    name: 'Urano',
    body: Body.Uranus,
    color: '#8be2e6',
    semiMajorAu: 19.201,
    orbitalRadiusScene: 76,
    axialTiltDeg: 97.77,
    visualRadius: 2.4,
  },
  {
    id: 'Neptune',
    name: 'Netuno',
    body: Body.Neptune,
    color: '#5c8cff',
    semiMajorAu: 30.047,
    orbitalRadiusScene: 90,
    axialTiltDeg: 28.32,
    visualRadius: 2.35,
  },
];

interface MoonSpec {
  id: string;
  name: string;
  parentId: 'Earth' | 'Jupiter' | 'Saturn';
  color: string;
  visualRadius: number;
  orbitRadiusScene: number;
  periodDays: number;
  phaseAtEpochDeg: number;
  inclinationDeg: number;
}

const MAJOR_MOON_SPECS: MoonSpec[] = [
  {
    id: 'Moon',
    name: 'Lua',
    parentId: 'Earth',
    color: '#d9dde6',
    visualRadius: 0.45,
    orbitRadiusScene: 3.6,
    periodDays: 27.32166,
    phaseAtEpochDeg: 42,
    inclinationDeg: 5.14,
  },
  {
    id: 'Io',
    name: 'Io',
    parentId: 'Jupiter',
    color: '#f2d36b',
    visualRadius: 0.34,
    orbitRadiusScene: 5.6,
    periodDays: 1.76914,
    phaseAtEpochDeg: 18,
    inclinationDeg: 0.05,
  },
  {
    id: 'Europa',
    name: 'Europa',
    parentId: 'Jupiter',
    color: '#dbe6f2',
    visualRadius: 0.31,
    orbitRadiusScene: 6.7,
    periodDays: 3.55118,
    phaseAtEpochDeg: 124,
    inclinationDeg: 0.47,
  },
  {
    id: 'Ganymede',
    name: 'Ganimedes',
    parentId: 'Jupiter',
    color: '#bfb8ad',
    visualRadius: 0.46,
    orbitRadiusScene: 8.1,
    periodDays: 7.15455,
    phaseAtEpochDeg: 235,
    inclinationDeg: 0.2,
  },
  {
    id: 'Callisto',
    name: 'Calisto',
    parentId: 'Jupiter',
    color: '#8f877d',
    visualRadius: 0.42,
    orbitRadiusScene: 9.7,
    periodDays: 16.68902,
    phaseAtEpochDeg: 312,
    inclinationDeg: 0.19,
  },
  {
    id: 'Titan',
    name: 'Titã',
    parentId: 'Saturn',
    color: '#e6b86a',
    visualRadius: 0.48,
    orbitRadiusScene: 8.6,
    periodDays: 15.94542,
    phaseAtEpochDeg: 78,
    inclinationDeg: 0.35,
  },
];

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const MS_PER_DAY = 86_400_000;

/**
 * Computes heliocentric poses for Earth and the other 7 planets using astronomy-engine.
 * Uses compressed logarithmic scenic orbital radii so inner and outer worlds remain navigable.
 */
export function computeSolarSystemOrbits(date: Date): HeliocentricBodyPose[] {
  return PLANET_SPECS.map((spec) => {
    const vec = HelioVector(spec.body, date);
    const r = Math.hypot(vec.x, vec.y, vec.z) || spec.semiMajorAu;
    const dirX = vec.x / r;
    const dirY = vec.z / r; // slight ecliptic tilt Mapped to Y (equatorial z -> scene y)
    const dirZ = -vec.y / r; // right-handed XZ ecliptic plane
    const angleRad = Math.atan2(dirZ, dirX);

    // Vis-viva equation: v = sqrt(mu * (2/r - 1/a))
    const rKm = r * AU_KM;
    const aKm = spec.semiMajorAu * AU_KM;
    const speedKmS = Math.sqrt(
      Math.max(0, SOLAR_MU_KM3_S2 * (2 / rKm - 1 / aKm)),
    );

    const scenicR = spec.orbitalRadiusScene;
    const position: Vec3 = {
      x: Math.cos(angleRad) * scenicR,
      y: dirY * scenicR * 0.25,
      z: Math.sin(angleRad) * scenicR,
    };

    return {
      id: spec.id,
      name: spec.name,
      kind: 'planet' as const,
      color: spec.color,
      orbitalRadiusScene: scenicR,
      angleRad,
      distanceSunAu: r,
      speedKmS,
      axialTiltDeg: spec.axialTiltDeg,
      visualRadius: spec.visualRadius,
      position,
      direction: { x: dirX, y: dirY, z: dirZ },
    };
  });
}

/** Computes scenic orbital offsets for Earth's Moon, Jupiter's Galilean moons, and Saturn's Titan. */
export function computeMajorMoonOffsets(date: Date): MajorMoonOffset[] {
  const daysSinceJ2000 = (date.getTime() - J2000_MS) / MS_PER_DAY;
  return MAJOR_MOON_SPECS.map((moon) => {
    const rawAngle =
      moon.phaseAtEpochDeg * DEG2RAD +
      (daysSinceJ2000 / moon.periodDays) * Math.PI * 2;
    const angleRad = ((rawAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const incRad = moon.inclinationDeg * DEG2RAD;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);

    return {
      id: moon.id,
      name: moon.name,
      parentId: moon.parentId,
      color: moon.color,
      visualRadius: moon.visualRadius,
      orbitRadiusScene: moon.orbitRadiusScene,
      angleRad,
      periodDays: moon.periodDays,
      offset: {
        x: cosA * moon.orbitRadiusScene,
        y: sinA * Math.sin(incRad) * moon.orbitRadiusScene,
        z: sinA * Math.cos(incRad) * moon.orbitRadiusScene,
      },
    };
  });
}

/** Returns closed polyline vertices for a circular scenic orbit ring in the XZ plane. */
export function computeOrbitEllipsePoints(
  orbitalRadiusScene: number,
  segments = 96,
): Vec3[] {
  const safeR = Number.isFinite(orbitalRadiusScene) && orbitalRadiusScene > 0
    ? orbitalRadiusScene
    : 1;
  const safeSeg = Math.max(12, Math.min(512, Math.floor(segments)));
  const points: Vec3[] = [];
  for (let i = 0; i <= safeSeg; i++) {
    const t = (i / safeSeg) * Math.PI * 2;
    points.push({
      x: Math.cos(t) * safeR,
      y: 0,
      z: Math.sin(t) * safeR,
    });
  }
  return points;
}

/** Pure clamped linear interpolation between two 3D vectors for smooth camera fly-to. */
export function computeSmoothCameraLerp(
  current: Vec3,
  target: Vec3,
  alpha: number,
): Vec3 {
  const t = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0;
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
  };
}
