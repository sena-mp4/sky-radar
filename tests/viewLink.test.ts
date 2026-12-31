import { describe, expect, it } from 'vitest';
import { decodeViewHash, encodeViewHash, hasLiteQueryParam } from '../src/core/viewLink';

describe('viewLink URL hash & lite mode', () => {
  it('round-trips a valid shareable view state cleanly', () => {
    const hash = encodeViewHash({
      targetId: 'sgr-a',
      altitudeKm: 3.8e10,
      yawRad: 1.2345,
      pitchRad: -0.4567,
      visualPreset: 'tactical-radar',
      asciiIntensity: 0.85,
      timeScaleId: '1h',
    });
    expect(hash.startsWith('#')).toBe(true);

    const decoded = decodeViewHash(hash);
    expect(decoded?.targetId).toBe('sgr-a');
    expect(decoded?.altitudeKm).toBeCloseTo(3.8e10, -7);
    expect(decoded?.yawRad).toBeCloseTo(1.235, 2);
    expect(decoded?.pitchRad).toBeCloseTo(-0.457, 2);
    expect(decoded?.visualPreset).toBe('tactical-radar');
    expect(decoded?.asciiIntensity).toBeCloseTo(0.85, 2);
    expect(decoded?.timeScaleId).toBe('1h');
  });

  it('rejects malformed hashes and detects ?lite=1 emergency override', () => {
    expect(decodeViewHash('')).toBeNull();
    expect(decodeViewHash('#target=<script>alert(1)</script>')).toBeNull();
    expect(decodeViewHash('#alt=100')).toBeNull();
    expect(decodeViewHash('#target=earth&preset=bad&ascii=notnum')?.visualPreset).toBeUndefined();

    expect(hasLiteQueryParam('?lite=1')).toBe(true);
    expect(hasLiteQueryParam('?foo=bar&lite=true')).toBe(true);
    expect(hasLiteQueryParam('?lite=0')).toBe(false);
    expect(hasLiteQueryParam('')).toBe(false);
  });
});
