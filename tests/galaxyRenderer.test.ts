import {
  BoxGeometry,
  BufferGeometry,
  Group,
  LineSegments,
  Material,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Sprite,
  Texture,
  Vector3,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GalaxyLandmarkInput,
  GalaxyNebulaCloudInput,
  GalaxyStarBuffersInput,
  LivingGalaxyAssembly,
} from '../src/renderer/galaxyRenderer';
import {
  isSafePlanetTexturePath,
  parsePlanetTextureManifest,
  PLANET_TEXTURE_MANIFEST_URL,
  PLANET_TEXTURE_SLOTS,
  PlanetTextureLoader,
} from '../src/renderer/planetTextureLoader';
import { StarshipVisualRig } from '../src/renderer/starshipVisual';

function makeStarBuffers(count = 24): GalaxyStarBuffersInput {
  return {
    positions: new Float32Array(count * 3),
    colors: new Float32Array(count * 3).fill(0.8),
    sizes: new Float32Array(count).fill(1.6),
    omegas: new Float32Array(count).fill(0.05),
    phases: new Float32Array(count).fill(0.25),
    count,
  };
}

function makeNebulae(): GalaxyNebulaCloudInput[] {
  return [
    {
      position: { x: 20, y: 1, z: -15 },
      colorHex: '#ff6ba6',
      size: 18,
      alpha: 0.45,
      omega: 0.03,
      phase: 0.2,
      kind: 'emission',
    },
    {
      position: { x: -45, y: 0, z: 30 },
      colorHex: '#5ea8ff',
      size: 22,
      alpha: 0.35,
      omega: 0.02,
      phase: 0.7,
      kind: 'reflection',
    },
  ];
}

function makeLandmarks(): GalaxyLandmarkInput[] {
  return [
    {
      id: 'sgr-a',
      name: 'Sagittarius A*',
      category: 'Buraco Negro',
      region: 'Centro Galáctico',
      position: { x: 0, y: 0, z: 0 },
      distanceLy: 26670,
      description: 'Buraco negro supermassivo central.',
      colorHex: '#ffcc70',
      kind: 'core',
      radiusScene: 4.5,
    },
    {
      id: 'sol',
      name: 'Sistema Solar',
      category: 'Estrela',
      region: 'Braço de Órion',
      position: { x: -88, y: 2.2, z: 16 },
      distanceLy: 0,
      description: 'Nosso lar cósmico.',
      colorHex: '#5ef2ff',
      kind: 'system',
      diveMode: 'solar',
      radiusScene: 4.0,
    },
    {
      id: 'lmc',
      name: 'Grande Nuvem de Magalhães',
      category: 'Galáxia Satélite',
      region: 'Halo Austral',
      position: { x: -115, y: -62, z: 95 },
      distanceLy: 163000,
      description: 'Galáxia satélite da Via Láctea.',
      colorHex: '#8dc4ff',
      kind: 'satellite',
      radiusScene: 6.0,
    },
    {
      id: 'smc',
      name: 'Pequena Nuvem de Magalhães',
      category: 'Galáxia Satélite',
      region: 'Halo Austral',
      position: { x: -90, y: -74, z: 120 },
      distanceLy: 200000,
      description: 'Companheira anã irregular.',
      colorHex: '#a9d2ff',
      kind: 'satellite',
      radiusScene: 5.0,
    },
    {
      id: 'andromeda',
      name: 'Andrômeda (M31)',
      category: 'Galáxia',
      region: 'Grupo Local',
      position: { x: 180, y: 80, z: -150 },
      distanceLy: 2537000,
      description: 'Vizinha espiral gigante.',
      colorHex: '#dce8ff',
      kind: 'satellite',
      radiusScene: 9.0,
    },
  ];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PlanetTextureLoader security & offline resilience', () => {
  it('enforces strictly relative ./textures/planets/... paths', () => {
    expect(PLANET_TEXTURE_MANIFEST_URL).toBe('./textures/planets/manifest.json');
    expect(PLANET_TEXTURE_SLOTS).toHaveLength(16);

    expect(isSafePlanetTexturePath('./textures/planets/earth-day.jpg')).toBe(true);
    expect(isSafePlanetTexturePath('./textures/planets/earth-clouds.png')).toBe(true);
    expect(isSafePlanetTexturePath('./textures/planets/mars_2k.webp')).toBe(true);

    expect(isSafePlanetTexturePath('./textures/../secret.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('./textures/other/earth.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('/textures/planets/earth-day.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('https://evil.example/earth.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('http://localhost/earth.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('javascript:alert(1)')).toBe(false);
    expect(isSafePlanetTexturePath('data:image/png;base64,abc')).toBe(false);
    expect(isSafePlanetTexturePath('./textures/planets//earth.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('./textures/planets\\earth.jpg')).toBe(false);
    expect(isSafePlanetTexturePath(' ./textures/planets/earth-day.jpg')).toBe(false);
    expect(isSafePlanetTexturePath('./textures/planets/script.svg')).toBe(false);
  });

  it('sanitizes manifests against prototype pollution and invalid slots/URLs', () => {
    const poisoned = JSON.parse(`{
      "version": 2,
      "__proto__": { "polluted": true },
      "textures": {
        "__proto__": { "evil": true },
        "constructor": "./textures/planets/evil.jpg",
        "unknownSlot": "./textures/planets/earth-day.jpg",
        "earthDay": "./textures/planets/earth-day.jpg",
        "earthNormal": "https://cdn.evil/normal.jpg",
        "mars": "./textures/planets/../mars.jpg",
        "saturnRing": "./textures/planets/saturn-ring.png"
      }
    }`) as unknown;

    const clean = parsePlanetTextureManifest(poisoned);
    expect(clean.version).toBe(2);
    expect(clean.textures.earthDay).toBe('./textures/planets/earth-day.jpg');
    expect(clean.textures.saturnRing).toBe('./textures/planets/saturn-ring.png');
    expect(clean.textures.earthNormal).toBeUndefined();
    expect(clean.textures.mars).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
    expect(Object.keys(clean.textures)).toEqual(['earthDay', 'saturnRing']);
  });

  it('degrades cleanly to null in Node / offline / 404 and disposes idempotently', async () => {
    const loader = new PlanetTextureLoader({ anisotropy: 8 });
    expect(await loader.loadTexture('earthDay')).toBeNull();
    expect(await loader.loadAll()).toEqual({});
    expect(loader.getLoaded('earthDay')).toBeNull();
    loader.setAnisotropy(4);
    loader.dispose();
    loader.dispose();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({}),
    } as Response);
    const offlineLoader = new PlanetTextureLoader();
    expect(await offlineLoader.getManifest()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    offlineLoader.dispose();
  });
});

describe('LivingGalaxyAssembly', () => {
  it('builds stars, nebulae, Sgr A*, satellites, grid, and Sol dual-ring beacon, and disposes cleanly without disposing borrowed textures', () => {
    const glowTex = new Texture();
    const spiralTex = new Texture();
    const glowDisposeSpy = vi.spyOn(glowTex, 'dispose');
    const spiralDisposeSpy = vi.spyOn(spiralTex, 'dispose');

    const assembly = new LivingGalaxyAssembly({
      diskRadius: 180,
      starBuffers: makeStarBuffers(32),
      nebulae: makeNebulae(),
      landmarks: makeLandmarks(),
      glowTexture: glowTex,
      galaxySpiralTex: spiralTex,
      showGrid: true,
      pixelRatio: 1.5,
    });

    const grid = assembly.group.getObjectByName('galaxy:grid');
    expect(grid?.visible).toBe(true);
    assembly.setGridVisible(false);
    expect(grid?.visible).toBe(false);
    assembly.update(2.4, true, true);
    expect(grid?.visible).toBe(true);

    assembly.setPixelRatio(2.0);
    const solPos = assembly.getLandmarkWorldPosition('sol');
    expect(solPos).not.toBeNull();
    expect(solPos!.x).toBeCloseTo(-88, 5);
    expect(solPos!.y).toBeCloseTo(2.2, 5);
    expect(solPos!.z).toBeCloseTo(16, 5);
    expect(assembly.getLandmarkWorldPosition('missing')).toBeNull();

    const solBeacon = assembly.group.getObjectByName('galaxy:beacon-sol');
    // 1 coreSprite + 2 rings (cyan + gold)
    expect(solBeacon?.children.length).toBe(3);

    const m31 = assembly.group.getObjectByName('galaxy:m31');
    expect(m31).toBeDefined();

    const camera = new PerspectiveCamera(55, 16 / 9, 1, 2000);
    camera.position.set(-140, 120, 220);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const projected = assembly.collectProjectedLandmarks(camera, 1280, 720);
    expect(projected).toHaveLength(5);
    const sgrProj = projected.find((p) => p.landmark.id === 'sgr-a');
    expect(sgrProj?.visible).toBe(true);
    expect(sgrProj!.x).toBeGreaterThan(0);
    expect(sgrProj!.x).toBeLessThan(1280);

    const geos = new Set<BufferGeometry>();
    const mats = new Set<Material>();
    assembly.group.traverse((obj) => {
      const m = obj as Mesh;
      // Three.js Sprite instances share a global internal quad geometry that callers must not dispose
      if (m.geometry && !(obj instanceof Sprite)) geos.add(m.geometry);
      if (m.material) {
        for (const item of Array.isArray(m.material) ? m.material : [m.material]) {
          mats.add(item);
        }
      }
    });
    const geoSpies = Array.from(geos).map((g) => vi.spyOn(g, 'dispose'));
    const matSpies = Array.from(mats).map((m) => vi.spyOn(m, 'dispose'));

    assembly.dispose();
    assembly.dispose(); // idempotent

    for (const s of geoSpies) expect(s).toHaveBeenCalledTimes(1);
    for (const s of matSpies) expect(s).toHaveBeenCalledTimes(1);
    // Borrowed textures must NOT be disposed by the assembly
    expect(glowDisposeSpy).not.toHaveBeenCalled();
    expect(spiralDisposeSpy).not.toHaveBeenCalled();

    glowTex.dispose();
    spiralTex.dispose();
  });
});

describe('StarshipVisualRig', () => {
  it('aligns nose along flightMath forward basis, hot-swaps models, toggles warp streaks, and disposes cleanly', () => {
    const firstModel = new Group();
    const firstGeo = new BoxGeometry(2, 1, 4);
    const firstMat = new MeshStandardMaterial({ roughness: 0.4, metalness: 0.7 });
    const firstMesh = new Mesh(firstGeo, firstMat);
    firstModel.add(firstMesh);

    const firstGeoSpy = vi.spyOn(firstGeo, 'dispose');
    const firstMatSpy = vi.spyOn(firstMat, 'dispose');

    const rig = new StarshipVisualRig({ model: firstModel, targetLength: 2.6, ownedModel: true });

    // Forward nose (-Z in local space) with yaw=0, pitch=0 should point along +X (matching flightMath!)
    rig.syncPose(
      {
        pos: { x: 10, y: 5, z: -4 },
        yawRad: 0,
        pitchRad: 0,
        rollRad: 0.25,
        thrustLevel: 0.3,
        boostActive: false,
        speed: 3,
        visible: true,
      },
      1.2,
      true,
      false,
    );

    const worldForward = new Vector3(0, 0, -1).applyQuaternion(rig.group.quaternion);
    expect(worldForward.x).toBeCloseTo(1, 5);
    expect(worldForward.y).toBeCloseTo(0, 5);
    expect(worldForward.z).toBeCloseTo(0, 5);

    const streaks = rig.group.getObjectByName('starship-rig:warp-streaks') as LineSegments;
    expect(streaks.visible).toBe(false);

    // Trigger boost -> warp streaks become visible and papercraft forces matte roughness
    rig.syncPose(
      {
        pos: { x: 12, y: 5, z: -4 },
        yawRad: Math.PI * 0.5,
        pitchRad: 0.2,
        rollRad: 0,
        thrustLevel: 1.5,
        boostActive: true,
        speed: 30,
        visible: true,
      },
      2.5,
      true,
      true,
    );
    expect(streaks.visible).toBe(true);
    expect(firstMat.roughness).toBeCloseTo(0.96, 5);
    expect(firstMat.metalness).toBe(0);

    // Hot-swap disposes replaced owned model
    const secondModel = new Group();
    const secondGeo = new BoxGeometry(1, 1, 2);
    const secondMat = new MeshStandardMaterial();
    secondModel.add(new Mesh(secondGeo, secondMat));
    const secondGeoSpy = vi.spyOn(secondGeo, 'dispose');
    const secondMatSpy = vi.spyOn(secondMat, 'dispose');

    rig.setModel(secondModel, 3.0, true);
    expect(firstGeoSpy).toHaveBeenCalledTimes(1);
    expect(firstMatSpy).toHaveBeenCalledTimes(1);

    // Disabling warp streaks hides them even during boost
    rig.syncPose(
      {
        pos: { x: 0, y: 0, z: 0 },
        yawRad: 0,
        pitchRad: 0,
        boostActive: true,
        speed: 40,
      },
      3.0,
      false,
      false,
    );
    expect(streaks.visible).toBe(false);

    rig.dispose();
    rig.dispose(); // idempotent
    expect(secondGeoSpy).toHaveBeenCalledTimes(1);
    expect(secondMatSpy).toHaveBeenCalledTimes(1);
  });
});
