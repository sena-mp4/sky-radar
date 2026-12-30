import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import {
  applyPbrTextureSetToMaterial,
  configureLinearMipmapTexture,
  createOrganicFallbackCanvasTexture,
  DEFAULT_TEXTURE_MANIFEST,
  isSafeRelativeTexturePath,
  parseTextureManifest,
  PbrTextureSlot,
  TEXTURE_MANIFEST_URL,
  TexturePackManager,
  TexturePackManifest,
} from '../src/renderer/texturePack';

const ALL_SLOTS: readonly PbrTextureSlot[] = [
  'asteroidSilicate',
  'asteroidMetallic',
  'asteroidCarbon',
  'cockpitHull',
  'ceramicPanel',
];

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function collectDeclaredTexturePaths(manifest: TexturePackManifest): string[] {
  const paths: string[] = [];
  for (const slot of ALL_SLOTS) {
    const entry = manifest.textures[slot];
    paths.push(entry.map, entry.normalMap, entry.roughnessMap);
  }
  paths.push(manifest.overlays.nebulaVeil);
  return paths;
}

describe('Texture Pack Manifest & On-Disk 512x512 PNG Assets', () => {
  it('parses public/textures/manifest.json with size 512, linear-mipmap filter, and relative paths', () => {
    const manifestPath = path.resolve('public/textures/manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as TexturePackManifest;
    expect(parsed.version).toBeGreaterThanOrEqual(1);
    expect(parsed.size).toBe(512);
    expect(parsed.filter).toBe('linear-mipmap');
    expect(parsed.overlays).toBeDefined();
    expect(parsed.overlays.nebulaVeil).toMatch(/^\.\/textures\/.+\.png$/);

    for (const slot of ALL_SLOTS) {
      const entry = parsed.textures[slot];
      expect(entry).toBeDefined();
      expect(entry.map).toMatch(/^\.\/textures\/.+\.png$/);
      expect(entry.normalMap).toMatch(/^\.\/textures\/.+\.png$/);
      expect(entry.roughnessMap).toMatch(/^\.\/textures\/.+\.png$/);
    }
  });

  it('verifies every PNG in public/textures/manifest.json exists, has valid PNG magic, and is 512x512', () => {
    const manifestPath = path.resolve('public/textures/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as TexturePackManifest;
    const texturesRoot = path.resolve('public/textures');

    const paths = collectDeclaredTexturePaths(manifest);
    expect(paths).toHaveLength(16);

    for (const relPath of paths) {
      expect(relPath.startsWith('./textures/')).toBe(true);
      const diskPath = path.resolve('public', relPath);
      expect(diskPath.startsWith(texturesRoot + path.sep)).toBe(true);
      expect(fs.existsSync(diskPath)).toBe(true);

      const buf = fs.readFileSync(diskPath);
      expect(buf.length).toBeGreaterThan(24);
      expect(buf.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
      expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');

      // IHDR width and height sit in bytes 16..24 as big-endian uint32 values
      const ihdrDimensions = buf.subarray(16, 24);
      const width = ihdrDimensions.readUInt32BE(0);
      const height = ihdrDimensions.readUInt32BE(4);
      expect(width).toBe(512);
      expect(height).toBe(512);
    }
  });

  it('verifies public/models/manifest.json registers valid relative glTF 2.0 .glb assets', () => {
    const modelsManifestPath = path.resolve('public/models/manifest.json');
    expect(fs.existsSync(modelsManifestPath)).toBe(true);

    const parsed = JSON.parse(fs.readFileSync(modelsManifestPath, 'utf8')) as {
      version: number;
      models: Record<string, { url: string; label?: string; material?: string; scale?: number }>;
    };
    expect(parsed.version).toBe(1);

    const expectedEntries: Record<string, string> = {
      issStation: './models/iss-station.glb',
      deepSpaceProbe: './models/deep-space-probe.glb',
      observatoryDome: './models/observatory-dome.glb',
      explorerStarship: './models/explorer-starship.glb',
    };
    expect(Object.keys(parsed.models).sort()).toEqual(Object.keys(expectedEntries).sort());

    const modelsRoot = path.resolve('public/models');
    for (const [key, expectedUrl] of Object.entries(expectedEntries)) {
      const entry = parsed.models[key];
      expect(entry).toBeDefined();
      expect(entry.url).toBe(expectedUrl);
      expect(entry.url).toMatch(/^\.\/models\/[a-z0-9-]+\.glb$/);

      const diskPath = path.resolve('public', entry.url);
      expect(diskPath.startsWith(modelsRoot + path.sep)).toBe(true);
      expect(fs.existsSync(diskPath)).toBe(true);

      const buf = fs.readFileSync(diskPath);
      expect(buf.length).toBeGreaterThan(20);
      expect(buf.length).toBeLessThan(500 * 1024);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
    }
  });

  it('verifies public/sw.js bumps cache version and tracks texture/model manifests', () => {
    const swContent = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
    expect(swContent).toContain("CACHE_NAME = 'sky-radar-v5'");
    expect(swContent).toContain("'./textures/planets/manifest.json'");
    expect(swContent).toContain('./textures/manifest.json');
    expect(swContent).toContain('./models/manifest.json');
  });
});

describe('Three.js Texture Pack Module & Security Compliance', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps DEFAULT_TEXTURE_MANIFEST strictly relative and passes static security/performance rules', () => {
    expect(TEXTURE_MANIFEST_URL).toBe('./textures/manifest.json');
    expect(DEFAULT_TEXTURE_MANIFEST.size).toBe(512);
    expect(DEFAULT_TEXTURE_MANIFEST.filter).toBe('linear-mipmap');

    for (const relPath of collectDeclaredTexturePaths(DEFAULT_TEXTURE_MANIFEST)) {
      expect(relPath.startsWith('./textures/')).toBe(true);
      expect(isSafeRelativeTexturePath(relPath)).toBe(true);
    }

    const source = fs.readFileSync(path.resolve('src/renderer/texturePack.ts'), 'utf8');
    const forbiddenShadowPattern = new RegExp('\\.' + 'shadow' + 'Blur\\b');
    const forbiddenRootTexturePattern = new RegExp('[\'"`]/' + 'textures/');

    expect(source).not.toMatch(forbiddenShadowPattern);
    expect(source).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    expect(source).not.toMatch(/backdrop-filter|\bblur\s*\(/);
    expect(source).not.toMatch(/NASA_API_KEY|VITE_NASA/i);
    expect(source).not.toMatch(/\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/);
    expect(source).not.toMatch(forbiddenRootTexturePattern);
    expect(source).not.toMatch(/globeRenderer|\.\.\/astronomy/);
  });

  it('configures linear mipmapping, colorSpace, wrapping, repeat, and clamped anisotropy on Three.js Texture', () => {
    const albedoTex = new Texture();
    configureLinearMipmapTexture(albedoTex, {
      isDataMap: false,
      repeatX: 2,
      repeatY: 3,
      clampEdges: false,
      anisotropy: 16,
    });

    expect(albedoTex.colorSpace).toBe(SRGBColorSpace);
    expect(albedoTex.generateMipmaps).toBe(true);
    expect(albedoTex.minFilter).toBe(LinearMipmapLinearFilter);
    expect(albedoTex.magFilter).toBe(LinearFilter);
    expect(albedoTex.wrapS).toBe(RepeatWrapping);
    expect(albedoTex.wrapT).toBe(RepeatWrapping);
    expect(albedoTex.repeat.x).toBe(2);
    expect(albedoTex.repeat.y).toBe(3);
    expect(albedoTex.anisotropy).toBe(4);

    const dataTex = new Texture();
    configureLinearMipmapTexture(dataTex, {
      isDataMap: true,
      clampEdges: true,
      anisotropy: 0,
    });

    expect(dataTex.colorSpace).toBe(NoColorSpace);
    expect(dataTex.generateMipmaps).toBe(true);
    expect(dataTex.minFilter).toBe(LinearMipmapLinearFilter);
    expect(dataTex.magFilter).toBe(LinearFilter);
    expect(dataTex.wrapS).toBe(ClampToEdgeWrapping);
    expect(dataTex.wrapT).toBe(ClampToEdgeWrapping);
    expect(dataTex.anisotropy).toBe(1);

    albedoTex.dispose();
    dataTex.dispose();
  });

  it('creates organic CanvasTexture fallbacks safely both without DOM and with a mocked 2D Canvas', () => {
    // Node environment (no document)
    const noDomMap = createOrganicFallbackCanvasTexture('asteroidSilicate', 'map', 512);
    expect(noDomMap.colorSpace).toBe(SRGBColorSpace);
    expect(noDomMap.minFilter).toBe(LinearMipmapLinearFilter);
    expect(noDomMap.magFilter).toBe(LinearFilter);
    expect(noDomMap.generateMipmaps).toBe(true);

    const noDomNormal = createOrganicFallbackCanvasTexture('cockpitHull', 'normalMap', 512);
    expect(noDomNormal.colorSpace).toBe(NoColorSpace);
    expect(noDomNormal.wrapS).toBe(RepeatWrapping);

    const noDomVeil = createOrganicFallbackCanvasTexture('nebulaVeil', 'map', 512);
    expect(noDomVeil.wrapS).toBe(ClampToEdgeWrapping);
    expect(noDomVeil.wrapT).toBe(ClampToEdgeWrapping);

    noDomMap.dispose();
    noDomNormal.dispose();
    noDomVeil.dispose();

    // Mocked Canvas 2D context verifying organic gradients & no shadowBlur usage
    const gradientMock = { addColorStop: vi.fn() };
    const ctxMock = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      fillRect: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createRadialGradient: vi.fn(() => gradientMock),
    };
    const canvasMock = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctxMock),
    };
    vi.stubGlobal('document', {
      createElement: vi.fn(() => canvasMock),
    });

    const panelTex = createOrganicFallbackCanvasTexture('ceramicPanel', 'map', 512);
    expect(canvasMock.width).toBe(512);
    expect(canvasMock.height).toBe(512);
    expect(ctxMock.createRadialGradient).toHaveBeenCalled();
    expect(ctxMock.quadraticCurveTo).toHaveBeenCalled();
    expect((ctxMock as Record<string, unknown>)['shadow' + 'Blur']).toBeUndefined();
    expect(panelTex.colorSpace).toBe(SRGBColorSpace);
    expect(panelTex.minFilter).toBe(LinearMipmapLinearFilter);
    panelTex.dispose();
  });

  it('rejects unsafe non-relative URLs, caches textures, applies PBR sets, and disposes cleanly', async () => {
    const manager = new TexturePackManager({ anisotropy: 3 });

    const unsafeUrls = [
      'http://evil.example.com/tex.png',
      'https://evil.example.com/tex.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAA',
      '/textures/asteroid-silicate.png',
      '../textures/asteroid-silicate.png',
      './textures/../secret.png',
      'textures/asteroid-silicate.png',
      '',
    ];
    for (const badUrl of unsafeUrls) {
      expect(() => manager.loadTexture(badUrl)).toThrow();
    }

    const t1 = manager.loadTexture('./textures/asteroid-silicate.png');
    const t2 = manager.loadTexture('./textures/asteroid-silicate.png');
    expect(t1).toBe(t2);
    expect(t1.colorSpace).toBe(SRGBColorSpace);
    expect(t1.anisotropy).toBe(3);

    for (const slot of ALL_SLOTS) {
      const set = manager.loadPbrSet(slot);
      expect(set.slot).toBe(slot);
      expect(set.map.colorSpace).toBe(SRGBColorSpace);
      expect(set.normalMap.colorSpace).toBe(NoColorSpace);
      expect(set.roughnessMap.colorSpace).toBe(NoColorSpace);
      expect(set.map.minFilter).toBe(LinearMipmapLinearFilter);
      expect(set.normalMap.minFilter).toBe(LinearMipmapLinearFilter);
      expect(set.roughnessMap.minFilter).toBe(LinearMipmapLinearFilter);
    }

    const material = new MeshStandardMaterial();
    const metalSet = manager.loadPbrSet('asteroidMetallic');
    applyPbrTextureSetToMaterial(material, metalSet, 0.72);
    expect(material.map).toBe(metalSet.map);
    expect(material.normalMap).toBe(metalSet.normalMap);
    expect(material.roughnessMap).toBe(metalSet.roughnessMap);
    expect(material.normalScale.x).toBeCloseTo(0.72);
    expect(material.normalScale.y).toBeCloseTo(0.72);

    const veil = manager.loadNebulaVeil();
    expect(veil.wrapS).toBe(ClampToEdgeWrapping);
    expect(veil.wrapT).toBe(ClampToEdgeWrapping);

    const disposeSpy = vi.spyOn(t1, 'dispose');
    manager.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    material.dispose();
  });

  it('sanitizes fetched manifests and falls back cleanly on network errors or unsafe paths', async () => {
    const poisoned = {
      version: 2,
      size: 1024, // clamped to <= 512
      filter: 'linear-mipmap',
      __proto__: { polluted: true },
      textures: {
        asteroidSilicate: {
          map: 'https://evil.example.com/steal.png',
          normalMap: './textures/custom-normal.png',
          roughnessMap: '/textures/abs.png',
        },
      },
      overlays: {
        nebulaVeil: 'javascript:alert(1)',
      },
    };

    const sanitized = parseTextureManifest(poisoned);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(sanitized.size).toBe(512);
    expect(sanitized.textures.asteroidSilicate.map).toBe('./textures/asteroid-silicate.png');
    expect(sanitized.textures.asteroidSilicate.normalMap).toBe('./textures/custom-normal.png');
    expect(sanitized.textures.asteroidSilicate.roughnessMap).toBe(
      './textures/asteroid-silicate-roughness.png',
    );
    expect(sanitized.overlays.nebulaVeil).toBe('./textures/nebula-veil.png');

    const fetch404 = vi.fn(async () => new Response('Not Found', { status: 404 }));
    vi.stubGlobal('fetch', fetch404);
    const manager = new TexturePackManager();
    const manifest = await manager.getManifest();
    expect(fetch404).toHaveBeenCalledWith('./textures/manifest.json');
    expect(manifest).toEqual(DEFAULT_TEXTURE_MANIFEST);
    manager.dispose();

    const validDiskManifest = fs.readFileSync(path.resolve('public/textures/manifest.json'), 'utf8');
    const fetchOk = vi.fn(async () => new Response(validDiskManifest, { status: 200 }));
    vi.stubGlobal('fetch', fetchOk);
    const managerOk = new TexturePackManager();
    const loadedManifest = await managerOk.getManifest();
    expect(fetchOk).toHaveBeenCalledWith('./textures/manifest.json');
    expect(loadedManifest).toEqual(JSON.parse(validDiskManifest));
    managerOk.dispose();
  });
});
