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
  computeThirdPersonChaseCamera,
  createFlightStateFromOrbit,
  getFlightBasis,
  stepAutopilotFlight,
  stepFlightCamera,
  type FlightCameraState,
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

  it('banks rollRad on lateral input, boosts thrustLevel up to 1.8, preserves viewMode, and damps roll to zero', () => {
    let flight: FlightCameraState = {
      ...createFlightStateFromOrbit(0, 0, 30),
      viewMode: 'third-person',
    };

    for (let i = 0; i < 20; i++) {
      flight = stepFlightCamera(
        flight,
        { forward: 1, right: 1, up: 0, boost: true },
        0.025,
        0,
        950,
      ).state;
    }

    expect(flight.viewMode).toBe('third-person');
    expect(flight.boostActive).toBe(true);
    expect(flight.thrustLevel).toBeGreaterThan(1.0);
    expect(flight.thrustLevel).toBeLessThanOrEqual(1.8);
    expect(flight.rollRad).toBeGreaterThan(0.15);

    // Release input -> roll and thrust damp cleanly back to 0
    for (let i = 0; i < 90; i++) {
      flight = stepFlightCamera(
        flight,
        { forward: 0, right: 0, up: 0, boost: false },
        0.03,
        0,
        950,
      ).state;
    }
    expect(flight.boostActive).toBe(false);
    expect(flight.thrustLevel).toBe(0);
    expect(flight.rollRad).toBe(0);
  });

  it('positions 3rd-person spring-arm chase camera behind the ship with finite vectors and damping', () => {
    const ship = {
      ...createFlightStateFromOrbit(0, 0, 40),
      rollRad: 0.3,
    };
    const basis = getFlightBasis(ship.yawRad, ship.pitchRad);

    const first = computeThirdPersonChaseCamera(ship, null, 0.016, 5.4, 1.65);
    for (const v of [first.cameraPos, first.lookAt, first.cameraUp]) {
      expect(Number.isFinite(v.x)).toBe(true);
      expect(Number.isFinite(v.y)).toBe(true);
      expect(Number.isFinite(v.z)).toBe(true);
    }

    // Camera must sit behind the ship along -forward
    const relX = first.cameraPos.x - ship.pos.x;
    const relY = first.cameraPos.y - ship.pos.y;
    const relZ = first.cameraPos.z - ship.pos.z;
    const behindDot = relX * basis.forward.x + relY * basis.forward.y + relZ * basis.forward.z;
    expect(behindDot).toBeCloseTo(-5.4, 3);

    // LookAt must sit ahead of the ship
    const aheadDot =
      (first.lookAt.x - ship.pos.x) * basis.forward.x +
      (first.lookAt.y - ship.pos.y) * basis.forward.y +
      (first.lookAt.z - ship.pos.z) * basis.forward.z;
    expect(aheadDot).toBeGreaterThan(0);

    // cameraUp must remain unit length
    expect(Math.hypot(first.cameraUp.x, first.cameraUp.y, first.cameraUp.z)).toBeCloseTo(1, 5);

    // Spring-arm damping lags smoothly between previous and target pose
    const farPrev = { x: ship.pos.x + 20, y: ship.pos.y + 10, z: ship.pos.z + 20 };
    const damped = computeThirdPersonChaseCamera(ship, farPrev, 0.016, 5.4, 1.65);
    const distToPrev = Math.hypot(
      damped.cameraPos.x - farPrev.x,
      damped.cameraPos.y - farPrev.y,
      damped.cameraPos.z - farPrev.z,
    );
    const distToTarget = Math.hypot(
      damped.cameraPos.x - first.cameraPos.x,
      damped.cameraPos.y - first.cameraPos.y,
      damped.cameraPos.z - first.cameraPos.z,
    );
    expect(distToPrev).toBeGreaterThan(0.5);
    expect(distToTarget).toBeGreaterThan(0.5);
  });

  it('converges autopilot smoothly onto target standoff distance and clears autopilotTarget', () => {
    let flight = createFlightStateFromOrbit(10, 20, 60);
    const target = { x: 18, y: 12, z: -28 };
    const standoff = 6.0;
    let arrived = false;

    for (let i = 0; i < 400; i++) {
      const step = stepAutopilotFlight(flight, target, standoff, 0.03, 0, 900);
      flight = step.state;
      if (step.arrived) {
        arrived = true;
        break;
      }
    }

    expect(arrived).toBe(true);
    expect(flight.autopilotTarget).toBeNull();
    expect(flight.boostActive).toBe(false);
    expect(flight.thrustLevel).toBe(0);
    const dist = Math.hypot(
      flight.pos.x - target.x,
      flight.pos.y - target.y,
      flight.pos.z - target.z,
    );
    expect(dist).toBeCloseTo(standoff, 1);

    const basis = getFlightBasis(flight.yawRad, flight.pitchRad);
    const aimDot =
      (basis.forward.x * (target.x - flight.pos.x) +
        basis.forward.y * (target.y - flight.pos.y) +
        basis.forward.z * (target.z - flight.pos.z)) /
      dist;
    expect(aimDot).toBeCloseTo(1, 4);
  });
});
