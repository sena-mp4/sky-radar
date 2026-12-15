import { describe, expect, it, vi } from 'vitest';
import { BufferGeometry, IcosahedronGeometry, Texture } from 'three';
import {
  AsteroidMineralClass,
  CELESTIAL_SEGMENT_BUDGET,
  CelestialBodyMeshId,
  countGeometryTriangles,
  createAsteroidVariantBank,
  createCelestialMeshCatalog,
  createOrganicAsteroidGeometry,
  createPlanetaryRingGeometry,
  createPlanetSphereGeometry,
} from '../src/renderer/celestialMeshes';
import { PbrTextureSet } from '../src/renderer/texturePack';

function assertFiniteAttribute(geo: BufferGeometry, attrName: string): void {
  const attr = geo.getAttribute(attrName);
  expect(attr).toBeDefined();
  expect(attr.count).toBeGreaterThan(0);
  for (let i = 0; i < attr.array.length; i++) {
    expect(Number.isFinite(attr.array[i])).toBe(true);
  }
}

function makeMockTextureSet(
  slot: 'asteroidSilicate' | 'asteroidMetallic' | 'asteroidCarbon',
): PbrTextureSet {
  return {
    slot,
    map: new Texture(),
    normalMap: new Texture(),
    roughnessMap: new Texture(),
  };
}

describe('Organic Polygonal Asteroids', () => {
  it('produces finite positions and normals with smooth shading', () => {
    const geo = createOrganicAsteroidGeometry({ radius: 2.5, seed: 42, preset: 'balanced' });
    assertFiniteAttribute(geo, 'position');
    assertFiniteAttribute(geo, 'normal');
    expect(geo.boundingSphere).not.toBeNull();
    expect(Number.isFinite(geo.boundingSphere!.radius)).toBe(true);
    geo.dispose();
  });

  it('is deterministic for the same seed and differs across seeds', () => {
    const a1 = createOrganicAsteroidGeometry({ seed: 1337, preset: 'balanced' });
    const a2 = createOrganicAsteroidGeometry({ seed: 1337, preset: 'balanced' });
    const b = createOrganicAsteroidGeometry({ seed: 7331, preset: 'balanced' });

    const posA1 = a1.getAttribute('position').array;
    const posA2 = a2.getAttribute('position').array;
    const posB = b.getAttribute('position').array;

    expect(posA1.length).toBe(posA2.length);
    for (let i = 0; i < posA1.length; i++) {
      expect(posA1[i]).toBe(posA2[i]);
    }

    let diffCount = 0;
    for (let i = 0; i < posA1.length; i++) {
      if (Math.abs(posA1[i] - posB[i]) > 1e-4) {
        diffCount++;
      }
    }
    expect(diffCount).toBeGreaterThan(10);

    a1.dispose();
    a2.dispose();
    b.dispose();
  });

  it('stays watertight: coincident initial vertices receive identical displacement', () => {
    const base = new IcosahedronGeometry(1, 2);
    const deformed = createOrganicAsteroidGeometry({ radius: 1, detail: 2, seed: 99 });

    const basePos = base.getAttribute('position');
    const defPos = deformed.getAttribute('position');
    expect(basePos.count).toBe(defPos.count);

    const seen = new Map<string, [number, number, number]>();
    for (let i = 0; i < basePos.count; i++) {
      const key = `${basePos.getX(i).toFixed(5)},${basePos.getY(i).toFixed(5)},${basePos.getZ(i).toFixed(5)}`;
      const xyz: [number, number, number] = [defPos.getX(i), defPos.getY(i), defPos.getZ(i)];
      const prev = seen.get(key);
      if (prev) {
        expect(xyz[0]).toBeCloseTo(prev[0], 6);
        expect(xyz[1]).toBeCloseTo(prev[1], 6);
        expect(xyz[2]).toBeCloseTo(prev[2], 6);
      } else {
        seen.set(key, xyz);
      }
    }
    expect(seen.size).toBeGreaterThan(20);

    base.dispose();
    deformed.dispose();
  });

  it('respects vertex/triangle budgets for low and balanced presets and clamps detail', () => {
    const lowGeo = createOrganicAsteroidGeometry({ preset: 'low' });
    const balGeo = createOrganicAsteroidGeometry({ preset: 'balanced' });
    const clampedHigh = createOrganicAsteroidGeometry({ detail: 99 });
    const clampedLow = createOrganicAsteroidGeometry({ detail: -5 });

    // Three.js IcosahedronGeometry(r, detail) produces 20 * (detail + 1)^2 triangles:
    // detail=1 -> 80, detail=2 -> 180, detail=3 -> 320
    expect(countGeometryTriangles(lowGeo)).toBe(80);
    expect(countGeometryTriangles(balGeo)).toBe(180);
    expect(countGeometryTriangles(clampedHigh)).toBe(320);
    expect(countGeometryTriangles(clampedLow)).toBe(80);

    lowGeo.dispose();
    balGeo.dispose();
    clampedHigh.dispose();
    clampedLow.dispose();
  });
});

describe('Planet & Ring Meshes', () => {
  it('enforces low <= balanced segment budgets for all celestial targets', () => {
    for (const [target, presets] of Object.entries(CELESTIAL_SEGMENT_BUDGET)) {
      expect(presets.low.widthSegments, `${target} widthSegments`).toBeLessThanOrEqual(
        presets.balanced.widthSegments,
      );
      expect(presets.low.heightSegments, `${target} heightSegments`).toBeLessThanOrEqual(
        presets.balanced.heightSegments,
      );
      expect(presets.low.widthSegments).toBeGreaterThanOrEqual(1);
      expect(presets.low.heightSegments).toBeGreaterThanOrEqual(1);
    }
  });

  it('creates balanced sphere geometries with finite normals and low <= balanced triangles', () => {
    const bodies: CelestialBodyMeshId[] = [
      'Earth',
      'Sun',
      'Moon',
      'Mercury',
      'Venus',
      'Mars',
      'Jupiter',
      'Saturn',
      'Uranus',
      'Neptune',
    ];

    for (const body of bodies) {
      const low = createPlanetSphereGeometry(body, 2, 'low');
      const bal = createPlanetSphereGeometry(body, 2, 'balanced');

      assertFiniteAttribute(low, 'position');
      assertFiniteAttribute(low, 'normal');
      assertFiniteAttribute(bal, 'position');
      assertFiniteAttribute(bal, 'normal');

      expect(countGeometryTriangles(low)).toBeLessThanOrEqual(countGeometryTriangles(bal));

      low.dispose();
      bal.dispose();
    }
  });

  it('creates planetary ring geometry with valid radial UVs in [0, 1] and finite normals', () => {
    const inner = 1.4;
    const outer = 2.6;
    const ring = createPlanetaryRingGeometry(inner, outer, 'balanced');

    assertFiniteAttribute(ring, 'position');
    assertFiniteAttribute(ring, 'normal');
    assertFiniteAttribute(ring, 'uv');

    const pos = ring.getAttribute('position');
    const uv = ring.getAttribute('uv');

    let minU = Infinity;
    let maxU = -Infinity;

    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);

      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const expectedU = (r - inner) / (outer - inner);
      expect(u).toBeCloseTo(expectedU, 5);

      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }

    expect(minU).toBeCloseTo(0, 5);
    expect(maxU).toBeCloseTo(1, 5);

    const lowRing = createPlanetaryRingGeometry(inner, outer, 'low');
    expect(countGeometryTriangles(lowRing)).toBeLessThanOrEqual(countGeometryTriangles(ring));

    lowRing.dispose();
    ring.dispose();
  });
});

describe('AsteroidVariantBank & CelestialMeshCatalog Lifecycle', () => {
  it('binds optional PbrTextureSets cleanly, uses flatShading: false, and disposes without disposing external textures', () => {
    const silicateTex = makeMockTextureSet('asteroidSilicate');
    const metallicTex = makeMockTextureSet('asteroidMetallic');
    const carbonTex = makeMockTextureSet('asteroidCarbon');

    const texDisposeSpy = vi.spyOn(silicateTex.map, 'dispose');
    const normalDisposeSpy = vi.spyOn(silicateTex.normalMap, 'dispose');
    const roughDisposeSpy = vi.spyOn(silicateTex.roughnessMap, 'dispose');

    const bank = createAsteroidVariantBank({
      variantCount: 4,
      preset: 'balanced',
      textures: {
        silicate: silicateTex,
        metallic: metallicTex,
        carbon: carbonTex,
      },
    });

    expect(bank.stats.variantCount).toBe(4);
    expect(bank.stats.materialCount).toBe(6);

    const g1 = bank.pickGeometry('2026-AB1');
    const g2 = bank.pickGeometry('2026-AB1');
    expect(g1).toBe(g2);
    expect(bank.pickGeometry(-1)).toBe(bank.pickGeometry(3));

    const geoSpy = vi.spyOn(g1, 'dispose');

    const minerals: AsteroidMineralClass[] = ['silicate', 'metallic', 'carbon'];
    const matSpies: ReturnType<typeof vi.spyOn>[] = [];
    for (const mineral of minerals) {
      const stdMat = bank.getMaterial(mineral, false);
      const hazMat = bank.getMaterial(mineral, true);
      expect(stdMat.flatShading).toBe(false);
      expect(hazMat.flatShading).toBe(false);
      expect(stdMat.map).toBeDefined();
      expect(stdMat.normalMap).toBeDefined();
      expect(stdMat.roughnessMap).toBeDefined();
      expect(hazMat.emissiveIntensity).toBeGreaterThan(0);
      matSpies.push(vi.spyOn(stdMat, 'dispose'), vi.spyOn(hazMat, 'dispose'));
    }

    bank.dispose();
    // Idempotent second call
    bank.dispose();

    expect(geoSpy).toHaveBeenCalledTimes(1);
    for (const spy of matSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    expect(texDisposeSpy).not.toHaveBeenCalled();
    expect(normalDisposeSpy).not.toHaveBeenCalled();
    expect(roughDisposeSpy).not.toHaveBeenCalled();

    silicateTex.map.dispose();
    silicateTex.normalMap.dispose();
    silicateTex.roughnessMap.dispose();
    metallicTex.map.dispose();
    metallicTex.normalMap.dispose();
    metallicTex.roughnessMap.dispose();
    carbonTex.map.dispose();
    carbonTex.normalMap.dispose();
    carbonTex.roughnessMap.dispose();
  });

  it('creates and disposes CelestialMeshCatalog cleanly', () => {
    const catalog = createCelestialMeshCatalog({ preset: 'balanced' });
    expect(catalog.stats.geometryCount).toBe(12);
    expect(catalog.stats.totalTriangles).toBeGreaterThan(0);

    const earthGeo = catalog.getBodyGeometry('Earth');
    const ringGeo = catalog.getSaturnRingGeometry();
    const skyGeo = catalog.getSkyDomeGeometry();

    const earthSpy = vi.spyOn(earthGeo, 'dispose');
    const ringSpy = vi.spyOn(ringGeo, 'dispose');
    const skySpy = vi.spyOn(skyGeo, 'dispose');

    catalog.dispose();
    catalog.dispose();

    expect(earthSpy).toHaveBeenCalledTimes(1);
    expect(ringSpy).toHaveBeenCalledTimes(1);
    expect(skySpy).toHaveBeenCalledTimes(1);
  });
});
