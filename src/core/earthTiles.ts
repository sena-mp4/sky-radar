/**
 * Pure spherical/Web-Mercator slippy tile math, Terrarium elevation decoding,
 * altitude-to-zoom LOD selection, bounded LRU eviction tracking, and smooth
 * atmospheric-dive blend curves (zero Three.js or DOM imports).
 */

import { EARTH_RADIUS_KM, clamp, normalizeVec3, smoothstep, type Vec3D } from './universeScale';

export const EOX_CLOUDLESS_URL_TEMPLATE =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg';

export const AWS_TERRARIUM_URL_TEMPLATE =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const EARTH_TILE_MIN_ZOOM = 2;
export const EARTH_TILE_MAX_ZOOM = 10;
export const EARTH_TILE_BUDGET_DESKTOP = 44;
export const EARTH_TILE_BUDGET_MOBILE = 28;
export const EARTH_TILE_CACHE_CAPACITY_DESKTOP = 96;
export const EARTH_TILE_CACHE_CAPACITY_MOBILE = 60;

/**
 * Polar-safe non-z-fighting radial shell separation around Earth:
 *  - Base opaque sphere covers ±90° (including ±85.05°..±90° polar caps) & occludes stars/nebulae.
 *  - High-res EOxCloudless + Terrarium patches sit cleanly proud at 1.0018.
 *  - Soft animated cloud deck sits at 1.014, Fresnel atmosphere rim at 1.038.
 */
export const EARTH_BASE_RADIUS_SCALE = 1.0;
export const EARTH_TILE_RADIUS_SCALE = 1.0018;
export const EARTH_CLOUD_RADIUS_SCALE = 1.014;
export const EARTH_ATMO_RADIUS_SCALE = 1.038;

const MAX_MERCATOR_LAT_DEG = 85.0511287798066;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export interface TileCoord {
  readonly z: number;
  readonly x: number;
  readonly y: number;
}

export interface TileLatLonBounds {
  readonly northDeg: number;
  readonly southDeg: number;
  readonly westDeg: number;
  readonly eastDeg: number;
}

export interface AtmosphericDiveMix {
  /** 0 = pure SolarLayer globe, 1 = full high-res EOxCloudless + Terrarium relief globe. */
  readonly detailMix: number;
  /** Vertical exaggeration factor applied to Terrarium meters in the vertex shader. */
  readonly elevationScale: number;
  /** Soft cloud deck visibility (fades smoothly out below ~60 km altitude). */
  readonly cloudOpacity: number;
  /** Micro-glyph cell scaling factor during deep atmospheric dive. */
  readonly cellScale: number;
}

export function tileKey(z: number, x: number, y: number): string {
  return `${z}/${x}/${y}`;
}

export function getEoxTileUrl(z: number, x: number, y: number): string {
  const n = 1 << z;
  const wrappedX = ((x % n) + n) % n;
  const clampedY = Math.max(0, Math.min(n - 1, y));
  // EOx WMTS GoogleMapsCompatible expects {z}/{y}/{x}
  return EOX_CLOUDLESS_URL_TEMPLATE
    .replace('{z}', String(z))
    .replace('{y}', String(clampedY))
    .replace('{x}', String(wrappedX));
}

export function getTerrariumTileUrl(z: number, x: number, y: number): string {
  const n = 1 << z;
  const wrappedX = ((x % n) + n) % n;
  const clampedY = Math.max(0, Math.min(n - 1, y));
  // AWS Terrarium expects {z}/{x}/{y}
  return AWS_TERRARIUM_URL_TEMPLATE
    .replace('{z}', String(z))
    .replace('{x}', String(wrappedX))
    .replace('{y}', String(clampedY));
}

/**
 * Decodes AWS Mapzen Terrarium RGB elevation pixel to meters above sea level:
 *   elevation_m = (R * 256 + G + B / 256) - 32768
 */
export function decodeTerrariumElevationMeters(r: number, g: number, b: number): number {
  const cr = clamp(r, 0, 255);
  const cg = clamp(g, 0, 255);
  const cb = clamp(b, 0, 255);
  return cr * 256 + cg + cb / 256 - 32768;
}

/** Converts geodetic lat/lon (degrees) to Web-Mercator slippy tile coordinates. */
export function latLonToTile(latDeg: number, lonDeg: number, zoom: number): TileCoord {
  const z = Math.max(0, Math.min(20, Math.floor(zoom)));
  const n = 1 << z;
  const latClamped = clamp(latDeg, -MAX_MERCATOR_LAT_DEG, MAX_MERCATOR_LAT_DEG);
  const latRad = latClamped * DEG2RAD;
  const lonWrapped = ((((lonDeg + 180) % 360) + 360) % 360) - 180;

  const x = Math.floor(((lonWrapped + 180) / 360) * n);
  const mercY = Math.log(Math.tan(Math.PI / 4 + latRad / 2));
  const y = Math.floor(((1 - mercY / Math.PI) / 2) * n);

  return {
    z,
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

/** Converts Web-Mercator tile (z, x, y) to its north/south/west/east bounds in degrees. */
export function tileToLatLonBounds(z: number, x: number, y: number): TileLatLonBounds {
  const n = 1 << Math.max(0, Math.floor(z));
  const westDeg = (x / n) * 360 - 180;
  const eastDeg = ((x + 1) / n) * 360 - 180;

  const northMerc = Math.PI * (1 - (2 * y) / n);
  const southMerc = Math.PI * (1 - (2 * (y + 1)) / n);
  const northDeg = Math.atan(Math.sinh(northMerc)) * RAD2DEG;
  const southDeg = Math.atan(Math.sinh(southMerc)) * RAD2DEG;

  return { northDeg, southDeg, westDeg, eastDeg };
}

export function parentTileCoord(tile: TileCoord): TileCoord | null {
  if (tile.z <= 0) return null;
  return {
    z: tile.z - 1,
    x: tile.x >> 1,
    y: tile.y >> 1,
  };
}

/**
 * Converts geodetic (latDeg, lonDeg) to Three.js SphereGeometry local unit direction.
 * Matches equirectangular textures where lon=0° sits at (-1,0,0)? Wait:
 * Three.js SphereGeometry uses:
 *   x = -cos(phi) * sin(theta), y = cos(theta), z = sin(phi) * sin(theta)
 * where phi = u * 2*PI (lon = u*360 - 180) and theta = (1-v) * PI (lat = 90 - theta*180/PI).
 * Simplifying:
 *   cos(phi) = -cos(lon), sin(phi) = -sin(lon)
 *   x =  cos(lat) * cos(lon)
 *   y =  sin(lat)
 *   z = -cos(lat) * sin(lon)
 */
export function latLonToSphereUnitVec(latDeg: number, lonDeg: number): Vec3D {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: -cosLat * Math.sin(lon),
  };
}

export function sphereUnitVecToLatLon(dir: Vec3D): { latDeg: number; lonDeg: number } {
  const u = normalizeVec3(dir, { x: 1, y: 0, z: 0 });
  const latDeg = Math.asin(clamp(u.y, -1, 1)) * RAD2DEG;
  const lonDeg = Math.atan2(-u.z, u.x) * RAD2DEG;
  return { latDeg, lonDeg };
}

/**
 * Maps camera altitude above Earth's surface (km) to target Web-Mercator zoom level
 * from z=2 (full orbital overview) down to z=10 (crisp upper-atmosphere ridges).
 */
export function altitudeToTileZoom(altitudeKm: number): number {
  const alt = Math.max(1, Number.isFinite(altitudeKm) ? altitudeKm : EARTH_RADIUS_KM);
  if (alt > 11_000) return 2;
  if (alt > 5_200) return 3;
  if (alt > 2_400) return 4;
  if (alt > 1_100) return 5;
  if (alt > 480) return 6;
  if (alt > 210) return 7;
  if (alt > 95) return 8;
  if (alt > 42) return 9;
  return EARTH_TILE_MAX_ZOOM;
}

/**
 * Computes smooth [0..1] blend weights for the Earth atmospheric dive:
 *  - crossfades smoothly from SolarLayer base sphere into high-res tiles below ~24,000 km
 *  - exaggerates mountain relief dramatically from orbit (~10x) then tames safely below 80 km
 *    so Everest never clips the camera near 18 km min altitude
 *  - fades the soft cloud deck cleanly below ~60 km altitude
 */
export function computeAtmosphericDiveMix(altitudeKm: number): AtmosphericDiveMix {
  const alt = Math.max(0, Number.isFinite(altitudeKm) ? altitudeKm : 30_000);
  const detailMix = 1 - smoothstep(10_000, 26_000, alt);
  const lowAltTame = smoothstep(18, 120, alt);
  const orbitRelief = 1 - smoothstep(600, 14_000, alt);
  const elevationScale = 1.35 + lowAltTame * (4.2 + orbitRelief * 5.8);
  const cloudOpacity = smoothstep(50, 190, alt);
  const cellScale = 0.86 + 0.14 * smoothstep(30, 800, alt);

  return { detailMix, elevationScale, cloudOpacity, cellScale };
}

function tileAngularCenterAndRadius(tile: TileCoord): { center: Vec3D; radiusRad: number } {
  const b = tileToLatLonBounds(tile.z, tile.x, tile.y);
  const midLat = (b.northDeg + b.southDeg) * 0.5;
  const midLon = (b.westDeg + b.eastDeg) * 0.5;
  const center = latLonToSphereUnitVec(midLat, midLon);
  const corner = latLonToSphereUnitVec(b.northDeg, b.westDeg);
  const dot = clamp(
    center.x * corner.x + center.y * corner.y + center.z * corner.z,
    -1,
    1,
  );
  return { center, radiusRad: Math.acos(dot) };
}

/**
 * Selects visible Earth slippy tiles ordered by quadtree priority within the horizon cone
 * and strictly bounded by `maxTiles` (`<= 44` desktop / `<= 28` mobile).
 */
export function selectVisibleEarthTiles(
  cameraLocalDir: Vec3D,
  altitudeKm: number,
  maxTiles = EARTH_TILE_BUDGET_DESKTOP,
): TileCoord[] {
  const budget = Math.max(4, Math.min(EARTH_TILE_BUDGET_DESKTOP, Math.floor(maxTiles)));
  const targetZoom = altitudeToTileZoom(altitudeKm);
  const camDir = normalizeVec3(cameraLocalDir, { x: 1, y: 0, z: 0 });
  const alt = Math.max(1, Number.isFinite(altitudeKm) ? altitudeKm : EARTH_RADIUS_KM);

  // Horizon cap half-angle + small margin so limb never shows gaps
  const horizonAngleRad = Math.acos(clamp(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + alt), 0.05, 1)) + 0.24;

  // Start with full z=2 root ring (16 tiles) so the globe always has complete fallback coverage
  const active: Array<{ tile: TileCoord; score: number }> = [];
  const rootN = 1 << EARTH_TILE_MIN_ZOOM;
  for (let y = 0; y < rootN; y++) {
    for (let x = 0; x < rootN; x++) {
      const tile: TileCoord = { z: EARTH_TILE_MIN_ZOOM, x, y };
      const { center, radiusRad } = tileAngularCenterAndRadius(tile);
      const ang = Math.acos(clamp(center.x * camDir.x + center.y * camDir.y + center.z * camDir.z, -1, 1));
      if (ang <= horizonAngleRad + radiusRad) {
        const score = radiusRad / Math.max(0.06, ang + 0.08);
        active.push({ tile, score });
      }
    }
  }

  // Fallback if camera math produced zero root tiles
  if (active.length === 0) {
    const center = sphereUnitVecToLatLon(camDir);
    active.push({ tile: latLonToTile(center.latDeg, center.lonDeg, EARTH_TILE_MIN_ZOOM), score: 1 });
  }

  // Iteratively split the highest-priority visible tile whose zoom < targetZoom
  // and whose angular footprint warrants higher resolution, keeping active count <= budget.
  let safety = 0;
  while (safety++ < 64 && active.length + 3 <= budget) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < active.length; i++) {
      const entry = active[i];
      if (entry.tile.z >= targetZoom) continue;
      const { center, radiusRad } = tileAngularCenterAndRadius(entry.tile);
      const ang = Math.acos(clamp(center.x * camDir.x + center.y * camDir.y + center.z * camDir.z, -1, 1));
      if (ang > horizonAngleRad + radiusRad * 0.65) continue;
      // Favor tiles directly under camera with generous angular screen coverage
      const splitScore = Math.pow(0.5, entry.tile.z - 2) / Math.max(0.04, ang + 0.05);
      if (splitScore > bestScore) {
        bestScore = splitScore;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;

    const parent = active[bestIdx].tile;
    const children: TileCoord[] = [
      { z: parent.z + 1, x: parent.x * 2, y: parent.y * 2 },
      { z: parent.z + 1, x: parent.x * 2 + 1, y: parent.y * 2 },
      { z: parent.z + 1, x: parent.x * 2, y: parent.y * 2 + 1 },
      { z: parent.z + 1, x: parent.x * 2 + 1, y: parent.y * 2 + 1 },
    ];
    const keptChildren = children
      .map((child) => {
        const { center, radiusRad } = tileAngularCenterAndRadius(child);
        const ang = Math.acos(clamp(center.x * camDir.x + center.y * camDir.y + center.z * camDir.z, -1, 1));
        return { tile: child, ang, radiusRad, score: radiusRad / Math.max(0.05, ang + 0.06) };
      })
      .filter((c) => c.ang <= horizonAngleRad + c.radiusRad * 0.85);

    if (keptChildren.length === 0) break;
    active.splice(bestIdx, 1, ...keptChildren.map((c) => ({ tile: c.tile, score: c.score })));
  }

  active.sort((a, b) => a.tile.z - b.tile.z || b.score - a.score);
  return active.slice(0, budget).map((a) => a.tile);
}

/**
 * Pure bounded LRU cache tracker with deterministic eviction callback so GPU
 * resources (textures/geometries) can be `.dispose()`d deterministically.
 */
export class EarthTileLruCache<T> {
  private readonly capacity: number;
  private readonly map = new Map<string, T>();
  private readonly onEvict?: (key: string, value: T) => void;

  constructor(capacity: number, onEvict?: (key: string, value: T) => void) {
    this.capacity = Math.max(4, Math.floor(capacity));
    this.onEvict = onEvict;
  }

  public get size(): number {
    return this.map.size;
  }

  public has(key: string): boolean {
    return this.map.has(key);
  }

  public get(key: string): T | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  public set(key: string, value: T, protectedKeys?: ReadonlySet<string>): string[] {
    if (this.map.has(key)) {
      this.map.delete(key);
      this.map.set(key, value);
      return [];
    }
    this.map.set(key, value);
    const evicted: string[] = [];

    if (this.map.size > this.capacity) {
      for (const candidateKey of Array.from(this.map.keys())) {
        if (this.map.size <= this.capacity) break;
        if (candidateKey === key) continue;
        if (protectedKeys?.has(candidateKey)) continue;
        const oldVal = this.map.get(candidateKey)!;
        this.map.delete(candidateKey);
        evicted.push(candidateKey);
        this.onEvict?.(candidateKey, oldVal);
      }
      // If everything was protected, still obey capacity strictly by evicting oldest
      if (this.map.size > this.capacity) {
        for (const candidateKey of Array.from(this.map.keys())) {
          if (this.map.size <= this.capacity) break;
          if (candidateKey === key) continue;
          const oldVal = this.map.get(candidateKey)!;
          this.map.delete(candidateKey);
          evicted.push(candidateKey);
          this.onEvict?.(candidateKey, oldVal);
        }
      }
    }

    return evicted;
  }

  public values(): IterableIterator<T> {
    return this.map.values();
  }

  public clear(): void {
    const entries = Array.from(this.map.entries());
    this.map.clear();
    for (const [k, v] of entries) {
      this.onEvict?.(k, v);
    }
  }
}
