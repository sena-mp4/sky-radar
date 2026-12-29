import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEEP_SKY_OBJECTS,
  galacticToEquatorial,
  generateMilkyWaySamples,
} from '../src/astronomy/deepSkyCatalog';
import {
  computeApproachCameraState,
  createFlightStateFromOrbit,
  getFlightBasis,
  stepFlightCamera,
} from '../src/astronomy/flightMath';
import { parseAsteroidsFeed } from '../src/services/spaceFeeds';

describe('flightMath & deepSkyCatalog & real JPL asteroids', () => {
  it('promotes Orbit camera seamlessly into free-flight facing Earth and damps to rest', () => {
    let flight = createFlightStateFromOrbit(-5.09, -42.8, 29);
    expect(flight.freeFlight).toBe(true);
    const basis = getFlightBasis(flight.yawRad, flight.pitchRad);

    // Dot product between forward and (-pos) must be ~ +1 (facing Earth center)
    const len = Math.hypot(flight.pos.x, flight.pos.y, flight.pos.z);
    const dot =
      (basis.forward.x * -flight.pos.x +
        basis.forward.y * -flight.pos.y +
        basis.forward.z * -flight.pos.z) /
      len;
    expect(dot).toBeCloseTo(1, 5);

    // Thrust forward with WASD W
    for (let i = 0; i < 20; i++) {
      const step = stepFlightCamera(
        flight,
        { forward: 1, right: 0, up: 0, boost: false },
        0.016,
      );
      flight = step.state;
      expect(step.isMoving).toBe(true);
      expect(Math.hypot(flight.pos.x, flight.pos.y, flight.pos.z)).toBeGreaterThanOrEqual(
        11.39,
      );
    }

    // Release input -> damps smoothly to stop
    let stillMoving = true;
    for (let i = 0; i < 180; i++) {
      const step = stepFlightCamera(
        flight,
        { forward: 0, right: 0, up: 0, boost: false },
        0.03,
      );
      flight = step.state;
      stillMoving = step.isMoving;
      if (!stillMoving) break;
    }
    expect(stillMoving).toBe(false);
    expect(flight.vel).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('prevents clipping inside Earth and keeps approach camera aimed directly at target', () => {
    const insideFlight = stepFlightCamera(
      {
        pos: { x: 0, y: 0, z: 11.45 },
        yawRad: -Math.PI / 2,
        pitchRad: 0,
        vel: { x: 0, y: 0, z: -20 },
        freeFlight: true,
        speedMultiplier: 1,
      },
      { forward: 1, right: 0, up: 0, boost: true },
      0.05,
      11.4,
      355,
    );
    const r = Math.hypot(
      insideFlight.state.pos.x,
      insideFlight.state.pos.y,
      insideFlight.state.pos.z,
    );
    expect(r).toBeGreaterThanOrEqual(11.399);

    const targetPos = { x: 15, y: 2, z: -4 };
    const approach = computeApproachCameraState(
      targetPos,
      { x: 0, y: 0, z: 29 },
      2.4,
    );
    const basis = getFlightBasis(approach.yawRad, approach.pitchRad);
    const dx = targetPos.x - approach.pos.x;
    const dy = targetPos.y - approach.pos.y;
    const dz = targetPos.z - approach.pos.z;
    const dist = Math.hypot(dx, dy, dz);
    expect(dist).toBeCloseTo(2.4, 2);
    const aimDot =
      (basis.forward.x * dx + basis.forward.y * dy + basis.forward.z * dz) / dist;
    expect(aimDot).toBeCloseTo(1, 4);
  });

  it('generates valid J2000 deep-sky supernova remnants and Milky Way band samples', () => {
    expect(DEEP_SKY_OBJECTS.length).toBeGreaterThanOrEqual(5);
    const hasSnr = DEEP_SKY_OBJECTS.some((d) => d.style === 'snr');
    expect(hasSnr).toBe(true);

    for (const obj of DEEP_SKY_OBJECTS) {
      expect(obj.raHours).toBeGreaterThanOrEqual(0);
      expect(obj.raHours).toBeLessThan(24);
      expect(obj.decDeg).toBeGreaterThanOrEqual(-90);
      expect(obj.decDeg).toBeLessThanOrEqual(90);
      expect(obj.distanceLy).toBeGreaterThan(0);
    }

    // Galactic center (l=0, b=0) should be around RA ~17.76h, Dec ~-29 deg
    const gc = galacticToEquatorial(0, 0);
    expect(gc.raHours).toBeGreaterThan(17);
    expect(gc.raHours).toBeLessThan(18.5);
    expect(gc.decDeg).toBeGreaterThan(-32);
    expect(gc.decDeg).toBeLessThan(-26);

    const mw = generateMilkyWaySamples(300);
    expect(mw).toHaveLength(300);
    for (const s of mw) {
      const len = Math.hypot(s.eqDir.x, s.eqDir.y, s.eqDir.z);
      expect(len).toBeCloseTo(1, 5);
    }
  });

  it('contains real NASA/JPL CNEOS asteroids in public/data/asteroids.json (no offline placeholders)', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('public/data/asteroids.json'), 'utf8'),
    ) as unknown;
    const feed = parseAsteroidsFeed(raw);
    expect(['nasa-neows', 'jpl-cad']).toContain(feed.source);
    expect(feed.count).toBeGreaterThanOrEqual(10);
    for (const item of feed.items) {
      expect(item.name.toLowerCase()).not.toContain('exemplo offline');
      expect(item.nasaUrl).toMatch(/^https:\/\/ssd\.jpl\.nasa\.gov\//);
    }
  });

  it('ensures procedural textures and HUD avoid shadowBlur and inline style attrs, and CSS disables glass on low quality', () => {
    const texSrc = fs.readFileSync(
      path.resolve('src/renderer/proceduralTextures.ts'),
      'utf8',
    );
    expect(texSrc).not.toMatch(/\.shadowBlur\b/);

    const hudSrc = fs.readFileSync(path.resolve('src/ui/hud.ts'), 'utf8');
    expect(hudSrc).not.toMatch(/\sstyle="/i);

    const cssSrc = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
    expect(cssSrc).toContain(":root[data-quality='low']");
    expect(cssSrc).toMatch(/backdrop-filter\s*:\s*none/i);
    expect(cssSrc).toContain(":root[data-theme='light']");
    expect(cssSrc).toContain(":root[data-theme='night']");
  });
});
