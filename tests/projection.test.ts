import { describe, expect, it } from 'vitest';
import {
  findClosestTarget,
  HitTarget,
  projectAltAz,
  Viewport,
} from '../src/astronomy/projection';

const vp: Viewport = {
  width: 1000,
  height: 800,
  zoom: 1,
  panX: 0,
  panY: 0,
  rotationDeg: 0,
};

describe('projection', () => {
  it('projects zenith (alt = 90) to the center of the viewport', () => {
    const center = projectAltAz(90, 0, vp);
    expect(center.visible).toBe(true);
    expect(center.x).toBeCloseTo(500, 5);
    expect(center.y).toBeCloseTo(400, 5);
  });

  it('places North at top, South at bottom, East on the LEFT, and West on the RIGHT', () => {
    const north = projectAltAz(15, 0, vp);
    const east = projectAltAz(15, 90, vp);
    const south = projectAltAz(15, 180, vp);
    const west = projectAltAz(15, 270, vp);

    expect(north.y).toBeLessThan(400);
    expect(south.y).toBeGreaterThan(400);
    expect(east.x).toBeLessThan(500); // Leste à esquerda
    expect(west.x).toBeGreaterThan(500); // Oeste à direita
  });

  it('never produces NaN or Infinity for extreme or invalid inputs', () => {
    const altitudes = [-90, -25, -10, 0, 45, 90, Number.NaN, Number.POSITIVE_INFINITY];
    const azimuths = [-360, 0, 90, 180, 270, 720, Number.NaN, Number.NEGATIVE_INFINITY];

    for (const alt of altitudes) {
      for (const az of azimuths) {
        const p = projectAltAz(alt, az, vp);
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
  });

  it('finds the closest hit target within maxDistance and returns null otherwise', () => {
    const targets: HitTarget[] = [
      {
        id: 'body:Mars',
        name: 'Marte',
        kind: 'planet',
        x: 300,
        y: 250,
        altitude: 40,
        azimuth: 90,
        magnitude: 0.5,
      },
      {
        id: 'star:Sirius',
        name: 'Sirius',
        kind: 'star',
        x: 315,
        y: 252,
        altitude: 42,
        azimuth: 92,
        magnitude: -1.44,
      },
    ];

    const hit = findClosestTarget(312, 250, targets, 20);
    expect(hit?.id).toBe('star:Sirius');

    const miss = findClosestTarget(600, 600, targets, 20);
    expect(miss).toBeNull();
  });
});
