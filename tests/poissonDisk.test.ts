import { describe, expect, it } from 'vitest';
import { sampleAnnularPoissonDisk, sampleDiskPoissonPoints } from '../src/core/poissonDisk';

describe('Poisson-Disk deterministic samplers', () => {
  it('generates identical annular points for identical seeds and enforces bounds + minDist', () => {
    const innerR = 2.2;
    const outerR = 3.2;
    const minDist = 0.22;
    const a = sampleAnnularPoissonDisk(innerR, outerR, minDist, 220, 2232);
    const b = sampleAnnularPoissonDisk(innerR, outerR, minDist, 220, 2232);

    expect(a.length).toBeGreaterThan(20);
    expect(a).toEqual(b);

    for (let i = 0; i < a.length; i++) {
      const r = Math.hypot(a[i].x, a[i].y);
      expect(r).toBeGreaterThanOrEqual(innerR - 1e-9);
      expect(r).toBeLessThanOrEqual(outerR + 1e-9);
      for (let j = i + 1; j < a.length; j++) {
        const d = Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y);
        expect(d).toBeGreaterThanOrEqual(minDist - 1e-6);
      }
    }
  });

  it('enforces radius and minimum spacing invariants inside a filled disk', () => {
    const radius = 5.0;
    const minDist = 1.1;
    const pts = sampleDiskPoissonPoints(radius, minDist, 64, 45045);
    expect(pts.length).toBeGreaterThan(6);

    for (let i = 0; i < pts.length; i++) {
      expect(Math.hypot(pts[i].x, pts[i].y)).toBeLessThanOrEqual(radius + 1e-9);
      for (let j = i + 1; j < pts.length; j++) {
        expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThanOrEqual(
          minDist - 1e-6,
        );
      }
    }
  });

  it('returns empty array safely for invalid parameters', () => {
    expect(sampleAnnularPoissonDisk(5, 2, 0.5, 10, 1)).toEqual([]);
    expect(sampleDiskPoissonPoints(-1, 0.5, 10, 1)).toEqual([]);
  });
});
