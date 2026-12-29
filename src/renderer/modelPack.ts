import { Group, Material, Mesh, Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const MODEL_MANIFEST_URL = './models/manifest.json';

export type ModelSlot =
  | 'issStation'
  | 'deepSpaceProbe'
  | 'observatoryDome'
  | 'explorerStarship';

export interface ModelManifestEntry {
  url: string;
  label?: string;
  description?: string;
  material?: string;
  scale?: number;
}

export interface ModelPackManifest {
  version: number;
  models: Partial<Record<ModelSlot, ModelManifestEntry>>;
}

export interface ModelPackManagerOptions {
  manifestUrl?: string;
  manifest?: ModelPackManifest;
}

const MODEL_SLOTS: readonly ModelSlot[] = [
  'issStation',
  'deepSpaceProbe',
  'observatoryDome',
  'explorerStarship',
];

const SAFE_RELATIVE_MODEL_PATH_RE = /^\.\/models\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.glb$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function sanitizeLabel(value: unknown, maxLength = 160): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return undefined;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127) return undefined;
  }
  return trimmed;
}

/**
 * Validates that a model URL is strictly a safe relative path under `./models/<name>.glb`.
 * Rejects absolute URLs, schemes (http/https/javascript/data), root-relative paths, and traversal.
 */
export function isSafeRelativeModelPath(url: string): boolean {
  if (typeof url !== 'string') return false;
  if (url.trim() !== url) return false;
  if (url.length < 14 || url.length > 160) return false;
  if (url.includes('..') || url.includes('//') || url.includes('\\')) return false;
  return SAFE_RELATIVE_MODEL_PATH_RE.test(url);
}

/**
 * Parses and sanitizes a model pack manifest safely.
 * Ignores unknown slots, unsafe URLs, and prototype-pollution keys.
 */
export function parseModelManifest(raw: unknown): ModelPackManifest {
  const result: ModelPackManifest = {
    version: 1,
    models: Object.create(null) as Partial<Record<ModelSlot, ModelManifestEntry>>,
  };

  if (!isPlainRecord(raw)) {
    return { version: 1, models: {} };
  }

  if (typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > 0) {
    result.version = Math.floor(raw.version);
  }

  const cleanModels: Partial<Record<ModelSlot, ModelManifestEntry>> = {};
  if (hasOwn(raw, 'models') && isPlainRecord(raw.models)) {
    const rawModels = raw.models;
    for (const slot of MODEL_SLOTS) {
      if (!hasOwn(rawModels, slot)) continue;
      const rawEntry = rawModels[slot];
      if (!isPlainRecord(rawEntry)) continue;
      if (!hasOwn(rawEntry, 'url') || typeof rawEntry.url !== 'string') continue;
      if (!isSafeRelativeModelPath(rawEntry.url)) continue;

      const entry: ModelManifestEntry = { url: rawEntry.url };
      if (hasOwn(rawEntry, 'label')) {
        const label = sanitizeLabel(rawEntry.label, 80);
        if (label) entry.label = label;
      }
      if (hasOwn(rawEntry, 'description')) {
        const description = sanitizeLabel(rawEntry.description, 240);
        if (description) entry.description = description;
      }
      if (hasOwn(rawEntry, 'material')) {
        const material = sanitizeLabel(rawEntry.material, 64);
        if (material) entry.material = material;
      }
      if (
        hasOwn(rawEntry, 'scale') &&
        typeof rawEntry.scale === 'number' &&
        Number.isFinite(rawEntry.scale) &&
        rawEntry.scale > 0 &&
        rawEntry.scale <= 1000
      ) {
        entry.scale = rawEntry.scale;
      }

      cleanModels[slot] = entry;
    }
  }

  result.models = cleanModels;
  return result;
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'alphaMap',
] as const;

function disposeMaterial(material: Material, disposedTextures: Set<Texture>): void {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const maybeTex = matRecord[key];
    if (maybeTex instanceof Texture && !disposedTextures.has(maybeTex)) {
      disposedTextures.add(maybeTex);
      maybeTex.dispose();
    }
  }
  material.dispose();
}

function disposeGroupResources(group: Group): void {
  const disposedMaterials = new Set<Material>();
  const disposedTextures = new Set<Texture>();

  group.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (!mat) return;
    if (Array.isArray(mat)) {
      for (const item of mat) {
        if (item && !disposedMaterials.has(item)) {
          disposedMaterials.add(item);
          disposeMaterial(item, disposedTextures);
        }
      }
    } else if (!disposedMaterials.has(mat)) {
      disposedMaterials.add(mat);
      disposeMaterial(mat, disposedTextures);
    }
  });
}

/**
 * Loads, caches, and disposes optional local `.glb` CAD models for the 3D scene.
 * Degrades gracefully to `null` in Node, offline environments, or on 404 errors.
 */
export class ModelPackManager {
  private readonly manifestUrl: string;
  private readonly loader: GLTFLoader;
  private manifest: ModelPackManifest | null;
  private manifestPromise: Promise<ModelPackManifest | null> | null = null;
  private readonly cache = new Map<ModelSlot, Group>();
  private readonly pending = new Map<ModelSlot, Promise<Group | null>>();
  private disposed = false;

  constructor(options: ModelPackManagerOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? MODEL_MANIFEST_URL;
    this.manifest = options.manifest ? parseModelManifest(options.manifest) : null;
    this.loader = new GLTFLoader();
  }

  async getManifest(): Promise<ModelPackManifest | null> {
    if (this.disposed) return null;
    if (this.manifest) return this.manifest;
    if (this.manifestPromise) return this.manifestPromise;

    if (typeof fetch !== 'function') {
      return null;
    }

    this.manifestPromise = (async () => {
      try {
        const response = await fetch(this.manifestUrl, { cache: 'no-cache' });
        if (!response.ok) return null;
        const json: unknown = await response.json();
        if (this.disposed) return null;
        this.manifest = parseModelManifest(json);
        return this.manifest;
      } catch {
        return null;
      } finally {
        this.manifestPromise = null;
      }
    })();

    return this.manifestPromise;
  }

  async loadModel(slot: ModelSlot): Promise<Group | null> {
    if (this.disposed) return null;
    if (!MODEL_SLOTS.includes(slot)) return null;

    const cached = this.cache.get(slot);
    if (cached) {
      return cached.clone(true);
    }

    const existing = this.pending.get(slot);
    if (existing) {
      const resolved = await existing;
      return resolved && !this.disposed ? resolved.clone(true) : null;
    }

    const task = (async (): Promise<Group | null> => {
      const manifest = await this.getManifest();
      if (!manifest || this.disposed) return null;

      const entry = manifest.models[slot];
      if (!entry || !isSafeRelativeModelPath(entry.url)) return null;

      // In bare Node environments without DOM/fetch relative URL support, return null gracefully.
      if (typeof window === 'undefined' && typeof fetch !== 'function') {
        return null;
      }

      try {
        const gltf = await this.loader.loadAsync(entry.url);
        if (this.disposed) {
          disposeGroupResources(gltf.scene);
          return null;
        }
        const root = new Group();
        root.name = `model:${slot}`;
        root.add(gltf.scene);
        if (typeof entry.scale === 'number' && Number.isFinite(entry.scale) && entry.scale > 0) {
          root.scale.setScalar(entry.scale);
        }
        this.cache.set(slot, root);
        return root;
      } catch {
        return null;
      } finally {
        this.pending.delete(slot);
      }
    })();

    this.pending.set(slot, task);
    const resolved = await task;
    return resolved && !this.disposed ? resolved.clone(true) : null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const group of this.cache.values()) {
      disposeGroupResources(group);
    }
    this.cache.clear();
    this.pending.clear();
    this.manifest = null;
    this.manifestPromise = null;
  }
}
