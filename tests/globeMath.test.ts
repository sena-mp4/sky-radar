import { describe, expect, it } from 'vitest';
import {
  altAzToEcefVec3,
  altAzToLocalVec3,
  BRAZIL_CAPITAL,
  computeAngularDistanceDeg,
  computeInitialBearingDeg,
  getEquatorialToLocalBasisRows,
  getGmstHours,
  isPointOnVisibleHemisphere,
  isRayBlockedBySphere,
  latLonToGlobeVec3,
  normalizeAzimuthDeg,
  normalizeLongitudeDeg,
  raDecToEcefVec3,
  raDecToEquatorialVec3,
  Vec3,
} from '../src/astronomy/globeMath';
import { computeSkyContext, fastRaDecToAltAz } from '../src/astronomy/skyMath';
import { DEFAULT_LOCATION } from '../src/config/constants';

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

describe('globeMath', () => {
  it('maps alt/az to local 3D vectors with +Y zenith, -Z North, +X East, +Z South, -X West', () => {
    const zenith = altAzToLocalVec3(90, 0);
    expect(zenith.x).toBeCloseTo(0, 6);
    expect(zenith.y).toBeCloseTo(1, 6);
    expect(zenith.z).toBeCloseTo(0, 6);

    const north = altAzToLocalVec3(0, 0);
    expect(north.x).toBeCloseTo(0, 6);
    expect(north.y).toBeCloseTo(0, 6);
    expect(north.z).toBeCloseTo(-1, 6);

    const east = altAzToLocalVec3(0, 90);
    expect(east.x).toBeCloseTo(1, 6);
    expect(east.y).toBeCloseTo(0, 6);
    expect(east.z).toBeCloseTo(0, 6);

    const south = altAzToLocalVec3(0, 180);
    expect(south.x).toBeCloseTo(0, 6);
    expect(south.y).toBeCloseTo(0, 6);
    expect(south.z).toBeCloseTo(1, 6);

    const west = altAzToLocalVec3(0, 270);
    expect(west.x).toBeCloseTo(-1, 6);
    expect(west.y).toBeCloseTo(0, 6);
    expect(west.z).toBeCloseTo(0, 6);

    const belowHorizon = altAzToLocalVec3(-30, 45);
    expect(belowHorizon.y).toBeLessThan(0);
  });

  it('preserves astronomical chirality (East right facing North; East left looking up at Zenith)', () => {
    const north = altAzToLocalVec3(0, 0);
    const zenith = altAzToLocalVec3(90, 0);

    // Facing North (-Z) with +Y up: screen-right is forward x up = +X (East)
    const rightFacingNorth = cross(north, zenith);
    expect(rightFacingNorth.x).toBeCloseTo(1, 6);
    expect(rightFacingNorth.y).toBeCloseTo(0, 6);
    expect(rightFacingNorth.z).toBeCloseTo(0, 6);

    // Looking up at Zenith (+Y) with North (-Z) at screen-top: screen-right is forward x up = -X (West)
    const rightLookingZenith = cross(zenith, north);
    expect(rightLookingZenith.x).toBeCloseTo(-1, 6);
    expect(rightLookingZenith.y).toBeCloseTo(0, 6);
    expect(rightLookingZenith.z).toBeCloseTo(0, 6);
  });

  it('maps geodetic lat/lon accurately onto the 3D globe and places Teresina NE of Brasília', () => {
    const northPole = latLonToGlobeVec3(90, 0, 10);
    expect(northPole.x).toBeCloseTo(0, 5);
    expect(northPole.y).toBeCloseTo(10, 5);
    expect(northPole.z).toBeCloseTo(0, 5);

    const primeEquator = latLonToGlobeVec3(0, 0, 10);
    expect(primeEquator.x).toBeCloseTo(10, 5);
    expect(primeEquator.y).toBeCloseTo(0, 5);
    expect(primeEquator.z).toBeCloseTo(0, 5);

    const east90 = latLonToGlobeVec3(0, 90, 10);
    expect(east90.x).toBeCloseTo(0, 5);
    expect(east90.y).toBeCloseTo(0, 5);
    expect(east90.z).toBeCloseTo(-10, 5);

    const west90 = latLonToGlobeVec3(0, -90, 10);
    expect(west90.x).toBeCloseTo(0, 5);
    expect(west90.y).toBeCloseTo(0, 5);
    expect(west90.z).toBeCloseTo(10, 5);

    const brasilia = latLonToGlobeVec3(BRAZIL_CAPITAL.lat, BRAZIL_CAPITAL.lon, 10);
    const teresina = latLonToGlobeVec3(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon, 10);
    expect(brasilia.x).toBeGreaterThan(0);
    expect(brasilia.y).toBeLessThan(0);
    expect(brasilia.z).toBeGreaterThan(0);
    expect(teresina.x).toBeGreaterThan(0);
    expect(teresina.y).toBeLessThan(0);
    expect(teresina.z).toBeGreaterThan(0);

    const bearingBsbToThe = computeInitialBearingDeg(
      BRAZIL_CAPITAL.lat,
      BRAZIL_CAPITAL.lon,
      DEFAULT_LOCATION.lat,
      DEFAULT_LOCATION.lon,
    );
    expect(bearingBsbToThe).toBeGreaterThan(15);
    expect(bearingBsbToThe).toBeLessThan(40);
  });

  it('matches fastRaDecToAltAz exactly for both celestial rotation and ECEF transforms', () => {
    const dates = [
      new Date('2026-06-21T03:00:00Z'),
      new Date('2026-12-15T22:30:00Z'),
    ];
    const cities = [
      DEFAULT_LOCATION,
      BRAZIL_CAPITAL,
      { name: 'Tokyo', lat: 35.68, lon: 139.77, elevation: 40 },
    ];
    const stars: [number, number][] = [
      [6.7525, -16.716], // Sirius
      [2.5303, 89.264], // Polaris
      [12.4433, -63.099], // Acrux
    ];

    for (const date of dates) {
      const gmstHours = getGmstHours(date);
      for (const loc of cities) {
        const ctx = computeSkyContext(date, loc);
        const { rowX, rowY, rowZ } = getEquatorialToLocalBasisRows(loc.lat, ctx.lstHours);

        for (const [ra, dec] of stars) {
          const hor = fastRaDecToAltAz(ctx, ra, dec);
          const expectedLocal = altAzToLocalVec3(hor.altitude, hor.azimuth, 1);
          const eqVec = raDecToEquatorialVec3(ra, dec, 1);

          const rotatedX = rowX.x * eqVec.x + rowX.y * eqVec.y + rowX.z * eqVec.z;
          const rotatedY = rowY.x * eqVec.x + rowY.y * eqVec.y + rowY.z * eqVec.z;
          const rotatedZ = rowZ.x * eqVec.x + rowZ.y * eqVec.y + rowZ.z * eqVec.z;

          expect(rotatedX).toBeCloseTo(expectedLocal.x, 5);
          expect(rotatedY).toBeCloseTo(expectedLocal.y, 5);
          expect(rotatedZ).toBeCloseTo(expectedLocal.z, 5);

          const ecefFromAltAz = altAzToEcefVec3(hor.altitude, hor.azimuth, loc.lat, loc.lon, 1);
          const ecefFromRaDec = raDecToEcefVec3(ra, dec, gmstHours, 1);
          expect(ecefFromAltAz.x).toBeCloseTo(ecefFromRaDec.x, 5);
          expect(ecefFromAltAz.y).toBeCloseTo(ecefFromRaDec.y, 5);
          expect(ecefFromAltAz.z).toBeCloseTo(ecefFromRaDec.z, 5);
        }
      }
    }
  });

  it('handles hemisphere visibility, sphere occlusion, angular distance, and non-finite inputs cleanly', () => {
    const camPos: Vec3 = { x: 0, y: 0, z: 30 };
    expect(isPointOnVisibleHemisphere({ x: 0, y: 0, z: 10 }, camPos)).toBe(true);
    expect(isPointOnVisibleHemisphere({ x: 0, y: 0, z: -10 }, camPos)).toBe(false);
    expect(isPointOnVisibleHemisphere({ x: 0, y: 0, z: 0 }, camPos)).toBe(false);

    expect(isRayBlockedBySphere(camPos, { x: 0, y: 0, z: -300 }, 10)).toBe(true);
    expect(isRayBlockedBySphere(camPos, { x: 40, y: 0, z: -300 }, 10)).toBe(true);
    expect(isRayBlockedBySphere(camPos, { x: 140, y: 0, z: -300 }, 10)).toBe(false);
    expect(isRayBlockedBySphere(camPos, { x: 0, y: 15, z: 10 }, 10)).toBe(false);

    expect(
      computeAngularDistanceDeg(
        BRAZIL_CAPITAL.lat,
        BRAZIL_CAPITAL.lon,
        BRAZIL_CAPITAL.lat,
        BRAZIL_CAPITAL.lon,
      ),
    ).toBeCloseTo(0, 6);

    expect(normalizeAzimuthDeg(-45)).toBe(315);
    expect(normalizeAzimuthDeg(Number.NaN)).toBe(0);
    expect(normalizeLongitudeDeg(270)).toBe(-90);
    expect(normalizeLongitudeDeg(-180)).toBe(180);
    expect(normalizeLongitudeDeg(Number.POSITIVE_INFINITY)).toBe(0);

    const safeAltAz = altAzToLocalVec3(Number.NaN, 90, 5);
    expect(Number.isFinite(safeAltAz.x)).toBe(true);
    expect(safeAltAz).toEqual({ x: 0, y: 0, z: -5 });

    const safeGlobe = latLonToGlobeVec3(10, Number.NaN, 10);
    expect(safeGlobe).toEqual({ x: 10, y: 0, z: 0 });
  });
});
