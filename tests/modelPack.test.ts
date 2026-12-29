import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MODEL_MANIFEST_URL,
  ModelPackManager,
  isSafeRelativeModelPath,
  parseModelManifest,
  type ModelSlot,
} from '../src/renderer/modelPack';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'public', 'models', 'manifest.json');
const EXPECTED_SLOTS: readonly ModelSlot[] = [
  'issStation',
  'deepSpaceProbe',
  'observatoryDome',
  'explorerStarship',
];
const MAX_GLB_BYTES = 500 * 1024;
const GLTF_BINARY_MAGIC = 0x46546c67; // "glTF" little-endian

describe('modelPack manifest & local GLB assets', () => {
  it('exposes the relative manifest URL for GitHub Pages', () => {
    expect(MODEL_MANIFEST_URL).toBe('./models/manifest.json');
  });

  it('accepts strictly safe relative ./models/<name>.glb URLs', () => {
    expect(isSafeRelativeModelPath('./models/iss-station.glb')).toBe(true);
    expect(isSafeRelativeModelPath('./models/deep-space-probe.glb')).toBe(true);
    expect(isSafeRelativeModelPath('./models/observatory-dome.glb')).toBe(true);
    expect(isSafeRelativeModelPath('./models/explorer-starship.glb')).toBe(true);
    expect(isSafeRelativeModelPath('./models/v2_probe.01.glb')).toBe(true);
  });

  it('rejects unsafe, absolute, scheme-based, and traversal URLs', () => {
    const unsafe = [
      'https://example.com/model.glb',
      'http://example.com/model.glb',
      'javascript:alert(1)',
      'data:model/gltf-binary;base64,AAAA',
      '/models/iss-station.glb',
      '../models/iss-station.glb',
      './models/../secret.glb',
      './models/sub/model.glb',
      './textures/iss-station.glb',
      './models/model.gltf',
      ' ./models/iss-station.glb',
      './models/iss-station.glb ',
      '',
    ];
    for (const candidate of unsafe) {
      expect(isSafeRelativeModelPath(candidate), candidate).toBe(false);
    }
  });

  it('sanitizes manifests and blocks unknown keys and prototype pollution', () => {
    const raw = JSON.parse(`{
      "version": 2,
      "models": {
        "issStation": {
          "url": "./models/iss-station.glb",
          "label": "ISS",
          "scale": 1.5
        },
        "deepSpaceProbe": {
          "url": "https://evil.example/probe.glb"
        },
        "observatoryDome": {
          "url": "../models/observatory-dome.glb"
        },
        "unknownSlot": {
          "url": "./models/unknown.glb"
        },
        "__proto__": {
          "url": "./models/polluted.glb"
        },
        "constructor": {
          "url": "./models/ctor.glb"
        }
      }
    }`);

    const parsed = parseModelManifest(raw);
    expect(parsed.version).toBe(2);
    expect(parsed.models.issStation).toEqual({
      url: './models/iss-station.glb',
      label: 'ISS',
      scale: 1.5,
    });
    expect(parsed.models.deepSpaceProbe).toBeUndefined();
    expect(parsed.models.observatoryDome).toBeUndefined();
    expect(Object.keys(parsed.models)).toEqual(['issStation']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('registers all 4 real GLB models with valid glTF 2.0 magic and size < 500 KB', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const raw: unknown = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const manifest = parseModelManifest(raw);

    expect(manifest.version).toBe(1);
    for (const slot of EXPECTED_SLOTS) {
      const entry = manifest.models[slot];
      expect(entry, `missing manifest entry for ${slot}`).toBeDefined();
      expect(isSafeRelativeModelPath(entry!.url)).toBe(true);

      const relPath = entry!.url.slice(2); // strip "./"
      const diskPath = path.join(ROOT_DIR, 'public', relPath);
      expect(fs.existsSync(diskPath), `missing file ${diskPath}`).toBe(true);

      const stat = fs.statSync(diskPath);
      expect(stat.size).toBeGreaterThan(12);
      expect(stat.size).toBeLessThan(MAX_GLB_BYTES);

      const fd = fs.openSync(diskPath, 'r');
      try {
        const header = Buffer.alloc(12);
        fs.readSync(fd, header, 0, 12, 0);
        expect(header.toString('ascii', 0, 4)).toBe('glTF');
        expect(header.readUInt32LE(0)).toBe(GLTF_BINARY_MAGIC);
        expect(header.readUInt32LE(4)).toBe(2); // glTF version 2
        expect(header.readUInt32LE(8)).toBe(stat.size);
      } finally {
        fs.closeSync(fd);
      }
    }
  });

  it('degrades gracefully and cleans up on dispose()', async () => {
    const manager = new ModelPackManager({
      manifestUrl: './models/does-not-exist.json',
    });

    const manifest = await manager.getManifest();
    expect(manifest).toBeNull();

    const model = await manager.loadModel('issStation');
    expect(model).toBeNull();

    expect(() => manager.dispose()).not.toThrow();
    expect(() => manager.dispose()).not.toThrow();

    expect(await manager.getManifest()).toBeNull();
    expect(await manager.loadModel('deepSpaceProbe')).toBeNull();
  });
});
