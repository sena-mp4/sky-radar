import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONE_PAD_DEG,
  buildViewCone,
  computeAngularSizeRad,
  createCullStats,
  isSphereInViewCone,
  recordCullDecision,
  resetCullStats,
} from '../src/core/viewCone';

describe('ViewConeCuller & angular-size LOD', () => {
  it('keeps objects ahead visible and culls objects strictly behind the camera', () => {
    const cone = buildViewCone({ x: 0, y: 0, z: -1 }, 52, 16 / 9, DEFAULT_CONE_PAD_DEG, 100, true);
    expect(isSphereInViewCone(0, 0, -5_000, 100, cone)).toBe(true);
    expect(isSphereInViewCone(0, 0, 5_000, 100, cone)).toBe(false);
    expect(isSphereInViewCone(100, 0, 2_000, 50, cone)).toBe(false);
  });

  it('pre-warms objects entering the +24° margin beyond viewport corners (zero pop-in)', () => {
    const cone = buildViewCone({ x: 0, y: 0, z: -1 }, 52, 16 / 9, 24, 10, true);
    // Horizontal half-FOV at 16:9 with 52° vFOV is ~40.7°; diagonal corner is ~45.7°.
    // At 62° off-axis (outside screen edge, strictly inside +24° pre-warm margin -> ~69.7°):
    const ang = (62 * Math.PI) / 180;
    expect(isSphereInViewCone(Math.sin(ang) * 5_000, 0, -Math.cos(ang) * 5_000, 10, cone)).toBe(
      true,
    );
    // At 85° off-axis (well outside the padded cone):
    const farAng = (85 * Math.PI) / 180;
    expect(
      isSphereInViewCone(Math.sin(farAng) * 5_000, 0, -Math.cos(farAng) * 5_000, 10, cone),
    ).toBe(false);
  });

  it('always keeps spheres inside the near-field safety bubble and when disabled', () => {
    const cone = buildViewCone({ x: 0, y: 0, z: -1 }, 52, 16 / 9, 24, 250, true);
    // Directly behind camera but within near safety bubble (250 + 50 radius)
    expect(isSphereInViewCone(0, 0, 200, 50, cone)).toBe(true);

    const disabled = buildViewCone({ x: 0, y: 0, z: -1 }, 52, 16 / 9, 24, 10, false);
    expect(isSphereInViewCone(0, 0, 99_999, 1, disabled)).toBe(true);
  });

  it('computes angular diameter in radians and tracks cull stats accurately', () => {
    expect(computeAngularSizeRad(1000, 3)).toBeCloseTo(0.006, 4);
    expect(computeAngularSizeRad(0, 10)).toBeGreaterThan(1);

    const stats = createCullStats();
    expect(recordCullDecision(stats, true)).toBe(true);
    expect(recordCullDecision(stats, false)).toBe(false);
    expect(recordCullDecision(stats, false)).toBe(false);
    expect(stats).toEqual({ visibleCount: 1, culledCount: 2 });
    resetCullStats(stats);
    expect(stats).toEqual({ visibleCount: 0, culledCount: 0 });
  });
});
