/**
 * Pure URL hash & query-param serializer/parser for shareable Sky Radar views
 * and the `?lite=1` emergency Safe Mode override (zero DOM/Three.js dependencies).
 */

import type { VisualPreset } from './preferences';

export interface ViewLinkState {
  targetId: string;
  altitudeKm: number;
  yawRad: number;
  pitchRad: number;
  visualPreset: VisualPreset;
  asciiIntensity: number; // 0..1
  timeScaleId: string;
}

const VALID_PRESETS: ReadonlySet<string> = new Set([
  'dark-ascii-rpg',
  'tactical-radar',
  'subtle-glyphs',
]);

const VALID_TIME_SCALES: ReadonlySet<string> = new Set(['live', '1m', '1h', '1d', '1mo']);

export function hasLiteQueryParam(search: string): boolean {
  if (!search || typeof search !== 'string') return false;
  const q = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(q);
  const lite = params.get('lite');
  return lite === '1' || lite === 'true';
}

export function encodeViewHash(state: ViewLinkState): string {
  const params = new URLSearchParams();
  const safeTarget = state.targetId.trim().slice(0, 48) || 'earth';
  params.set('target', safeTarget);
  if (Number.isFinite(state.altitudeKm) && state.altitudeKm > 0) {
    params.set('alt', state.altitudeKm >= 1000 ? state.altitudeKm.toExponential(3) : state.altitudeKm.toFixed(1));
  }
  if (Number.isFinite(state.yawRad)) {
    params.set('yaw', state.yawRad.toFixed(3));
  }
  if (Number.isFinite(state.pitchRad)) {
    params.set('pitch', state.pitchRad.toFixed(3));
  }
  if (VALID_PRESETS.has(state.visualPreset)) {
    params.set('preset', state.visualPreset);
  }
  if (Number.isFinite(state.asciiIntensity)) {
    params.set('ascii', Math.max(0, Math.min(1, state.asciiIntensity)).toFixed(2));
  }
  if (VALID_TIME_SCALES.has(state.timeScaleId)) {
    params.set('ts', state.timeScaleId);
  }
  return `#${params.toString()}`;
}

export function decodeViewHash(hash: string): Partial<ViewLinkState> | null {
  if (!hash || typeof hash !== 'string') return null;
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned.trim()) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(cleaned);
  } catch {
    return null;
  }

  const target = params.get('target')?.trim();
  if (!target || !/^[a-z0-9][a-z0-9._-]{0,47}$/i.test(target)) {
    return null;
  }

  const out: Partial<ViewLinkState> = { targetId: target };

  const altRaw = Number(params.get('alt'));
  if (Number.isFinite(altRaw) && altRaw > 0 && altRaw < 5e12) {
    out.altitudeKm = altRaw;
  }

  const yawRaw = Number(params.get('yaw'));
  if (Number.isFinite(yawRaw) && Math.abs(yawRaw) < 100) {
    out.yawRad = yawRaw;
  }

  const pitchRaw = Number(params.get('pitch'));
  if (Number.isFinite(pitchRaw) && Math.abs(pitchRaw) <= Math.PI) {
    out.pitchRad = pitchRaw;
  }

  const presetRaw = params.get('preset');
  if (presetRaw && VALID_PRESETS.has(presetRaw)) {
    out.visualPreset = presetRaw as VisualPreset;
  }

  const asciiRaw = Number(params.get('ascii'));
  if (params.has('ascii') && Number.isFinite(asciiRaw)) {
    out.asciiIntensity = Math.max(0, Math.min(1, asciiRaw));
  }

  const tsRaw = params.get('ts');
  if (tsRaw && VALID_TIME_SCALES.has(tsRaw)) {
    out.timeScaleId = tsRaw;
  }

  return out;
}
