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
  ASCII_NOISE_FLOOR_PERCEPTUAL,
  ASCII_VOID_LINEAR_VEC3,
} from '../src/renderer/ascii/asciiPostEffect';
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

describe('Unified full-screen ASCII lens, Gargantua black hole, and 3D galaxy visual contracts', () => {
  it('registers all 17 deep-sky landmarks with finite 3D galactic coordinates', () => {
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-30T12:00:00Z'));

    const nebulae = registry.getNebulae();
    expect(nebulae).toHaveLength(NEBULA_DEFS.length);
    expect(nebulae).toHaveLength(17);

    const ids = nebulae.map((n) => n.def.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'orion-nebula',
        'carina-nebula',
        'eagle-nebula',
        'crab-nebula',
        'lagoon-nebula',
        'helix-nebula',
        'ring-nebula',
        'rosette-nebula',
        'pleiades',
        'omega-centauri',
        'hercules-m13',
        'andromeda-m31',
        'triangulum-m33',
        'lmc',
        'smc',
        'sombrero-m104',
        'whirlpool-m51',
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

  it('wires unified full-screen AsciiPostEffect with clean 0% bypass and zero-box void', () => {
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

    const d1x = getResponsiveCellSizeCss(1280, 1.0);
    expect(d1x.widthCss).toBe(ASCII_DESKTOP_1X_CELL_WIDTH_PX);
    expect(d1x.heightCss).toBe(ASCII_DESKTOP_1X_CELL_HEIGHT_PX);
    const cellDesktop = computeScreenCellSizePx(1.0, 1.0, 1280);
    expect(cellDesktop.widthPx).toBe(5.5);
    expect(cellDesktop.heightPx).toBe(8.5);
    const cellMobile = computeScreenCellSizePx(1.0, 1.0, 390);
    expect(cellMobile.widthPx).toBe(4.8);
    expect(cellMobile.heightPx).toBe(7.5);
    expect(UV_SEAM_DERIV_LIMIT).toBeGreaterThan(0.01);

    expect(ASCII_VOID_LINEAR_VEC3).toBe('vec3(0.0009, 0.0015, 0.0024)');
    expect(ASCII_NOISE_FLOOR_PERCEPTUAL).toBeGreaterThan(0.01);
    expect(ASCII_NOISE_FLOOR_PERCEPTUAL).toBeLessThan(0.12);

    const postEffectSrc = fs.readFileSync(
      path.resolve('src/renderer/ascii/asciiPostEffect.ts'),
      'utf8',
    );
    expect(postEffectSrc).toContain('if (uAsciiIntensity <= 0.001)');
    expect(postEffectSrc).toContain('mix(inputColor.rgb, asciiRgb, uAsciiIntensity)');
    expect(postEffectSrc).toContain('uAtlas');

    const postFxSrc = fs.readFileSync(path.resolve('src/renderer/postFx.ts'), 'utf8');
    expect(postFxSrc).toContain('new AsciiPostEffect');
    expect(postFxSrc).toContain('new BloomEffect');
    expect(postFxSrc).toContain('ToneMappingMode.ACES_FILMIC');

    expect(presetToShaderMode('dark-ascii-rpg')).toBe(0);
    expect(presetToShaderMode('tactical-radar')).toBe(1);
    expect(presetToShaderMode('subtle-glyphs')).toBe(2);
    expect(ASCII_MAX_LUMINANCE).toBeLessThanOrEqual(0.92);
    expect(BLOOM_LUMINANCE_THRESHOLD).toBe(1.0);
    expect(getPresetAsciiTuning('dark-ascii-rpg').cellBgFill).toBe(0.0);
    expect(getBloomResolutionScale('ultra')).toBe(1.0);
  });

  it('removes blocky per-ring UV snapping and enforces true linear #030508 night hemispheres', () => {
    const surfaceSrc = fs.readFileSync(
      path.resolve('src/renderer/ascii/asciiSurfaceMaterial.ts'),
      'utf8',
    );
    // No Minecraft cell snapping on Saturn rings or planets at 0% ASCII
    expect(surfaceSrc).not.toContain('drDx * offsetPx.x');
    expect(surfaceSrc).not.toContain('duvDx * offsetPx.x');
    expect(surfaceSrc).toContain('cassiniGap');
    expect(surfaceSrc).toContain('enckeGap');
    expect(surfaceSrc).toContain('VOID_LINEAR = vec3(0.0009, 0.0015, 0.0024)');
    expect(surfaceSrc).toContain('goldCity');

    const earthSrc = fs.readFileSync(
      path.resolve('src/renderer/ascii/earthAsciiMaterial.ts'),
      'utf8',
    );
    expect(earthSrc).not.toContain('dFdx(vUv) * offsetPx.x');
    expect(earthSrc).toContain('VOID_LINEAR = vec3(0.0009, 0.0015, 0.0024)');
    expect(earthSrc).toContain('goldCity');
    expect(earthSrc).toContain('uAltitudeKm');
  });

  it('defines unified nocturnal celestial palettes for planets, dwarfs, moons, and exoplanets', () => {
    expect(NOCTURNAL_VOID_HEX).toBe('#030508');
    for (const id of [
      'earth', 'moon', 'mercury', 'mars', 'venus', 'jupiter', 'saturn', 'saturn-ring',
      'uranus', 'neptune', 'vesta', 'sedna', 'mimas', 'rhea', 'iapetus', 'miranda',
      'titania', 'oberon', 'trappist-1b', 'trappist-1d', 'trappist-1e', 'trappist-1f',
      'kepler-22b', 'wasp-12b', 'poltergeist', 'asteroid',
    ]) {
      const pal = CELESTIAL_PALETTES[id];
      expect(pal).toBeDefined();
      expect(pal.shadowTint).toMatch(/^#[0-9a-f]{6}$/i);
    }

    const earthPal = getCelestialPalette('earth');
    const land = gradeToCelestialPalette([0.45, 0.38, 0.22], earthPal, false);
    const ocean = gradeToCelestialPalette([0.1, 0.25, 0.72], earthPal, true);
    expect(ocean[2]).toBeGreaterThan(ocean[0]);
    expect(land[1]).toBeGreaterThan(land[0]);
  });

  it('includes explicit Three.js logarithmicDepthBuffer chunks and v1.1 cinematic shader uniforms', () => {
    const shaderFiles = [
      'src/renderer/ascii/asciiSurfaceMaterial.ts',
      'src/renderer/ascii/earthAsciiMaterial.ts',
      'src/renderer/layers/blackHoleMesh.ts',
      'src/renderer/layers/galaxyLayer.ts',
      'src/renderer/layers/solarLayer.ts',
      'src/renderer/layers/orbitalTrafficLayer.ts',
      'src/renderer/layers/vfxLayer.ts',
      'src/renderer/layers/issModel.ts',
    ];
    for (const rel of shaderFiles) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      expect(src, rel).toContain('#include <logdepthbuf_pars_vertex>');
      expect(src, rel).toContain('#include <logdepthbuf_vertex>');
      expect(src, rel).toContain('#include <logdepthbuf_pars_fragment>');
      expect(src, rel).toContain('#include <logdepthbuf_fragment>');
    }

    const surfaceSrc = fs.readFileSync(
      path.resolve('src/renderer/ascii/asciiSurfaceMaterial.ts'),
      'utf8',
    );
    for (const sym of [
      'uBodyFeatureId',
      'uMoonShadowPos',
      'uPlanetshineDir',
      'uPlanetshineColor',
      'uSssStrength',
      'uEdgeWearStrength',
      'uAoStrength',
      'uFlowSpeed',
      'uRingStyle',
      'uAlphaMask',
    ]) {
      expect(surfaceSrc, sym).toContain(sym);
    }

    const bhSrc = fs.readFileSync(path.resolve('src/renderer/layers/blackHoleMesh.ts'), 'utf8');
    expect(bhSrc).toContain('photonRing');
    expect(bhSrc).toContain('beaming');
    expect(bhSrc).toContain('einstein');

    const solarSrc = fs.readFileSync(path.resolve('src/renderer/layers/solarLayer.ts'), 'utf8');
    expect(solarSrc).toContain('geo.center()');
    expect(solarSrc).toContain('frustumCulled = false');
    expect(solarSrc).toContain('createBlackHoleObject');

    for (const file of ['asteroid-monolith.glb', 'asteroid-cratered.glb', 'asteroid-shard.glb', 'surface-beacon.glb']) {
      const stats = fs.statSync(path.resolve('public/models', file));
      expect(stats.size).toBeGreaterThan(1024);
      expect(stats.size).toBeLessThan(150 * 1024);
    }
  });
});
