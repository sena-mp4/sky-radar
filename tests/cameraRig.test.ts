import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/core/cameraRig';
import {
  CelestialRegistry,
  GALACTIC_CENTER_WORLD_POS,
} from '../src/core/celestialRegistry';
import {
  OBSERVABLE_UNIVERSE_RADIUS_KM,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  distanceVec3,
  galacticLyToWorldKm,
  worldKmToGalacticLy,
} from '../src/core/universeScale';

const EARTH_POS = { x: 1.496e8, y: 0, z: 0 };
const EARTH_R = 6_371;

describe('CameraRig', () => {
  it('orbits smoothly with damping and applies gentle auto horizon tilt near atmosphere', () => {
    const rig = new CameraRig({
      focusId: 'earth',
      focusRadiusKm: EARTH_R,
      initialDistanceKm: EARTH_R * 4,
      autoTilt: true,
    });
    rig.snapToFocus('earth', EARTH_POS, EARTH_R * 3, EARTH_R);
    const startPose = rig.getPose();
    expect(startPose.tiltDeg).toBeLessThan(1);

    rig.orbitDrag(120, -40);
    const midPose = rig.step(0.05, EARTH_POS, EARTH_R);
    expect(midPose.yawRad).not.toBe(startPose.yawRad);

    // Zoom close to surface and verify auto horizon tilt activates
    rig.snapToFocus('earth', EARTH_POS, 400, EARTH_R);
    for (let i = 0; i < 40; i++) {
      rig.step(0.05, EARTH_POS, EARTH_R);
    }
    const lowPose = rig.getPose();
    expect(lowPose.tiltDeg).toBeGreaterThan(15);
  });

  it('transitions seamlessly into WASD free flight with boost', () => {
    const rig = new CameraRig({ focusId: 'earth', focusRadiusKm: EARTH_R });
    rig.snapToFocus('earth', EARTH_POS, EARTH_R * 3, EARTH_R);
    const before = rig.getPose().position;

    for (let i = 0; i < 10; i++) {
      rig.step(0.05, EARTH_POS, EARTH_R, {
        forward: 1,
        right: 0,
        up: 0.5,
        boost: true,
      });
    }

    const after = rig.getPose();
    expect(after.mode).toBe('free');
    expect(distanceVec3(before, after.position)).toBeGreaterThan(5_000);

    const toggled = rig.toggleMode();
    expect(toggled).toBe('orbit');
  });

  it('flies along a curved spline and cancels immediately on user drag', () => {
    const rig = new CameraRig({ focusId: 'earth', focusRadiusKm: EARTH_R });
    rig.snapToFocus('earth', EARTH_POS, EARTH_R * 3, EARTH_R);

    const marsPos = { x: -2.2e8, y: 1e6, z: 5e7 };
    rig.flyTo('mars', marsPos, 15_000, 3_389.5, 1.0);
    expect(rig.getPose().isFlyingTo).toBe(true);

    // Mid-flight cancel on user drag
    rig.step(0.25, marsPos, 3_389.5);
    rig.orbitDrag(15, 0);
    expect(rig.getPose().isFlyingTo).toBe(false);

    // Complete a fresh fly-to
    rig.flyTo('mars', marsPos, 15_000, 3_389.5, 1.0);
    for (let i = 0; i < 25; i++) {
      rig.step(0.05, marsPos, 3_389.5);
    }
    const arrived = rig.getPose();
    expect(arrived.isFlyingTo).toBe(false);
    expect(arrived.altitudeKm).toBeCloseTo(15_000, -1);
  });

  it('supports flight speed gears (precision/cruise/warp) and horizon view mode', () => {
    const rig = new CameraRig({ focusId: 'earth', focusRadiusKm: EARTH_R });
    rig.snapToFocus('earth', EARTH_POS, EARTH_R * 4, EARTH_R);
    expect(rig.getFlightGear()).toBe('cruise');
    rig.setFlightGear('precision');
    expect(rig.getFlightGear()).toBe('precision');
    rig.cycleFlightGear();
    expect(rig.getFlightGear()).toBe('cruise');
    rig.cycleFlightGear();
    expect(rig.getFlightGear()).toBe('warp');

    rig.setViewMode('horizon');
    for (let i = 0; i < 40; i++) {
      rig.step(0.05, EARTH_POS, EARTH_R);
    }
    const horizonPose = rig.getPose();
    expect(horizonPose.viewMode).toBe('horizon');
    expect(horizonPose.tiltDeg).toBeGreaterThan(35);

    rig.cycleViewMode();
    expect(rig.getViewMode()).toBe('free');
    rig.cycleViewMode();
    expect(rig.getViewMode()).toBe('orbit');
  });

  it('enforces elastic observable-universe boundary and exposes nearBoundary flag', () => {
    const boundaryRadius = 1_000_000;
    const rig = new CameraRig({
      focusId: 'earth',
      focusRadiusKm: EARTH_R,
      boundaryCenter: { x: 0, y: 0, z: 0 },
      boundaryRadiusKm: boundaryRadius,
    });
    rig.snapToFocus('earth', { x: boundaryRadius * 0.92, y: 0, z: 0 }, 5_000, EARTH_R);
    rig.setFlightGear('warp');

    for (let i = 0; i < 40; i++) {
      rig.step(0.08, { x: boundaryRadius * 0.92, y: 0, z: 0 }, EARTH_R, {
        forward: 1,
        right: 0,
        up: 0,
        boost: true,
      });
    }
    const pose = rig.getPose();
    const dist = Math.hypot(pose.position.x, pose.position.y, pose.position.z);
    expect(Number.isFinite(dist)).toBe(true);
    expect(dist).toBeLessThanOrEqual(boundaryRadius);
    expect(pose.nearBoundary).toBe(true);
  });

  it('never triggers false GALACTIC RIM badge at Earth, ISS, Saturn, or Pluto', () => {
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-31T00:00:00Z'));

    const rig = new CameraRig({
      focusId: 'earth',
      focusRadiusKm: EARTH_R,
      boundaryCenter: GALACTIC_CENTER_WORLD_POS,
      boundaryRadiusKm: OBSERVABLE_UNIVERSE_RADIUS_KM,
    });

    for (const id of ['earth', 'iss', 'saturn', 'pluto'] as const) {
      const st = registry.getBody(id)!;
      rig.snapToFocus(id, st.worldPos, Math.max(st.def.radiusKm * 3, 400), st.def.radiusKm);
      const pose = rig.step(0.05, st.worldPos, st.def.radiusKm);
      expect(pose.nearBoundary).toBe(false);
      const distFromCenterKm = distanceVec3(pose.position, GALACTIC_CENTER_WORLD_POS);
      const distLy = worldKmToGalacticLy(distFromCenterKm);
      expect(distLy).toBeGreaterThan(25_000);
      expect(distLy).toBeLessThan(30_000);
    }

    // Approach >= 88% of OBSERVABLE_UNIVERSE_RADIUS_LY from Galactic Center
    const farDistKm = galacticLyToWorldKm(OBSERVABLE_UNIVERSE_RADIUS_LY * 0.90);
    const farPos = {
      x: GALACTIC_CENTER_WORLD_POS.x + farDistKm,
      y: GALACTIC_CENTER_WORLD_POS.y,
      z: GALACTIC_CENTER_WORLD_POS.z,
    };
    rig.snapToFocus('sgr-a', farPos, 10_000, EARTH_R);
    expect(rig.step(0.05, farPos, EARTH_R).nearBoundary).toBe(true);
  });
});
