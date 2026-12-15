import fs from 'node:fs';
import path from 'node:path';
import {
  ExtrudeGeometry,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Texture,
  TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { describe, expect, it, vi } from 'vitest';
import {
  createBeveledCanopyArchGeometry,
  createLatheInstrumentCowlGeometry,
  createNasaPunkCockpit,
  createRoundedConsolePodGeometry,
  createViewportRingGeometry,
} from '../src/renderer/cockpitGeometry';
import type { PbrTextureSet } from '../src/renderer/texturePack';

function collectCockpitMeshes(cockpit: ReturnType<typeof createNasaPunkCockpit>): Mesh[] {
  const meshes: Mesh[] = [];
  cockpit.group.traverse((obj) => {
    if (obj instanceof Mesh) {
      meshes.push(obj);
    }
  });
  return meshes;
}

describe('cockpitGeometry', () => {
  it('uses all 4 curved/beveled geometry primitives and zero plain BoxGeometry', () => {
    const source = fs.readFileSync(
      path.resolve('src/renderer/cockpitGeometry.ts'),
      'utf8',
    );

    expect(source).toContain('RoundedBoxGeometry');
    expect(source).toContain('ExtrudeGeometry');
    expect(source).toContain('LatheGeometry');
    expect(source).toContain('TorusGeometry');
    expect(source).toMatch(/bevelEnabled:\s*true/);
    expect(source).not.toMatch(/(?<![A-Za-z0-9_])BoxGeometry(?![A-Za-z0-9_])/);

    expect(createRoundedConsolePodGeometry()).toBeInstanceOf(RoundedBoxGeometry);
    expect(createBeveledCanopyArchGeometry()).toBeInstanceOf(ExtrudeGeometry);
    expect(createLatheInstrumentCowlGeometry()).toBeInstanceOf(LatheGeometry);
    expect(createViewportRingGeometry()).toBeInstanceOf(TorusGeometry);

    const cockpit = createNasaPunkCockpit({ detail: 'balanced' });
    const meshes = collectCockpitMeshes(cockpit);
    const hasRoundedBox = meshes.some((m) => m.geometry instanceof RoundedBoxGeometry);
    const hasExtrude = meshes.some((m) => m.geometry instanceof ExtrudeGeometry);
    const hasLathe = meshes.some((m) => m.geometry instanceof LatheGeometry);
    const hasTorus = meshes.some((m) => m.geometry instanceof TorusGeometry);

    expect(hasRoundedBox).toBe(true);
    expect(hasExtrude).toBe(true);
    expect(hasLathe).toBe(true);
    expect(hasTorus).toBe(true);
    cockpit.dispose();
  });

  it('uses smooth shading (flatShading: false) and finite position/normal attributes on all meshes', () => {
    const cockpit = createNasaPunkCockpit({ detail: 'balanced' });
    const meshes = collectCockpitMeshes(cockpit);
    expect(meshes.length).toBeGreaterThan(0);

    for (const mesh of meshes) {
      const material = mesh.material;
      expect(material).toBeInstanceOf(MeshStandardMaterial);
      if (material instanceof MeshStandardMaterial) {
        expect(material.flatShading).toBe(false);
      }

      const pos = mesh.geometry.getAttribute('position');
      const norm = mesh.geometry.getAttribute('normal');
      expect(pos).toBeDefined();
      expect(norm).toBeDefined();
      expect(pos.count).toBeGreaterThan(0);
      expect(norm.count).toBe(pos.count);

      for (let i = 0; i < pos.array.length; i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
      }
      for (let i = 0; i < norm.array.length; i++) {
        expect(Number.isFinite(norm.array[i])).toBe(true);
      }
    }

    cockpit.dispose();
  });

  it('stays within polygon budget and respects low vs balanced detail presets', () => {
    const low = createNasaPunkCockpit({ detail: 'low' });
    const balanced = createNasaPunkCockpit({ detail: 'balanced' });

    expect(low.stats.detail).toBe('low');
    expect(balanced.stats.detail).toBe('balanced');
    expect(low.stats.triangleCount).toBeGreaterThan(0);
    expect(balanced.stats.triangleCount).toBeGreaterThan(0);
    expect(balanced.stats.triangleCount).toBeLessThan(12_000);
    expect(low.stats.triangleCount).toBeLessThanOrEqual(balanced.stats.triangleCount);

    expect(balanced.parts.canopyFrame.children.length).toBeGreaterThan(0);
    expect(balanced.parts.dashboard.children.length).toBeGreaterThan(0);
    expect(balanced.parts.overheadRail.children.length).toBeGreaterThan(0);
    expect(balanced.parts.viewportRings.children.length).toBeGreaterThan(0);
    expect(balanced.parts.instrumentBezels.children.length).toBeGreaterThan(0);

    low.dispose();
    balanced.dispose();
  });

  it('supports setVisible, setAccentIntensity, optional PBR textures, and clean disposal', () => {
    const hullMap = new Texture();
    const hullNormal = new Texture();
    const hullRoughness = new Texture();
    const ceramicMap = new Texture();
    const ceramicNormal = new Texture();
    const ceramicRoughness = new Texture();

    const externalTextures = [
      hullMap,
      hullNormal,
      hullRoughness,
      ceramicMap,
      ceramicNormal,
      ceramicRoughness,
    ];
    const externalDisposeSpies = externalTextures.map((t) => vi.spyOn(t, 'dispose'));

    const cockpitHullTextures: PbrTextureSet = {
      slot: 'cockpitHull',
      map: hullMap,
      normalMap: hullNormal,
      roughnessMap: hullRoughness,
    };
    const ceramicPanelTextures: PbrTextureSet = {
      slot: 'ceramicPanel',
      map: ceramicMap,
      normalMap: ceramicNormal,
      roughnessMap: ceramicRoughness,
    };

    const cockpit = createNasaPunkCockpit({
      detail: 'balanced',
      accentIntensity: 0.6,
      cockpitHullTextures,
      ceramicPanelTextures,
      normalScale: 0.75,
    });

    cockpit.setVisible(false);
    expect(cockpit.group.visible).toBe(false);
    cockpit.setVisible(true);
    expect(cockpit.group.visible).toBe(true);

    cockpit.setAccentIntensity(1.25);
    const meshes = collectCockpitMeshes(cockpit);
    const cyanMesh = meshes.find((m) => m.name === 'DashboardCyanTrim');
    expect(cyanMesh).toBeDefined();
    expect((cyanMesh!.material as MeshStandardMaterial).emissiveIntensity).toBe(1.25);

    const hullMesh = meshes.find((m) => m.name === 'CanopyMainArch');
    const ceramicMesh = meshes.find((m) => m.name === 'DashboardCeramicDeck');
    expect((hullMesh!.material as MeshStandardMaterial).map).toBe(hullMap);
    expect((hullMesh!.material as MeshStandardMaterial).normalMap).toBe(hullNormal);
    expect((hullMesh!.material as MeshStandardMaterial).roughnessMap).toBe(hullRoughness);
    expect((ceramicMesh!.material as MeshStandardMaterial).map).toBe(ceramicMap);

    const uniqueGeometries = new Set(meshes.map((m) => m.geometry));
    const uniqueMaterials = new Set(
      meshes.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material])),
    );
    const geomSpies = Array.from(uniqueGeometries).map((g) => vi.spyOn(g, 'dispose'));
    const matSpies = Array.from(uniqueMaterials).map((m) => vi.spyOn(m, 'dispose'));

    cockpit.dispose();

    for (const spy of geomSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of matSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    for (const spy of externalDisposeSpies) {
      expect(spy).not.toHaveBeenCalled();
    }

    for (const tex of externalTextures) {
      tex.dispose();
    }
  });
});
