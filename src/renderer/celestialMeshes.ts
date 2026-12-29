import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Material,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
} from 'three';
import { applyPbrTextureSetToMaterial, PbrTextureSet } from './texturePack';

export type MeshQualityPreset = 'low' | 'balanced' | 'medium' | 'high';

export type AsteroidMineralClass = 'silicate' | 'metallic' | 'carbon';

export type CelestialBodyMeshId =
  | 'Earth'
  | 'Sun'
  | 'Moon'
  | 'Mercury'
  | 'Venus'
  | 'Mars'
  | 'Jupiter'
  | 'Saturn'
  | 'Uranus'
  | 'Neptune';

export type CelestialSegmentTarget = CelestialBodyMeshId | 'saturnRing' | 'skyDome';

export interface SegmentBudget {
  readonly widthSegments: number;
  readonly heightSegments: number;
}

export const CELESTIAL_SEGMENT_BUDGET: Record<
  CelestialSegmentTarget,
  Record<MeshQualityPreset, SegmentBudget>
> = {
  Earth: {
    low: { widthSegments: 24, heightSegments: 16 },
    balanced: { widthSegments: 40, heightSegments: 28 },
    medium: { widthSegments: 48, heightSegments: 32 },
    high: { widthSegments: 64, heightSegments: 44 },
  },
  Sun: {
    low: { widthSegments: 20, heightSegments: 14 },
    balanced: { widthSegments: 32, heightSegments: 22 },
    medium: { widthSegments: 40, heightSegments: 28 },
    high: { widthSegments: 56, heightSegments: 38 },
  },
  Jupiter: {
    low: { widthSegments: 20, heightSegments: 14 },
    balanced: { widthSegments: 32, heightSegments: 22 },
    medium: { widthSegments: 40, heightSegments: 28 },
    high: { widthSegments: 56, heightSegments: 38 },
  },
  Saturn: {
    low: { widthSegments: 20, heightSegments: 14 },
    balanced: { widthSegments: 32, heightSegments: 22 },
    medium: { widthSegments: 40, heightSegments: 28 },
    high: { widthSegments: 56, heightSegments: 38 },
  },
  Moon: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  Mercury: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  Venus: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  Mars: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  Uranus: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  Neptune: {
    low: { widthSegments: 18, heightSegments: 12 },
    balanced: { widthSegments: 28, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 44, heightSegments: 32 },
  },
  saturnRing: {
    low: { widthSegments: 28, heightSegments: 1 },
    balanced: { widthSegments: 48, heightSegments: 2 },
    medium: { widthSegments: 64, heightSegments: 3 },
    high: { widthSegments: 96, heightSegments: 4 },
  },
  skyDome: {
    low: { widthSegments: 20, heightSegments: 12 },
    balanced: { widthSegments: 32, heightSegments: 20 },
    medium: { widthSegments: 36, heightSegments: 24 },
    high: { widthSegments: 48, heightSegments: 32 },
  },
};

function resolvePreset(preset?: MeshQualityPreset): MeshQualityPreset {
  if (preset === 'low' || preset === 'medium' || preset === 'high' || preset === 'balanced') {
    return preset;
  }
  return 'balanced';
}

const ALL_BODY_IDS: readonly CelestialBodyMeshId[] = [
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

export interface AsteroidGeometryOptions {
  radius?: number;
  detail?: number;
  preset?: MeshQualityPreset;
  seed?: number;
  irregularity?: number;
}

export interface AsteroidBankOptions {
  variantCount?: number;
  preset?: MeshQualityPreset;
  radius?: number;
  baseSeed?: number;
  irregularity?: number;
  textures?: Partial<Record<AsteroidMineralClass, PbrTextureSet>>;
  normalScale?: number;
}

export interface AsteroidVariantBankStats {
  readonly preset: MeshQualityPreset;
  readonly variantCount: number;
  readonly materialCount: number;
  readonly trianglesPerVariant: readonly number[];
  readonly totalTriangles: number;
}

export interface AsteroidVariantBank {
  readonly preset: MeshQualityPreset;
  readonly stats: AsteroidVariantBankStats;
  pickGeometry(seedOrIndex: number | string): BufferGeometry;
  getMaterial(mineral: AsteroidMineralClass, hazardous?: boolean): MeshStandardMaterial;
  dispose(): void;
}

export interface CelestialMeshCatalogOptions {
  preset?: MeshQualityPreset;
  unitRadius?: number;
  saturnRingInnerRatio?: number;
  saturnRingOuterRatio?: number;
}

export interface CelestialMeshCatalogStats {
  readonly preset: MeshQualityPreset;
  readonly geometryCount: number;
  readonly totalTriangles: number;
  readonly trianglesByBody: Readonly<Record<CelestialSegmentTarget, number>>;
}

export interface CelestialMeshCatalog {
  readonly preset: MeshQualityPreset;
  readonly stats: CelestialMeshCatalogStats;
  getBodyGeometry(bodyId: CelestialBodyMeshId): SphereGeometry;
  getSaturnRingGeometry(): RingGeometry;
  getSkyDomeGeometry(): SphereGeometry;
  dispose(): void;
}

/** Counts triangles in an indexed or non-indexed BufferGeometry. */
export function countGeometryTriangles(geo: BufferGeometry): number {
  if (geo.index) {
    return Math.floor(geo.index.count / 3);
  }
  const pos = geo.getAttribute('position');
  if (!pos) return 0;
  return Math.floor(pos.count / 3);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Deterministic 32-bit PRNG (Mulberry32) for reproducible procedural shapes. */
function createSeededRng(seed: number): () => number {
  let state = (Math.floor(Number.isFinite(seed) ? seed : 0) >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

interface CraterSpec {
  cx: number;
  cy: number;
  cz: number;
  angularRadius: number;
  depth: number;
}

/**
 * Generates a smooth, deterministic, watertight polygonal asteroid geometry.
 * Deformation depends strictly on normalized direction (nx, ny, nz) and seed,
 * guaranteeing coincident vertices across faces receive identical displacement.
 */
export function createOrganicAsteroidGeometry(
  options: AsteroidGeometryOptions = {},
): BufferGeometry {
  const preset: MeshQualityPreset = resolvePreset(options.preset);
  const defaultDetail = preset === 'low' ? 1 : preset === 'high' ? 3 : 2;
  const rawDetail =
    typeof options.detail === 'number' && Number.isFinite(options.detail)
      ? Math.round(options.detail)
      : defaultDetail;
  const detail = clamp(rawDetail, 1, 3);

  const radius =
    typeof options.radius === 'number' && Number.isFinite(options.radius) && options.radius > 0
      ? options.radius
      : 1;
  const irregularity =
    typeof options.irregularity === 'number' && Number.isFinite(options.irregularity)
      ? clamp(options.irregularity, 0, 0.45)
      : 0.24;
  const seed = typeof options.seed === 'number' && Number.isFinite(options.seed) ? options.seed : 0;

  const rng = createSeededRng(seed);

  // Triaxial ellipsoid proportions
  const sx = 1 + (rng() - 0.5) * 0.42 * (irregularity / 0.24);
  const sy = 1 + (rng() - 0.5) * 0.36 * (irregularity / 0.24);
  const sz = 1 + (rng() - 0.5) * 0.42 * (irregularity / 0.24);

  // Phase offsets for 3 smooth harmonic octaves
  const p1x = rng() * Math.PI * 2;
  const p1y = rng() * Math.PI * 2;
  const p1z = rng() * Math.PI * 2;
  const p2x = rng() * Math.PI * 2;
  const p2y = rng() * Math.PI * 2;
  const p2z = rng() * Math.PI * 2;
  const p3x = rng() * Math.PI * 2;
  const p3y = rng() * Math.PI * 2;

  // 3 gentle smooth crater dimples on the unit sphere
  const craters: CraterSpec[] = [];
  for (let i = 0; i < 3; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const sinTheta = Math.sqrt(Math.max(0, 1 - u * u));
    craters.push({
      cx: sinTheta * Math.cos(phi),
      cy: u,
      cz: sinTheta * Math.sin(phi),
      angularRadius: 0.35 + rng() * 0.28,
      depth: (0.06 + rng() * 0.06) * (irregularity / 0.24),
    });
  }

  const geo = new IcosahedronGeometry(radius, detail);
  const posAttr = geo.getAttribute('position');
  const count = posAttr.count;

  for (let i = 0; i < count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const len = Math.hypot(vx, vy, vz);
    if (len <= 1e-8) continue;

    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;

    // Octave 1 (broad organic lobes)
    const oct1 =
      Math.sin(nx * 2.1 + p1x) * Math.cos(ny * 1.9 + p1y) +
      0.7 * Math.sin(nz * 2.3 + p1z);

    // Octave 2 (medium ridges)
    const oct2 =
      0.5 * Math.sin(nx * 3.7 + ny * 2.9 + p2x) +
      0.45 * Math.cos(ny * 3.4 - nz * 3.1 + p2y) +
      0.4 * Math.sin(nz * 3.8 + nx * 2.6 + p2z);

    // Octave 3 (subtle surface undulation)
    const oct3 =
      0.25 * Math.sin(nx * 5.2 + nz * 4.7 + p3x) * Math.cos(ny * 4.9 + p3y);

    const harmonic = (oct1 * 0.55 + oct2 * 0.32 + oct3 * 0.13) * irregularity * 0.42;

    // Smooth crater dimples (cosine bell falloff, no sharp edges)
    let craterOffset = 0;
    for (let c = 0; c < craters.length; c++) {
      const crater = craters[c];
      const dot = clamp(nx * crater.cx + ny * crater.cy + nz * crater.cz, -1, 1);
      const ang = Math.acos(dot);
      if (ang < crater.angularRadius) {
        const t = ang / crater.angularRadius;
        const bowl = 0.5 * (1 + Math.cos(Math.PI * t));
        craterOffset -= crater.depth * bowl * bowl;
      }
    }

    const radialScale = clamp(1 + harmonic + craterOffset, 0.55, 1.45);

    const dx = nx * sx * radius * radialScale;
    const dy = ny * sy * radius * radialScale;
    const dz = nz * sz * radius * radialScale;

    posAttr.setXYZ(i, dx, dy, dz);
  }

  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();

  return geo;
}

const MINERAL_MATERIAL_DEFAULTS: Record<
  AsteroidMineralClass,
  { color: number; roughness: number; metalness: number }
> = {
  silicate: { color: 0xb9aa96, roughness: 0.86, metalness: 0.12 },
  metallic: { color: 0x9aa4b2, roughness: 0.48, metalness: 0.68 },
  carbon: { color: 0x5c5854, roughness: 0.94, metalness: 0.06 },
};

const MINERAL_CLASSES: readonly AsteroidMineralClass[] = ['silicate', 'metallic', 'carbon'];

function createAsteroidMaterial(
  mineral: AsteroidMineralClass,
  hazardous: boolean,
  textureSet?: PbrTextureSet,
  normalScale = 0.85,
): MeshStandardMaterial {
  const spec = MINERAL_MATERIAL_DEFAULTS[mineral];
  const baseColor = new Color(spec.color);
  if (hazardous) {
    baseColor.lerp(new Color(0xd96b43), 0.32);
  }

  const material = new MeshStandardMaterial({
    color: baseColor,
    roughness: spec.roughness,
    metalness: spec.metalness,
    flatShading: false,
    emissive: hazardous ? new Color(0x4d140a) : new Color(0x000000),
    emissiveIntensity: hazardous ? 0.35 : 0,
  });

  if (textureSet) {
    applyPbrTextureSetToMaterial(material, textureSet, normalScale);
  }

  return material;
}

/**
 * Creates a reusable pool of seeded organic asteroid geometries and smooth PBR materials.
 */
export function createAsteroidVariantBank(
  options: AsteroidBankOptions = {},
): AsteroidVariantBank {
  const preset: MeshQualityPreset = resolvePreset(options.preset);
  const variantCount =
    typeof options.variantCount === 'number' && Number.isFinite(options.variantCount)
      ? clamp(Math.round(options.variantCount), 1, 16)
      : 5;
  const radius =
    typeof options.radius === 'number' && Number.isFinite(options.radius) && options.radius > 0
      ? options.radius
      : 1;
  const baseSeed =
    typeof options.baseSeed === 'number' && Number.isFinite(options.baseSeed)
      ? Math.floor(options.baseSeed)
      : 101;
  const normalScale =
    typeof options.normalScale === 'number' && Number.isFinite(options.normalScale)
      ? options.normalScale
      : 0.85;

  const variants: BufferGeometry[] = [];
  const trianglesPerVariant: number[] = [];
  let totalTriangles = 0;

  for (let i = 0; i < variantCount; i++) {
    const geo = createOrganicAsteroidGeometry({
      radius,
      preset,
      seed: baseSeed + i * 7919,
      irregularity: options.irregularity,
    });
    variants.push(geo);
    const tris = countGeometryTriangles(geo);
    trianglesPerVariant.push(tris);
    totalTriangles += tris;
  }

  const materials = new Map<string, MeshStandardMaterial>();
  const allMaterials: Material[] = [];

  for (const mineral of MINERAL_CLASSES) {
    const tex = options.textures?.[mineral];
    for (const hazardous of [false, true]) {
      const mat = createAsteroidMaterial(mineral, hazardous, tex, normalScale);
      materials.set(`${mineral}:${hazardous ? 'haz' : 'std'}`, mat);
      allMaterials.push(mat);
    }
  }

  let disposed = false;

  return {
    preset,
    stats: {
      preset,
      variantCount: variants.length,
      materialCount: allMaterials.length,
      trianglesPerVariant,
      totalTriangles,
    },
    pickGeometry(seedOrIndex: number | string): BufferGeometry {
      let idx = 0;
      if (typeof seedOrIndex === 'number') {
        if (Number.isFinite(seedOrIndex)) {
          idx = ((Math.floor(seedOrIndex) % variants.length) + variants.length) % variants.length;
        }
      } else if (typeof seedOrIndex === 'string') {
        idx = hashString(seedOrIndex) % variants.length;
      }
      return variants[idx];
    },
    getMaterial(mineral: AsteroidMineralClass, hazardous = false): MeshStandardMaterial {
      const key = `${mineral}:${hazardous ? 'haz' : 'std'}`;
      return materials.get(key) ?? (allMaterials[0] as MeshStandardMaterial);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const geo of variants) {
        geo.dispose();
      }
      for (const mat of allMaterials) {
        mat.dispose();
      }
    },
  };
}

/**
 * Creates a balanced-segment SphereGeometry for a celestial body or sky dome.
 */
export function createPlanetSphereGeometry(
  bodyId: CelestialBodyMeshId | 'skyDome',
  radius = 1,
  preset: MeshQualityPreset = 'balanced',
): SphereGeometry {
  const safeRadius =
    typeof radius === 'number' && Number.isFinite(radius) && radius > 0 ? radius : 1;
  const budget = CELESTIAL_SEGMENT_BUDGET[bodyId][resolvePreset(preset)];
  return new SphereGeometry(safeRadius, budget.widthSegments, budget.heightSegments);
}

/**
 * Creates a planetary ring geometry (e.g. Saturn) with radial UVs [0..1] from inner to outer radius.
 */
export function createPlanetaryRingGeometry(
  innerRadius: number,
  outerRadius: number,
  preset: MeshQualityPreset = 'balanced',
): RingGeometry {
  const safeInner =
    typeof innerRadius === 'number' && Number.isFinite(innerRadius) && innerRadius > 0
      ? innerRadius
      : 1.2;
  const rawOuter =
    typeof outerRadius === 'number' && Number.isFinite(outerRadius) ? outerRadius : safeInner + 1;
  const safeOuter = Math.max(safeInner + 0.01, rawOuter);

  const budget = CELESTIAL_SEGMENT_BUDGET.saturnRing[resolvePreset(preset)];
  const geo = new RingGeometry(safeInner, safeOuter, budget.widthSegments, budget.heightSegments);

  const posAttr = geo.getAttribute('position');
  const uvArray = new Float32Array(posAttr.count * 2);
  const span = safeOuter - safeInner;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const r = Math.hypot(x, y);
    const radialU = clamp((r - safeInner) / span, 0, 1);
    const angle = Math.atan2(y, x);
    const angularV = (angle + Math.PI) / (2 * Math.PI);

    uvArray[i * 2] = radialU;
    uvArray[i * 2 + 1] = angularV;
  }

  geo.setAttribute('uv', new Float32BufferAttribute(uvArray, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  return geo;
}

/**
 * Creates a Uranus ring geometry with radial UVs [0..1] from inner to outer radius.
 */
export function createUranusRingGeometry(
  innerRadius: number,
  outerRadius: number,
  preset: MeshQualityPreset = 'balanced',
): RingGeometry {
  return createPlanetaryRingGeometry(innerRadius, outerRadius, resolvePreset(preset));
}

/**
 * Builds a shared catalog of balanced-segment sphere and ring geometries for the solar system.
 */
export function createCelestialMeshCatalog(
  options: CelestialMeshCatalogOptions = {},
): CelestialMeshCatalog {
  const preset: MeshQualityPreset = resolvePreset(options.preset);
  const unitRadius =
    typeof options.unitRadius === 'number' && Number.isFinite(options.unitRadius) && options.unitRadius > 0
      ? options.unitRadius
      : 1;
  const innerRatio =
    typeof options.saturnRingInnerRatio === 'number' &&
    Number.isFinite(options.saturnRingInnerRatio) &&
    options.saturnRingInnerRatio > 0
      ? options.saturnRingInnerRatio
      : 1.35;
  const outerRatio =
    typeof options.saturnRingOuterRatio === 'number' &&
    Number.isFinite(options.saturnRingOuterRatio)
      ? Math.max(innerRatio + 0.05, options.saturnRingOuterRatio)
      : 2.35;

  const bodies = new Map<CelestialBodyMeshId, SphereGeometry>();
  const trianglesByBody = {} as Record<CelestialSegmentTarget, number>;
  let totalTriangles = 0;

  for (const bodyId of ALL_BODY_IDS) {
    const geo = createPlanetSphereGeometry(bodyId, unitRadius, preset);
    bodies.set(bodyId, geo);
    const tris = countGeometryTriangles(geo);
    trianglesByBody[bodyId] = tris;
    totalTriangles += tris;
  }

  const saturnRing = createPlanetaryRingGeometry(
    unitRadius * innerRatio,
    unitRadius * outerRatio,
    preset,
  );
  trianglesByBody.saturnRing = countGeometryTriangles(saturnRing);
  totalTriangles += trianglesByBody.saturnRing;

  const skyDome = createPlanetSphereGeometry('skyDome', unitRadius, preset);
  trianglesByBody.skyDome = countGeometryTriangles(skyDome);
  totalTriangles += trianglesByBody.skyDome;

  let disposed = false;

  return {
    preset,
    stats: {
      preset,
      geometryCount: ALL_BODY_IDS.length + 2,
      totalTriangles,
      trianglesByBody,
    },
    getBodyGeometry(bodyId: CelestialBodyMeshId): SphereGeometry {
      return bodies.get(bodyId)!;
    },
    getSaturnRingGeometry(): RingGeometry {
      return saturnRing;
    },
    getSkyDomeGeometry(): SphereGeometry {
      return skyDome;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const geo of bodies.values()) {
        geo.dispose();
      }
      saturnRing.dispose();
      skyDome.dispose();
    },
  };
}
