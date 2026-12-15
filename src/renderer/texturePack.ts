import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';

export type PbrTextureSlot =
  | 'asteroidSilicate'
  | 'asteroidMetallic'
  | 'asteroidCarbon'
  | 'cockpitHull'
  | 'ceramicPanel';

export const TEXTURE_MANIFEST_URL = './textures/manifest.json';

export interface PbrTextureEntry {
  map: string;
  normalMap: string;
  roughnessMap: string;
}

export interface TexturePackManifest {
  version: number;
  size: number;
  filter: string;
  textures: Record<PbrTextureSlot, PbrTextureEntry>;
  overlays: {
    nebulaVeil: string;
  };
}

export const DEFAULT_TEXTURE_MANIFEST: TexturePackManifest = {
  version: 1,
  size: 512,
  filter: 'linear-mipmap',
  textures: {
    asteroidSilicate: {
      map: './textures/asteroid-silicate.png',
      normalMap: './textures/asteroid-silicate-normal.png',
      roughnessMap: './textures/asteroid-silicate-roughness.png',
    },
    asteroidMetallic: {
      map: './textures/asteroid-metallic.png',
      normalMap: './textures/asteroid-metallic-normal.png',
      roughnessMap: './textures/asteroid-metallic-roughness.png',
    },
    asteroidCarbon: {
      map: './textures/asteroid-carbon.png',
      normalMap: './textures/asteroid-carbon-normal.png',
      roughnessMap: './textures/asteroid-carbon-roughness.png',
    },
    cockpitHull: {
      map: './textures/cockpit-hull.png',
      normalMap: './textures/cockpit-hull-normal.png',
      roughnessMap: './textures/cockpit-hull-roughness.png',
    },
    ceramicPanel: {
      map: './textures/ceramic-panel.png',
      normalMap: './textures/ceramic-panel-normal.png',
      roughnessMap: './textures/ceramic-panel-roughness.png',
    },
  },
  overlays: {
    nebulaVeil: './textures/nebula-veil.png',
  },
};

export interface PbrTextureSet {
  slot: PbrTextureSlot;
  map: Texture;
  normalMap: Texture;
  roughnessMap: Texture;
}

export type FallbackTextureSlot = PbrTextureSlot | 'nebulaVeil';
export type FallbackTextureKind = 'map' | 'normalMap' | 'roughnessMap';

const PBR_SLOTS: readonly PbrTextureSlot[] = [
  'asteroidSilicate',
  'asteroidMetallic',
  'asteroidCarbon',
  'cockpitHull',
  'ceramicPanel',
];

const SAFE_RELATIVE_TEXTURE_PATH_RE = /^\.\/[a-zA-Z0-9._/-]+$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Validates that an asset URL is strictly relative (`./...`) without traversal or schemes. */
export function isSafeRelativeTexturePath(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.trim() !== value) return false;
  if (value.length < 3 || value.length > 200) return false;
  if (!SAFE_RELATIVE_TEXTURE_PATH_RE.test(value)) return false;
  if (value.includes('..') || value.includes('//')) return false;
  return true;
}

function sanitizeFilterLabel(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return fallback;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code === 127) return fallback;
  }
  return trimmed;
}

function cloneDefaultManifest(): TexturePackManifest {
  return {
    version: DEFAULT_TEXTURE_MANIFEST.version,
    size: DEFAULT_TEXTURE_MANIFEST.size,
    filter: DEFAULT_TEXTURE_MANIFEST.filter,
    textures: {
      asteroidSilicate: { ...DEFAULT_TEXTURE_MANIFEST.textures.asteroidSilicate },
      asteroidMetallic: { ...DEFAULT_TEXTURE_MANIFEST.textures.asteroidMetallic },
      asteroidCarbon: { ...DEFAULT_TEXTURE_MANIFEST.textures.asteroidCarbon },
      cockpitHull: { ...DEFAULT_TEXTURE_MANIFEST.textures.cockpitHull },
      ceramicPanel: { ...DEFAULT_TEXTURE_MANIFEST.textures.ceramicPanel },
    },
    overlays: { ...DEFAULT_TEXTURE_MANIFEST.overlays },
  };
}

/** Parses and validates a texture pack manifest, falling back safely on invalid entries. */
export function parseTextureManifest(raw: unknown): TexturePackManifest {
  const base = cloneDefaultManifest();
  if (!isPlainRecord(raw)) return base;

  if (typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > 0) {
    base.version = Math.floor(raw.version);
  }
  if (typeof raw.size === 'number' && Number.isFinite(raw.size) && raw.size >= 16) {
    base.size = Math.min(512, Math.floor(raw.size));
  }
  base.filter = sanitizeFilterLabel(raw.filter, base.filter);

  if (hasOwn(raw, 'textures') && isPlainRecord(raw.textures)) {
    const rawTextures = raw.textures;
    for (const slot of PBR_SLOTS) {
      if (!hasOwn(rawTextures, slot)) continue;
      const entry = rawTextures[slot];
      if (!isPlainRecord(entry)) continue;
      const fallback = DEFAULT_TEXTURE_MANIFEST.textures[slot];
      base.textures[slot] = {
        map: hasOwn(entry, 'map') && isSafeRelativeTexturePath(entry.map) ? entry.map : fallback.map,
        normalMap:
          hasOwn(entry, 'normalMap') && isSafeRelativeTexturePath(entry.normalMap)
            ? entry.normalMap
            : fallback.normalMap,
        roughnessMap:
          hasOwn(entry, 'roughnessMap') && isSafeRelativeTexturePath(entry.roughnessMap)
            ? entry.roughnessMap
            : fallback.roughnessMap,
      };
    }
  }

  if (hasOwn(raw, 'overlays') && isPlainRecord(raw.overlays)) {
    const rawOverlays = raw.overlays;
    if (hasOwn(rawOverlays, 'nebulaVeil') && isSafeRelativeTexturePath(rawOverlays.nebulaVeil)) {
      base.overlays.nebulaVeil = rawOverlays.nebulaVeil;
    }
  }

  return base;
}

function clampAnisotropy(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 2;
  return Math.min(4, Math.max(1, value));
}

function clampTextureDimension(size: number): number {
  if (!Number.isFinite(size)) return 512;
  return Math.max(16, Math.min(512, Math.floor(size)));
}

/** Configures linear mipmap filtering, wrapping, anisotropy, and linear vs sRGB color space. */
export function configureLinearMipmapTexture(
  tex: Texture,
  options?: {
    isDataMap?: boolean;
    repeatX?: number;
    repeatY?: number;
    clampEdges?: boolean;
    anisotropy?: number;
  },
): Texture {
  tex.colorSpace = options?.isDataMap ? NoColorSpace : SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;

  const wrap = options?.clampEdges ? ClampToEdgeWrapping : RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;

  const rx =
    typeof options?.repeatX === 'number' && Number.isFinite(options.repeatX) && options.repeatX > 0
      ? options.repeatX
      : 1;
  const ry =
    typeof options?.repeatY === 'number' && Number.isFinite(options.repeatY) && options.repeatY > 0
      ? options.repeatY
      : 1;
  tex.repeat.set(rx, ry);

  tex.anisotropy = clampAnisotropy(options?.anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedForSlotKind(slot: FallbackTextureSlot, kind: FallbackTextureKind): number {
  const slotOffsets: Record<FallbackTextureSlot, number> = {
    asteroidSilicate: 101,
    asteroidMetallic: 211,
    asteroidCarbon: 307,
    cockpitHull: 409,
    ceramicPanel: 503,
    nebulaVeil: 607,
  };
  const kindOffsets: Record<FallbackTextureKind, number> = {
    map: 17,
    normalMap: 53,
    roughnessMap: 97,
  };
  return slotOffsets[slot] * 131 + kindOffsets[kind];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawHexagonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const vx = cx + Math.cos(angle) * radius;
    const vy = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

function drawSoftRadialSpot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  innerColor: string,
  outerColor: string,
): void {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawHexAccentLattice(
  ctx: CanvasRenderingContext2D,
  dim: number,
  radius: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  const stepX = radius * Math.sqrt(3);
  const stepY = radius * 1.5;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;

  for (let row = -1; row * stepY <= dim + radius; row++) {
    const offsetX = row % 2 === 0 ? 0 : stepX * 0.5;
    for (let col = -1; col * stepX <= dim + radius; col++) {
      drawHexagonPath(ctx, col * stepX + offsetX, row * stepY, radius * 0.92);
      ctx.stroke();
    }
  }
}

function drawAsteroidFallback(
  ctx: CanvasRenderingContext2D,
  dim: number,
  slot: 'asteroidSilicate' | 'asteroidMetallic' | 'asteroidCarbon',
  kind: FallbackTextureKind,
  rand: () => number,
): void {
  if (kind === 'normalMap') {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, dim, dim);

    for (let i = 0; i < 36; i++) {
      const x = rand() * dim;
      const y = rand() * dim;
      const r = dim * (0.04 + rand() * 0.12);
      drawSoftRadialSpot(
        ctx,
        x,
        y,
        r,
        i % 2 === 0 ? 'rgba(148, 138, 255, 0.35)' : 'rgba(108, 118, 255, 0.32)',
        'rgba(128, 128, 255, 0)',
      );
    }

    const craterCount = slot === 'asteroidMetallic' ? 14 : 22;
    for (let i = 0; i < craterCount; i++) {
      const x = rand() * dim;
      const y = rand() * dim;
      const r = dim * (0.025 + rand() * 0.055);
      drawSoftRadialSpot(ctx, x - r * 0.18, y - r * 0.18, r, 'rgba(164, 152, 255, 0.42)', 'rgba(128, 128, 255, 0)');
      drawSoftRadialSpot(ctx, x + r * 0.18, y + r * 0.18, r * 0.8, 'rgba(94, 102, 245, 0.42)', 'rgba(128, 128, 255, 0)');
    }
    return;
  }

  if (kind === 'roughnessMap') {
    const baseGray = slot === 'asteroidMetallic' ? '#7a7a7a' : slot === 'asteroidCarbon' ? '#dcdcdc' : '#c8c8c8';
    ctx.fillStyle = baseGray;
    ctx.fillRect(0, 0, dim, dim);

    for (let i = 0; i < 42; i++) {
      const x = rand() * dim;
      const y = rand() * dim;
      const r = dim * (0.05 + rand() * 0.15);
      const tone = slot === 'asteroidMetallic' ? (i % 2 === 0 ? 'rgba(175,175,175,0.35)' : 'rgba(65,65,65,0.35)') : (i % 2 === 0 ? 'rgba(240,240,240,0.32)' : 'rgba(120,120,120,0.28)');
      drawSoftRadialSpot(ctx, x, y, r, tone, 'rgba(180, 180, 180, 0)');
    }
    return;
  }

  const palette =
    slot === 'asteroidMetallic'
      ? { base: '#79828f', hi: 'rgba(196, 206, 218, 0.28)', lo: 'rgba(54, 62, 74, 0.34)' }
      : slot === 'asteroidCarbon'
        ? { base: '#34363c', hi: 'rgba(94, 98, 108, 0.28)', lo: 'rgba(18, 20, 24, 0.42)' }
        : { base: '#968776', hi: 'rgba(218, 198, 174, 0.28)', lo: 'rgba(68, 56, 46, 0.36)' };

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, dim, dim);

  for (let i = 0; i < 40; i++) {
    const x = rand() * dim;
    const y = rand() * dim;
    const r = dim * (0.05 + rand() * 0.16);
    drawSoftRadialSpot(ctx, x, y, r, i % 2 === 0 ? palette.hi : palette.lo, 'rgba(0, 0, 0, 0)');
  }

  for (let i = 0; i < 18; i++) {
    const x = rand() * dim;
    const y = rand() * dim;
    const r = dim * (0.02 + rand() * 0.05);
    drawSoftRadialSpot(ctx, x, y, r, palette.lo, 'rgba(0, 0, 0, 0)');
    ctx.strokeStyle = palette.hi;
    ctx.lineWidth = Math.max(1, dim * 0.004);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.9, 0.3, Math.PI * 1.45);
    ctx.stroke();
  }
}

function drawPanelFallback(
  ctx: CanvasRenderingContext2D,
  dim: number,
  slot: 'cockpitHull' | 'ceramicPanel',
  kind: FallbackTextureKind,
): void {
  const margin = dim * 0.055;
  const radius = dim * 0.06;

  if (kind === 'normalMap') {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, dim, dim);

    drawHexAccentLattice(ctx, dim, dim * 0.09, 'rgba(142, 138, 255, 0.16)', Math.max(1, dim * 0.003));

    drawRoundedRectPath(ctx, margin, margin, dim - margin * 2, dim - margin * 2, radius);
    ctx.strokeStyle = 'rgba(154, 148, 255, 0.55)';
    ctx.lineWidth = Math.max(2, dim * 0.012);
    ctx.stroke();

    drawRoundedRectPath(ctx, margin * 1.6, margin * 1.6, dim - margin * 3.2, dim - margin * 3.2, radius * 0.72);
    ctx.strokeStyle = 'rgba(104, 112, 245, 0.45)';
    ctx.lineWidth = Math.max(1.5, dim * 0.008);
    ctx.stroke();
    return;
  }

  if (kind === 'roughnessMap') {
    ctx.fillStyle = slot === 'cockpitHull' ? '#8c8c8c' : '#646464';
    ctx.fillRect(0, 0, dim, dim);

    drawSoftRadialSpot(
      ctx,
      dim * 0.5,
      dim * 0.5,
      dim * 0.65,
      slot === 'cockpitHull' ? 'rgba(110, 110, 110, 0.38)' : 'rgba(72, 72, 72, 0.4)',
      'rgba(180, 180, 180, 0.25)',
    );

    drawHexAccentLattice(ctx, dim, dim * 0.09, 'rgba(215, 215, 215, 0.14)', Math.max(1, dim * 0.003));
    drawRoundedRectPath(ctx, margin, margin, dim - margin * 2, dim - margin * 2, radius);
    ctx.strokeStyle = 'rgba(225, 225, 225, 0.45)';
    ctx.lineWidth = Math.max(2, dim * 0.01);
    ctx.stroke();
    return;
  }

  const baseGrad = ctx.createRadialGradient(dim * 0.5, dim * 0.42, dim * 0.04, dim * 0.5, dim * 0.5, dim * 0.75);
  if (slot === 'cockpitHull') {
    baseGrad.addColorStop(0, '#334457');
    baseGrad.addColorStop(0.65, '#243140');
    baseGrad.addColorStop(1, '#18212c');
  } else {
    baseGrad.addColorStop(0, '#d2dae3');
    baseGrad.addColorStop(0.65, '#b6c0cc');
    baseGrad.addColorStop(1, '#8d99a8');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, dim, dim);

  drawHexAccentLattice(
    ctx,
    dim,
    dim * 0.09,
    slot === 'cockpitHull' ? 'rgba(92, 188, 226, 0.12)' : 'rgba(74, 96, 122, 0.12)',
    Math.max(1, dim * 0.0025),
  );

  drawRoundedRectPath(ctx, margin, margin, dim - margin * 2, dim - margin * 2, radius);
  ctx.strokeStyle = slot === 'cockpitHull' ? 'rgba(130, 198, 232, 0.34)' : 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = Math.max(2, dim * 0.01);
  ctx.stroke();

  drawRoundedRectPath(ctx, margin * 1.5, margin * 1.5, dim - margin * 3, dim - margin * 3, radius * 0.72);
  ctx.strokeStyle = slot === 'cockpitHull' ? 'rgba(12, 18, 26, 0.55)' : 'rgba(64, 78, 96, 0.35)';
  ctx.lineWidth = Math.max(1.5, dim * 0.006);
  ctx.stroke();
}

function drawNebulaVeilFallback(
  ctx: CanvasRenderingContext2D,
  dim: number,
  kind: FallbackTextureKind,
): void {
  if (kind === 'normalMap') {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, dim, dim);
    return;
  }
  if (kind === 'roughnessMap') {
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(0, 0, dim, dim);
    return;
  }

  ctx.clearRect(0, 0, dim, dim);
  drawSoftRadialSpot(ctx, dim * 0.48, dim * 0.5, dim * 0.46, 'rgba(92, 208, 240, 0.36)', 'rgba(92, 208, 240, 0)');
  drawSoftRadialSpot(ctx, dim * 0.58, dim * 0.42, dim * 0.34, 'rgba(148, 124, 244, 0.28)', 'rgba(148, 124, 244, 0)');
  drawSoftRadialSpot(ctx, dim * 0.38, dim * 0.6, dim * 0.3, 'rgba(220, 168, 248, 0.22)', 'rgba(220, 168, 248, 0)');
}

function drawOrganicFallback(
  ctx: CanvasRenderingContext2D,
  dim: number,
  slot: FallbackTextureSlot,
  kind: FallbackTextureKind,
): void {
  const rand = mulberry32(seedForSlotKind(slot, kind));
  if (slot === 'nebulaVeil') {
    drawNebulaVeilFallback(ctx, dim, kind);
    return;
  }
  if (slot === 'cockpitHull' || slot === 'ceramicPanel') {
    drawPanelFallback(ctx, dim, slot, kind);
    return;
  }
  drawAsteroidFallback(ctx, dim, slot, kind, rand);
}

function renderOrganicFallbackCanvas(
  slot: FallbackTextureSlot,
  kind: FallbackTextureKind,
  size: number,
): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return undefined;
  }
  const dim = clampTextureDimension(size);
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (ctx) {
    drawOrganicFallback(ctx, dim, slot, kind);
  }
  return canvas;
}

/**
 * Generates an organic HTML5 Canvas 2D fallback texture (smooth radial gradients,
 * rounded-corner bevels, and subtle hex accents) configured with linear mipmaps.
 */
export function createOrganicFallbackCanvasTexture(
  slot: FallbackTextureSlot,
  kind: FallbackTextureKind,
  size = 512,
): CanvasTexture {
  const dim = clampTextureDimension(size);
  const canvas = renderOrganicFallbackCanvas(slot, kind, dim);
  const tex = new CanvasTexture(canvas as HTMLCanvasElement);
  configureLinearMipmapTexture(tex, {
    isDataMap: kind !== 'map',
    clampEdges: slot === 'nebulaVeil',
  });
  return tex;
}

/** Binds albedo, normal, and roughness maps onto a MeshStandardMaterial. */
export function applyPbrTextureSetToMaterial(
  material: MeshStandardMaterial,
  set: PbrTextureSet,
  normalScale = 0.85,
): void {
  material.map = set.map;
  material.normalMap = set.normalMap;
  material.roughnessMap = set.roughnessMap;
  const scale = Number.isFinite(normalScale) ? normalScale : 0.85;
  material.normalScale.set(scale, scale);
  material.needsUpdate = true;
}

function inferSlotAndKind(
  relativeUrl: string,
  isDataMap: boolean,
): { slot: FallbackTextureSlot; kind: FallbackTextureKind } {
  const lower = relativeUrl.toLowerCase();
  let slot: FallbackTextureSlot = 'cockpitHull';
  if (lower.includes('nebula-veil')) slot = 'nebulaVeil';
  else if (lower.includes('silicate')) slot = 'asteroidSilicate';
  else if (lower.includes('metallic')) slot = 'asteroidMetallic';
  else if (lower.includes('carbon')) slot = 'asteroidCarbon';
  else if (lower.includes('ceramic')) slot = 'ceramicPanel';

  let kind: FallbackTextureKind = 'map';
  if (lower.includes('-normal')) kind = 'normalMap';
  else if (lower.includes('-roughness') || isDataMap) kind = 'roughnessMap';

  return { slot, kind };
}

/** Manages cached local 512x512 PBR textures with safe relative URL enforcement and mipmaps. */
export class TexturePackManager {
  private readonly anisotropy: number;
  private readonly onTextureReady?: () => void;
  private readonly loader: TextureLoader;
  private readonly cache = new Map<string, Texture>();
  private readonly pbrSets = new Map<PbrTextureSlot, PbrTextureSet>();
  private manifest: TexturePackManifest = cloneDefaultManifest();
  private manifestPromise: Promise<TexturePackManifest> | null = null;
  private generation = 0;

  constructor(options?: { anisotropy?: number; onTextureReady?: () => void }) {
    this.anisotropy = clampAnisotropy(options?.anisotropy);
    this.onTextureReady = options?.onTextureReady;
    this.loader = new TextureLoader();
  }

  async getManifest(): Promise<TexturePackManifest> {
    if (this.manifestPromise) {
      return this.manifestPromise;
    }

    this.manifestPromise = (async () => {
      if (typeof fetch !== 'function') {
        this.manifest = cloneDefaultManifest();
        return this.manifest;
      }

      try {
        const res = await fetch(TEXTURE_MANIFEST_URL);
        if (!res.ok) {
          this.manifest = cloneDefaultManifest();
          return this.manifest;
        }
        const raw = (await res.json()) as unknown;
        this.manifest = parseTextureManifest(raw);
        return this.manifest;
      } catch {
        this.manifest = cloneDefaultManifest();
        return this.manifest;
      }
    })();

    return this.manifestPromise;
  }

  loadTexture(
    relativeUrl: string,
    options?: {
      isDataMap?: boolean;
      clampEdges?: boolean;
      repeatX?: number;
      repeatY?: number;
    },
  ): Texture {
    if (!isSafeRelativeTexturePath(relativeUrl)) {
      throw new Error(`Rejected non-relative or unsafe texture URL: ${String(relativeUrl)}`);
    }

    const isDataMap = Boolean(options?.isDataMap);
    const clampEdges = Boolean(options?.clampEdges);
    const repeatX =
      typeof options?.repeatX === 'number' &&
      Number.isFinite(options.repeatX) &&
      options.repeatX > 0
        ? options.repeatX
        : 1;
    const repeatY =
      typeof options?.repeatY === 'number' &&
      Number.isFinite(options.repeatY) &&
      options.repeatY > 0
        ? options.repeatY
        : 1;

    const cacheKey = `${relativeUrl}|${isDataMap ? 1 : 0}|${clampEdges ? 1 : 0}|${repeatX}|${repeatY}`;
    const existing = this.cache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const cfg = {
      isDataMap,
      clampEdges,
      repeatX,
      repeatY,
      anisotropy: this.anisotropy,
    };

    const { slot, kind } = inferSlotAndKind(relativeUrl, isDataMap);
    const canLoadDomImage =
      typeof document !== 'undefined' && typeof document.createElementNS === 'function';
    const currentGen = this.generation;

    let texture: Texture;
    if (canLoadDomImage) {
      const fallbackCanvas = renderOrganicFallbackCanvas(slot, kind, this.manifest.size);
      texture = this.loader.load(
        relativeUrl,
        (loaded) => {
          configureLinearMipmapTexture(loaded, cfg);
          if (currentGen === this.generation) {
            this.onTextureReady?.();
          }
        },
        undefined,
        () => {
          if (fallbackCanvas && !texture.image) {
            texture.image = fallbackCanvas;
          }
          configureLinearMipmapTexture(texture, cfg);
          if (currentGen === this.generation) {
            this.onTextureReady?.();
          }
        },
      );
      if (fallbackCanvas && !texture.image) {
        texture.image = fallbackCanvas;
      }
      configureLinearMipmapTexture(texture, cfg);
    } else {
      texture = createOrganicFallbackCanvasTexture(slot, kind, this.manifest.size);
      configureLinearMipmapTexture(texture, cfg);
    }

    this.cache.set(cacheKey, texture);
    return texture;
  }

  loadPbrSet(slot: PbrTextureSlot): PbrTextureSet {
    const cached = this.pbrSets.get(slot);
    if (cached) {
      return cached;
    }

    const entry = this.manifest.textures[slot] ?? DEFAULT_TEXTURE_MANIFEST.textures[slot];
    const set: PbrTextureSet = {
      slot,
      map: this.loadTexture(entry.map, { isDataMap: false }),
      normalMap: this.loadTexture(entry.normalMap, { isDataMap: true }),
      roughnessMap: this.loadTexture(entry.roughnessMap, { isDataMap: true }),
    };
    this.pbrSets.set(slot, set);
    return set;
  }

  loadNebulaVeil(): Texture {
    const url = this.manifest.overlays.nebulaVeil ?? DEFAULT_TEXTURE_MANIFEST.overlays.nebulaVeil;
    return this.loadTexture(url, { isDataMap: false, clampEdges: true });
  }

  dispose(): void {
    this.generation++;
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
    this.pbrSets.clear();
  }
}
