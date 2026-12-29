import fs from 'node:fs';
import path from 'node:path';
import {
  AdditiveBlending,
  BackSide,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Texture,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  CELESTIAL_SEGMENT_BUDGET,
  countGeometryTriangles,
  createUranusRingGeometry,
} from '../src/renderer/celestialMeshes';
import { createNasaPunkCockpit } from '../src/renderer/cockpitGeometry';
import {
  createAtmosphereShellMaterial,
  createBlackHoleCoreShaderMaterial,
  createEarthShaderMaterial,
  createGalaxyNebulaShaderMaterial,
  createGalaxyStarShaderMaterial,
  createPlanetLitShaderMaterial,
  createSaturnRingShaderMaterial,
  createSunCoronaMaterial,
  createSunPlasmaMaterial,
  createThrusterPlumeShaderMaterial,
} from '../src/renderer/planetShaders';
import {
  buildFallbackCoastlines,
  createProceduralTextureBank,
  disposeTextureBank,
  rasterizeCoastlinesMask,
  TextureQualityTier,
} from '../src/renderer/proceduralTextures';
import {
  createProceduralIssModel,
  createProceduralObservatoryModel,
  createProceduralProbeModel,
} from '../src/renderer/spacecraftModels';

describe('planetShaders', () => {
  it('constructs all custom ShaderMaterials with clean uniforms, tonemapping, and colorspace safety', () => {
    const tex = new Texture();
    const normalTex = new Texture();
    const sunDir = new Vector3(1, 0.3, -0.5);

    const earth = createEarthShaderMaterial({
      dayMap: tex,
      nightMap: tex,
      cloudMap: tex,
      specularMap: tex,
      normalMap: normalTex,
      sunDir,
      enableCityLights: true,
      enableClouds: true,
      enableSpecular: true,
      cloudOpacity: 0.62,
      papercraftMode: true,
    });
    expect(earth).toBeInstanceOf(ShaderMaterial);
    expect(earth.uniforms.uDayMap.value).toBe(tex);
    expect(earth.uniforms.uNormalMap.value).toBe(normalTex);
    expect(earth.uniforms.uHasNormalMap.value).toBe(1);
    expect(earth.uniforms.uCloudOpacity.value).toBeCloseTo(0.62, 5);
    expect(earth.uniforms.uPapercraft.value).toBe(1);
    expect(earth.uniforms.uSunDir.value.length()).toBeCloseTo(1, 5);
    expect(earth.fragmentShader).toContain('perturbNormalFromMap');
    expect(earth.fragmentShader).toContain('paperGrain');

    const earthDefaults = createEarthShaderMaterial({
      dayMap: tex,
      nightMap: tex,
      cloudMap: tex,
      specularMap: tex,
      sunDir,
    });
    expect(earthDefaults.uniforms.uNormalMap.value).toBe(tex);
    expect(earthDefaults.uniforms.uHasNormalMap.value).toBe(0);
    expect(earthDefaults.uniforms.uCloudOpacity.value).toBeCloseTo(0.48, 5);
    expect(earthDefaults.uniforms.uPapercraft.value).toBe(0);

    const atmo = createAtmosphereShellMaterial({
      dayColor: 0x4da6ff,
      twilightColor: 0xff7b42,
      power: 3.6,
      intensity: 0.9,
    });
    expect(atmo.side).toBe(BackSide);
    expect(atmo.blending).toBe(AdditiveBlending);
    expect(atmo.depthWrite).toBe(false);
    expect(atmo.transparent).toBe(true);
    expect(atmo.fragmentShader).toContain('smoothstep(0.0, 0.28, ndv)');

    const sunPlasma = createSunPlasmaMaterial(tex);
    expect(sunPlasma.uniforms.uBaseMap.value).toBe(tex);
    expect(sunPlasma.uniforms.uTime.value).toBe(0);
    expect(sunPlasma.fragmentShader).toContain('fbm4');
    expect(sunPlasma.fragmentShader).toContain('sunspots');
    expect(sunPlasma.fragmentShader).toContain('faculae');

    const sunCorona = createSunCoronaMaterial();
    expect(sunCorona.side).toBe(BackSide);
    expect(sunCorona.blending).toBe(AdditiveBlending);
    expect(sunCorona.depthWrite).toBe(false);
    expect(sunCorona.fragmentShader).toContain('streamers');

    const planetLit = createPlanetLitShaderMaterial({
      map: tex,
      bumpMap: tex,
      normalMap: normalTex,
      sunDir,
      rimColor: 0x7cb8ff,
      rimStrength: 0.3,
      bandFlowSpeed: 0.01,
      papercraftMode: true,
    });
    expect(planetLit.uniforms.uHasBump.value).toBe(1);
    expect(planetLit.uniforms.uHasNormalMap.value).toBe(1);
    expect(planetLit.uniforms.uNormalMap.value).toBe(normalTex);
    expect(planetLit.uniforms.uPapercraft.value).toBe(1);
    expect(planetLit.uniforms.uBandFlowSpeed.value).toBeCloseTo(0.01, 5);

    const ring = createSaturnRingShaderMaterial({
      ringMap: tex,
      planetCenter: new Vector3(0, 0, 0),
      planetRadius: 1.0,
      sunDir,
      enablePlanetShadow: true,
    });
    expect(ring.side).toBe(DoubleSide);
    expect(ring.transparent).toBe(true);
    expect(ring.depthWrite).toBe(false);
    expect(ring.uniforms.uEnableShadow.value).toBe(1);

    const galaxyStars = createGalaxyStarShaderMaterial(1.5, tex);
    expect(galaxyStars.uniforms.uPixelRatio.value).toBeCloseTo(1.5, 5);
    expect(galaxyStars.uniforms.uSprite.value).toBe(tex);
    expect(galaxyStars.vertexShader).toContain('aOmega * uTime');
    expect(galaxyStars.blending).toBe(AdditiveBlending);
    expect(galaxyStars.depthWrite).toBe(false);

    const galaxyNebula = createGalaxyNebulaShaderMaterial(tex);
    expect(galaxyNebula.uniforms.uSprite.value).toBe(tex);
    expect(galaxyNebula.vertexShader).toContain('aOmega * uTime');
    expect(galaxyNebula.blending).toBe(AdditiveBlending);
    expect(galaxyNebula.depthWrite).toBe(false);

    const blackHole = createBlackHoleCoreShaderMaterial();
    expect(blackHole.uniforms.uTime.value).toBe(0);
    expect(blackHole.side).toBe(DoubleSide);
    expect(blackHole.transparent).toBe(true);
    expect(blackHole.fragmentShader).toContain('einsteinRing');

    const thruster = createThrusterPlumeShaderMaterial();
    expect(thruster.uniforms.uTime.value).toBe(0);
    expect(thruster.uniforms.uThrust.value).toBeGreaterThan(0);
    expect(thruster.uniforms.uBoost.value).toBe(0);
    expect(thruster.blending).toBe(AdditiveBlending);
    expect(thruster.depthWrite).toBe(false);

    const allMaterials = [
      earth,
      earthDefaults,
      atmo,
      sunPlasma,
      sunCorona,
      planetLit,
      ring,
      galaxyStars,
      galaxyNebula,
      blackHole,
      thruster,
    ];

    for (const mat of allMaterials) {
      const tmIdx = mat.fragmentShader.indexOf('#include <tonemapping_fragment>');
      const csIdx = mat.fragmentShader.indexOf('#include <colorspace_fragment>');
      expect(tmIdx).toBeGreaterThan(-1);
      expect(csIdx).toBeGreaterThan(tmIdx);
      mat.dispose();
    }
    tex.dispose();
    normalTex.dispose();
  });
});

describe('proceduralTextures & Earth coastline fallback', () => {
  it('contains zero shadowBlur calls in proceduralTextures.ts', () => {
    const src = fs.readFileSync(path.resolve('src/renderer/proceduralTextures.ts'), 'utf8');
    expect(src).not.toContain('shadowBlur');
  });

  it('rasterizes coastlines without DOM using fallback silhouettes and custom polygons', () => {
    const fallbackPolys = buildFallbackCoastlines();
    expect(fallbackPolys.length).toBeGreaterThanOrEqual(6);

    const fallbackMask = rasterizeCoastlinesMask(128, 64);
    let landCount = 0;
    for (let i = 0; i < fallbackMask.length; i++) {
      landCount += fallbackMask[i];
    }
    expect(landCount).toBeGreaterThan(200);
    expect(landCount).toBeLessThan(fallbackMask.length);

    // Simple square polygon centered at (0, 0) spanning lon [-30..30], lat [-20..20]
    const boxMask = rasterizeCoastlinesMask(180, 90, [
      [-30, -20, 30, -20, 30, 20, -30, 20, -30, -20],
    ]);
    // Center pixel (lon=0, lat=0) -> x=90, y=45 should be land (1)
    expect(boxMask[45 * 180 + 90]).toBe(1);
    // Corner pixel (lon=-170, lat=80) should be ocean (0)
    expect(boxMask[5 * 180 + 5]).toBe(0);
  });

  it('creates tiered texture banks and disposes every texture cleanly', () => {
    const tiers: TextureQualityTier[] = ['low', 'medium', 'high'];
    for (const tier of tiers) {
      const bank = createProceduralTextureBank(tier);
      const expectedEarthW = tier === 'low' ? 512 : tier === 'medium' ? 1024 : 2048;
      expect(bank.earthSurface.image.width).toBe(expectedEarthW);

      const allTextures: Texture[] = [
        bank.earthSurface,
        bank.earthSpecular,
        bank.earthNightLights,
        bank.earthClouds,
        bank.sun,
        bank.moon,
        bank.moonBump,
        bank.saturnRing,
        bank.uranusRing,
        bank.asteroidRock,
        bank.supernovaRemnant,
        bank.nebulaCloud,
        bank.galaxySpiral,
        bank.starDiffraction,
        ...Object.values(bank.planets),
      ];

      expect(Object.keys(bank.planets)).toEqual([
        'Mercury',
        'Venus',
        'Mars',
        'Jupiter',
        'Saturn',
        'Uranus',
        'Neptune',
      ]);

      const spies = allTextures.map((t) => vi.spyOn(t, 'dispose'));
      disposeTextureBank(bank);
      for (const spy of spies) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
    }
  });
});

describe('tiered mesh & cockpit budgets + Uranus ring', () => {
  it('enforces low <= medium <= high segment budgets and valid Uranus ring UVs', () => {
    for (const [target, presets] of Object.entries(CELESTIAL_SEGMENT_BUDGET)) {
      expect(presets.low.widthSegments, `${target} low<=med W`).toBeLessThanOrEqual(
        presets.medium.widthSegments,
      );
      expect(presets.medium.widthSegments, `${target} med<=high W`).toBeLessThanOrEqual(
        presets.high.widthSegments,
      );
      expect(presets.low.heightSegments, `${target} low<=med H`).toBeLessThanOrEqual(
        presets.medium.heightSegments,
      );
      expect(presets.medium.heightSegments, `${target} med<=high H`).toBeLessThanOrEqual(
        presets.high.heightSegments,
      );
    }

    const uranusRing = createUranusRingGeometry(1.5, 2.2, 'medium');
    expect(countGeometryTriangles(uranusRing)).toBeGreaterThan(0);
    const uv = uranusRing.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
    }
    uranusRing.dispose();

    const lowCockpit = createNasaPunkCockpit({ detail: 'low' });
    const medCockpit = createNasaPunkCockpit({ detail: 'medium' });
    const highCockpit = createNasaPunkCockpit({ detail: 'high' });
    expect(lowCockpit.stats.triangleCount).toBeLessThanOrEqual(medCockpit.stats.triangleCount);
    expect(medCockpit.stats.triangleCount).toBeLessThanOrEqual(highCockpit.stats.triangleCount);
    lowCockpit.dispose();
    medCockpit.dispose();
    highCockpit.dispose();
  });
});

describe('spacecraftModels', () => {
  it('builds and idempotently disposes ISS, Probe, and Observatory models', () => {
    const models = [
      createProceduralIssModel('high'),
      createProceduralProbeModel('medium'),
      createProceduralObservatoryModel(),
    ];

    for (const model of models) {
      const meshes: Mesh[] = [];
      model.group.traverse((obj) => {
        if (obj instanceof Mesh) meshes.push(obj);
      });
      expect(meshes.length).toBeGreaterThanOrEqual(4);

      const geos = new Set(meshes.map((m) => m.geometry));
      const mats = new Set(
        meshes.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material])),
      );
      const geoSpies = Array.from(geos).map((g) => vi.spyOn(g, 'dispose'));
      const matSpies = Array.from(mats).map((m) => vi.spyOn(m, 'dispose'));

      model.dispose();
      model.dispose(); // idempotent

      for (const s of geoSpies) expect(s).toHaveBeenCalledTimes(1);
      for (const s of matSpies) expect(s).toHaveBeenCalledTimes(1);
    }
  });
});
