import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_SATELLITES,
  compileSatelliteCatalog,
  getEarthRotationYRad,
  propagateSatellites,
  sampleSatelliteOrbitRing,
  sanitizeOmmRecords,
} from '../src/core/orbitalPropagation';

describe('orbitalPropagation & bundled fallback catalog', () => {
  it('loads, sanitizes, compiles, and propagates all bundled iconic satellites via satellite.js', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('public/data/satellites-fallback.json'), 'utf8'),
    ) as unknown;

    const records = sanitizeOmmRecords(raw);
    expect(records.length).toBeGreaterThanOrEqual(12);
    expect(records.length).toBeLessThanOrEqual(MAX_ACTIVE_SATELLITES);

    const catalog = compileSatelliteCatalog(records);
    expect(catalog.length).toBeGreaterThanOrEqual(12);

    // Ensure iconic targets are present with expected categories
    const iss = catalog.find((s) => s.noradId === 25544);
    const hubble = catalog.find((s) => s.noradId === 20580);
    const tiangong = catalog.find((s) => s.noradId === 48274);
    expect(iss?.category).toBe('station');
    expect(tiangong?.category).toBe('station');
    expect(hubble?.category).toBe('science');

    // Propagate at epoch close to snapshot so SGP4 stays ultra-accurate
    const epochDate = new Date(records[0].EPOCH + (records[0].EPOCH.endsWith('Z') ? '' : 'Z'));
    const earthPos = { x: 1.496e8, y: 0, z: 0 };
    const rotY = getEarthRotationYRad(epochDate);
    const states = propagateSatellites(catalog, epochDate, earthPos, rotY);

    expect(states.length).toBe(catalog.length);
    for (const st of states) {
      expect(Number.isFinite(st.latDeg)).toBe(true);
      expect(Number.isFinite(st.lonDeg)).toBe(true);
      expect(st.altitudeKm).toBeGreaterThan(200);
      expect(st.altitudeKm).toBeLessThan(2_000);
      expect(st.velocityKms).toBeGreaterThan(6.5);
      expect(st.velocityKms).toBeLessThan(8.5);
      expect(Number.isFinite(st.worldPosKm.x)).toBe(true);
      expect(Number.isFinite(st.worldPosKm.y)).toBe(true);
      expect(Number.isFinite(st.worldPosKm.z)).toBe(true);
    }

    // Orbit ring sampling produces a closed track
    const ring = sampleSatelliteOrbitRing(iss!, epochDate, rotY, 64);
    expect(ring.length).toBeGreaterThan(60);
    for (const p of ring) {
      expect(Math.hypot(p.x, p.y, p.z)).toBeGreaterThan(6_500);
    }
  });

  it('deduplicates NORAD IDs, rejects malformed entries, and enforces max count cap', () => {
    const valid = {
      OBJECT_NAME: 'TEST SAT',
      OBJECT_ID: '2026-001A',
      EPOCH: '2026-12-30T12:00:00.000000',
      MEAN_MOTION: 15.5,
      ECCENTRICITY: 0.001,
      INCLINATION: 51.6,
      RA_OF_ASC_NODE: 100,
      ARG_OF_PERICENTER: 90,
      MEAN_ANOMALY: 180,
      NORAD_CAT_ID: 99001,
    };

    const noisy = [
      valid,
      { ...valid }, // duplicate NORAD_CAT_ID
      { ...valid, NORAD_CAT_ID: 99002, MEAN_MOTION: -2 }, // invalid mean motion
      { ...valid, NORAD_CAT_ID: 99003, ECCENTRICITY: 1.5 }, // invalid eccentricity
      null,
      'bad',
    ];

    const sanitized = sanitizeOmmRecords(noisy);
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0].NORAD_CAT_ID).toBe(99001);

    const many = Array.from({ length: 120 }, (_, i) => ({
      ...valid,
      NORAD_CAT_ID: 80000 + i,
      OBJECT_NAME: `SAT-${i}`,
    }));
    expect(sanitizeOmmRecords(many).length).toBe(MAX_ACTIVE_SATELLITES);
  });
});
