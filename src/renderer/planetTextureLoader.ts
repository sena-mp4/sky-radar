import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';

export type PlanetTextureSlot =
  | 'earthDay'
  | 'earthNight'
  | 'earthNormal'
  | 'earthSpecular'
  | 'earthClouds'
  | 'moon'
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'saturnRing'
  | 'uranus'
  | 'neptune'
  | 'milkyWayBg';

export const PLANET_TEXTURE_MANIFEST_URL = './textures/planets/manifest.json';

export const PLANET_TEXTURE_SLOTS: readonly PlanetTextureSlot[] = [
  'earthDay',
  'earthNight',
  'earthNormal',
  'earthSpecular',
  'earthClouds',
  'moon',
  'sun',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'saturnRing',
  'uranus',
  'neptune',
  'milkyWayBg',
];

const DATA_TEXTURE_SLOTS = new Set<PlanetTextureSlot>(['earthNormal', 'earthSpecular']);
const CLAMP_BOTH_SLOTS = new Set<PlanetTextureSlot>(['saturnRing']);

export interface PlanetTextureManifest {
  version: number;
  textures: Partial<Record<PlanetTextureSlot, string>>;
}

export interface PlanetTextureLoaderOptions {
  manifestUrl?: string;
  anisotropy?: number;
  onTextureReady?: (slot: PlanetTextureSlot) => void;
}

const SAFE_PLANET_TEXTURE_PATH_RE =
  /^\.\/textures\/planets\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:png|jpe?g|webp)$/i;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function clampAnisotropy(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 4;
  return Math.max(1, Math.min(16, Math.round(value)));
}

/**
 * Validates that a planet texture URL is strictly under `./textures/planets/...`
 * with no traversal, double slashes, backslashes, or external schemes.
 */
export function isSafePlanetTexturePath(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.trim() !== url) return false;
  if (url.length < 24 || url.length > 180) return false;
  if (url.includes('..') || url.includes('//') || url.includes('\\')) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes('http:') ||
    lower.includes('https:') ||
    lower.includes('javascript:') ||
    lower.includes('data:')
  ) {
    return false;
  }
  return SAFE_PLANET_TEXTURE_PATH_RE.test(url);
}

/**
 * Prototype-pollution-safe manifest sanitizer for `./textures/planets/manifest.json`.
 * Keeps only recognized PlanetTextureSlot keys with strictly relative local URLs.
 */
export function parsePlanetTextureManifest(raw: unknown): PlanetTextureManifest {
  if (!isPlainRecord(raw)) {
    return { version: 1, textures: {} };
  }

  const version =
    typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > 0
      ? Math.floor(raw.version)
      : 1;

  const cleanTextures: Partial<Record<PlanetTextureSlot, string>> = {};
  if (hasOwn(raw, 'textures') && isPlainRecord(raw.textures)) {
    const rawTextures = raw.textures;
    for (const slot of PLANET_TEXTURE_SLOTS) {
      if (!hasOwn(rawTextures, slot)) continue;
      const candidate = rawTextures[slot];
      if (isSafePlanetTexturePath(candidate)) {
        cleanTextures[slot] = candidate;
      }
    }
  }

  return { version, textures: cleanTextures };
}

function configurePlanetTexture(
  tex: Texture,
  slot: PlanetTextureSlot,
  anisotropy: number,
): Texture {
  tex.colorSpace = DATA_TEXTURE_SLOTS.has(slot) ? NoColorSpace : SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;

  if (CLAMP_BOTH_SLOTS.has(slot)) {
    tex.wrapS = ClampToEdgeWrapping;
    tex.wrapT = ClampToEdgeWrapping;
  } else {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = ClampToEdgeWrapping;
  }

  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Async loader for real open-licensed planet & Milky Way textures under `./textures/planets/`.
 * Degrades cleanly to `null` in Node, offline environments, or on 404 errors.
 */
export class PlanetTextureLoader {
  private readonly manifestUrl: string;
  private readonly onTextureReady?: (slot: PlanetTextureSlot) => void;
  private readonly loader: TextureLoader;
  private anisotropy: number;
  private manifest: PlanetTextureManifest | null = null;
  private manifestPromise: Promise<PlanetTextureManifest | null> | null = null;
  private readonly cache = new Map<PlanetTextureSlot, Texture>();
  private readonly pending = new Map<PlanetTextureSlot, Promise<Texture | null>>();
  private disposed = false;

  constructor(options: PlanetTextureLoaderOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? PLANET_TEXTURE_MANIFEST_URL;
    this.anisotropy = clampAnisotropy(options.anisotropy);
    this.onTextureReady = options.onTextureReady;
    this.loader = new TextureLoader();
  }

  async getManifest(): Promise<PlanetTextureManifest | null> {
    if (this.disposed) return null;
    if (this.manifest) return this.manifest;
    if (this.manifestPromise) return this.manifestPromise;

    if (typeof fetch !== 'function') {
      return null;
    }

    this.manifestPromise = (async () => {
      try {
        const res = await fetch(this.manifestUrl, { cache: 'no-cache' });
        if (!res.ok) return null;
        const json: unknown = await res.json();
        if (this.disposed) return null;
        this.manifest = parsePlanetTextureManifest(json);
        return this.manifest;
      } catch {
        return null;
      } finally {
        this.manifestPromise = null;
      }
    })();

    return this.manifestPromise;
  }

  async loadTexture(slot: PlanetTextureSlot): Promise<Texture | null> {
    if (this.disposed) return null;
    if (!PLANET_TEXTURE_SLOTS.includes(slot)) return null;

    const cached = this.cache.get(slot);
    if (cached) return cached;

    const inFlight = this.pending.get(slot);
    if (inFlight) return inFlight;

    const task = (async (): Promise<Texture | null> => {
      const manifest = await this.getManifest();
      if (!manifest || this.disposed) return null;

      const url = manifest.textures[slot];
      if (!url || !isSafePlanetTexturePath(url)) return null;

      // Degrade cleanly in bare Node environments lacking DOM Image loading
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        return null;
      }

      try {
        const tex = await this.loader.loadAsync(url);
        if (this.disposed) {
          tex.dispose();
          return null;
        }
        configurePlanetTexture(tex, slot, this.anisotropy);
        this.cache.set(slot, tex);
        this.onTextureReady?.(slot);
        return tex;
      } catch {
        return null;
      } finally {
        this.pending.delete(slot);
      }
    })();

    this.pending.set(slot, task);
    return task;
  }

  async loadAll(): Promise<Partial<Record<PlanetTextureSlot, Texture>>> {
    const manifest = await this.getManifest();
    const out: Partial<Record<PlanetTextureSlot, Texture>> = {};
    if (!manifest || this.disposed) return out;

    const slots = PLANET_TEXTURE_SLOTS.filter((slot) => Boolean(manifest.textures[slot]));
    const loaded = await Promise.all(
      slots.map(async (slot) => ({
        slot,
        tex: await this.loadTexture(slot),
      })),
    );

    if (this.disposed) return {};
    for (const item of loaded) {
      if (item.tex) {
        out[item.slot] = item.tex;
      }
    }
    return out;
  }

  getLoaded(slot: PlanetTextureSlot): Texture | null {
    return this.cache.get(slot) ?? null;
  }

  setAnisotropy(anisotropy: number): void {
    this.anisotropy = clampAnisotropy(anisotropy);
    for (const tex of this.cache.values()) {
      tex.anisotropy = this.anisotropy;
      tex.needsUpdate = true;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
    this.pending.clear();
    this.manifest = null;
    this.manifestPromise = null;
  }
}
