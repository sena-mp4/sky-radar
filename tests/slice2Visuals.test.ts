import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CelestialRegistry,
  GALILEAN_MOON_ORBITS,
  NEBULA_DEFS,
} from '../src/core/celestialRegistry';
import { distanceVec3 } from '../src/core/universeScale';
import {
  ASCII_ATLAS_HEIGHT,
  ASCII_ATLAS_WIDTH,
  ASCII_CELL_HEIGHT_PX,
  ASCII_CELL_WIDTH_PX,
  ASCII_CELLS_PER_ROW,
  ASCII_DESKTOP_1X_CELL_HEIGHT_PX,
  ASCII_DESKTOP_1X_CELL_WIDTH_PX,
  ASCII_MOBILE_CELL_HEIGHT_PX,
  ASCII_MOBILE_CELL_WIDTH_PX,
  ASCII_TRACK_CHARS,
  ASCII_TRACK_COUNT,
  computeScreenCellSizePx,
  getResponsiveCellSizeCss,
  presetToShaderMode,
} from '../src/renderer/ascii/glyphAtlas';
import {
  ASCII_MAX_LUMINANCE,
  UV_SEAM_DERIV_LIMIT,
  getPresetAsciiTuning,
} from '../src/renderer/ascii/asciiSurfaceMaterial';
import {
  CELESTIAL_PALETTES,
  NOCTURNAL_NEBULA_PALETTES,
  NOCTURNAL_VOID_HEX,
  getCelestialPalette,
  gradeToCelestialPalette,
} from '../src/renderer/ascii/celestialPalette';
import {
  BLOOM_LUMINANCE_THRESHOLD,
  getBloomResolutionScale,
} from '../src/renderer/postFx';

describe('Slice 2 & 3 celestial & unified nocturnal ASCII visual contracts', () => {
  it('registers all 5 navigable volumetric nebulae with finite 3D galactic coordinates', () => {
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-30T12:00:00Z'));

    const nebulae = registry.getNebulae();
    expect(nebulae).toHaveLength(NEBULA_DEFS.length);
    expect(nebulae).toHaveLength(5);

    const ids = nebulae.map((n) => n.def.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'orion-nebula',
        'carina-nebula',
        'eagle-nebula',
        'crab-nebula',
        'lagoon-nebula',
      ]),
    );

    for (const n of nebulae) {
      expect(Number.isFinite(n.worldPos.x)).toBe(true);
      expect(Number.isFinite(n.worldPos.y)).toBe(true);
      expect(Number.isFinite(n.worldPos.z)).toBe(true);
      expect(n.distanceFromSunKm).toBeGreaterThan(1e9);
      expect(n.def.radiusKm).toBeGreaterThan(1e9);
      expect(NOCTURNAL_NEBULA_PALETTES[n.def.id]).toBeDefined();
    }
  });

  it('orbits all 4 Galilean moons dynamically around Jupiter', () => {
    const registry = new CelestialRegistry();
    const t0 = new Date('2026-12-30T00:00:00Z');
    const t1 = new Date('2026-12-31T00:00:00Z');

    registry.update(t0);
    const j0 = registry.getBody('jupiter')!;
    const io0 = registry.getBody('io')!;
    expect(io0.def.parentId).toBe('jupiter');

    for (const spec of GALILEAN_MOON_ORBITS) {
      const m = registry.getBody(spec.id)!;
      expect(m).toBeDefined();
      const d = distanceVec3(j0.worldPos, m.worldPos);
      expect(d).toBeCloseTo(spec.semiMajorKm, -2);
    }

    registry.update(t1);
    const j1 = registry.getBody('jupiter')!;
    const io1 = registry.getBody('io')!;
    const rel0 = {
      x: io0.worldPos.x - j0.worldPos.x,
      y: io0.worldPos.y - j0.worldPos.y,
      z: io0.worldPos.z - j0.worldPos.z,
    };
    const rel1 = {
      x: io1.worldPos.x - j1.worldPos.x,
      y: io1.worldPos.y - j1.worldPos.y,
      z: io1.worldPos.z - j1.worldPos.z,
    };
    expect(distanceVec3(rel0, rel1)).toBeGreaterThan(100_000);
  });

  it('keeps refined micro-glyph cell sizes, zero-box dark-ascii-rpg void, and luminance ceiling', () => {
    expect(ASCII_TRACK_CHARS).toHaveLength(ASCII_TRACK_COUNT);
    expect(ASCII_ATLAS_WIDTH).toBe(1024);
    expect(ASCII_ATLAS_HEIGHT).toBe(288);
    expect(ASCII_CELL_WIDTH_PX).toBe(5.5);
    expect(ASCII_CELL_HEIGHT_PX).toBe(8.5);
    expect(ASCII_MOBILE_CELL_WIDTH_PX).toBe(4.8);
    expect(ASCII_MOBILE_CELL_HEIGHT_PX).toBe(7.5);
    for (const row of ASCII_TRACK_CHARS) {
      expect(row).toHaveLength(ASCII_CELLS_PER_ROW);
    }

    const cellDesktop = computeScreenCellSizePx(1.0, 1.0, 1280);
    expect(cellDesktop.widthPx).toBe(5.5);
    expect(cellDesktop.heightPx).toBe(8.5);
    const cellDesktop2x = computeScreenCellSizePx(2.0, 1.0, 1280);
    expect(cellDesktop2x.widthPx).toBe(11.0);
    expect(cellDesktop2x.heightPx).toBe(17.0);
    const cellMobile = computeScreenCellSizePx(1.0, 1.0, 390);
    expect(cellMobile.widthPx).toBe(4.8);
    expect(cellMobile.heightPx).toBe(7.5);
    const cellTiny = computeScreenCellSizePx(0.1);
    expect(cellTiny.widthPx).toBeGreaterThanOrEqual(3.0);
    expect(cellTiny.heightPx).toBeGreaterThanOrEqual(5.0);
    expect(UV_SEAM_DERIV_LIMIT).toBeGreaterThan(0.01);
    expect(UV_SEAM_DERIV_LIMIT).toBeLessThan(0.2);

    const asciiSrc = fs.readFileSync(
      path.resolve('src/renderer/ascii/asciiSurfaceMaterial.ts'),
      'utf8',
    );
    expect(asciiSrc).toContain('gl_FragCoord.xy / cellSizePx');
    expect(asciiSrc).toContain('dFdx(vUv)');
    expect(asciiSrc).toContain('dFdy(vUv)');
    expect(asciiSrc).toContain('seamSafe');
    expect(asciiSrc).toContain('uDpr');
    expect(asciiSrc).toContain('gradeToCelestialPalette');

    expect(presetToShaderMode('dark-ascii-rpg')).toBe(0);
    expect(presetToShaderMode('tactical-radar')).toBe(1);
    expect(presetToShaderMode('subtle-glyphs')).toBe(2);

    expect(ASCII_MAX_LUMINANCE).toBeLessThanOrEqual(0.92);
    expect(BLOOM_LUMINANCE_THRESHOLD).toBe(1.0);

    // Zero tinted cell boxes in dark-ascii-rpg preset
    expect(getPresetAsciiTuning('dark-ascii-rpg').cellBgFill).toBe(0.0);
    expect(getPresetAsciiTuning('tactical-radar').cellBgFill).toBeLessThanOrEqual(0.02);
    expect(getPresetAsciiTuning('subtle-glyphs').cellBgFill).toBeLessThanOrEqual(0.02);

    for (const preset of ['dark-ascii-rpg', 'tactical-radar', 'subtle-glyphs'] as const) {
      const tuning = getPresetAsciiTuning(preset);
      expect(tuning.maxLuminance).toBeLessThan(BLOOM_LUMINANCE_THRESHOLD);
      expect(tuning.maxLuminance).toBeLessThanOrEqual(0.92);
    }

    expect(getBloomResolutionScale('ultra')).toBe(1.0);
    expect(getBloomResolutionScale('high')).toBeGreaterThan(getBloomResolutionScale('balanced'));
  });

  it('defines unified nocturnal celestial palettes and grades textures into [0..1]', () => {
    expect(NOCTURNAL_VOID_HEX).toBe('#030508');
    const expectedBodies = [
      'earth',
      'moon',
      'mercury',
      'mars',
      'venus',
      'jupiter',
      'saturn',
      'saturn-ring',
      'uranus',
      'neptune',
      'asteroid',
    ];
    for (const id of expectedBodies) {
      const pal = CELESTIAL_PALETTES[id];
      expect(pal).toBeDefined();
      expect(pal.shadowTint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(pal.midTint).toMatch(/^#[0-9a-f]{6}$/i);
      expect(pal.highlightTint).toMatch(/^#[0-9a-f]{6}$/i);
    }

    const earthPal = getCelestialPalette('earth');
    const land = gradeToCelestialPalette([0.45, 0.38, 0.22], earthPal, false);
    const ocean = gradeToCelestialPalette([0.1, 0.25, 0.72], earthPal, true);
    for (const ch of [...land, ...ocean]) {
      expect(ch).toBeGreaterThanOrEqual(0);
      expect(ch).toBeLessThanOrEqual(1);
    }
    // Graded ocean leans cool cyan-blue while land leans emerald-silver
    expect(ocean[2]).toBeGreaterThan(ocean[0]);
    expect(land[1]).toBeGreaterThan(land[0]);
  });

  it('includes explicit Three.js logarithmicDepthBuffer chunks across all custom shaders', () => {
    const shaderFiles = [
      'src/renderer/ascii/asciiSurfaceMaterial.ts',
      'src/renderer/ascii/earthAsciiMaterial.ts',
      'src/renderer/layers/galaxyLayer.ts',
      'src/renderer/layers/solarLayer.ts',
    ];
    for (const rel of shaderFiles) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      expect(src).toContain('#include <logdepthbuf_pars_vertex>');
      expect(src).toContain('#include <logdepthbuf_vertex>');
      expect(src).toContain('#include <logdepthbuf_pars_fragment>');
      expect(src).toContain('#include <logdepthbuf_fragment>');
    }
  });

  it('enforces 100% Universal ASCII city lights, star sprites, desktop 1x sharpness, and exoplanet palettes', () => {
    const d1x = getResponsiveCellSizeCss(1280, 1.0);
    expect(d1x.widthCss).toBe(ASCII_DESKTOP_1X_CELL_WIDTH_PX);
    expect(d1x.heightCss).toBe(ASCII_DESKTOP_1X_CELL_HEIGHT_PX);

    const earthShader = fs.readFileSync(path.resolve('src/renderer/ascii/earthAsciiMaterial.ts'), 'utf8');
    expect(earthShader).toContain('cityGlyph');
    expect(earthShader).toContain('uAltitudeKm');
    expect(earthShader).toContain('horizonGlow');

    const surfaceShader = fs.readFileSync(path.resolve('src/renderer/ascii/asciiSurfaceMaterial.ts'), 'utf8');
    expect(surfaceShader).toContain('cityGlyph');
    expect(surfaceShader).toContain('uArchetype');
    expect(surfaceShader).not.toContain('0.08 + 0.92 * sunWrap');

    const galaxySrc = fs.readFileSync(path.resolve('src/renderer/layers/galaxyLayer.ts'), 'utf8');
    expect(galaxySrc).toContain('uSpriteSheet');
    expect(galaxySrc).toContain('uAsciiIntensity');
    expect(galaxySrc).toContain('depthTest: true');

    for (const id of ['proxima-b', 'trappist-1e', 'kepler-186f', '55-cancri-e', 'hd-189733-b', 'k2-18-b', '51-pegasi-b']) {
      expect(CELESTIAL_PALETTES[id]).toBeDefined();
    }

    // Confirm Sculta sculpted GLB models exist and stay lightweight (<150 KB each)
    for (const file of ['asteroid-monolith.glb', 'asteroid-cratered.glb', 'asteroid-shard.glb', 'surface-beacon.glb']) {
      const stats = fs.statSync(path.resolve('public/models', file));
      expect(stats.size).toBeGreaterThan(1024);
      expect(stats.size).toBeLessThan(150 * 1024);
    }
  });
});
