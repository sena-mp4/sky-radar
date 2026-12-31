import { describe, expect, it } from 'vitest';
import {
  EARTH_ATMO_RADIUS_SCALE,
  EARTH_BASE_RADIUS_SCALE,
  EARTH_CLOUD_RADIUS_SCALE,
  EARTH_TILE_BUDGET_DESKTOP,
  EARTH_TILE_BUDGET_MOBILE,
  EARTH_TILE_MAX_ZOOM,
  EARTH_TILE_RADIUS_SCALE,
  EarthTileLruCache,
  altitudeToTileZoom,
  computeAtmosphericDiveMix,
  decodeTerrariumElevationMeters,
  getEoxTileUrl,
  getTerrariumTileUrl,
  latLonToSphereUnitVec,
  latLonToTile,
  parentTileCoord,
  selectVisibleEarthTiles,
  sphereUnitVecToLatLon,
  tileToLatLonBounds,
} from '../src/core/earthTiles';

describe('earthTiles pure math', () => {
  it('decodes AWS Terrarium RGB pixels accurately to meters', () => {
    // Sea level: 32768 = 128 * 256 + 0 + 0
    expect(decodeTerrariumElevationMeters(128, 0, 0)).toBeCloseTo(0, 4);
    // ~8848.5 m (Mt. Everest): 32768 + 8848.5 = 41616.5 = 162 * 256 + 144 + 128/256
    expect(decodeTerrariumElevationMeters(162, 144, 128)).toBeCloseTo(8848.5, 3);
    // Dead Sea negative elevation: 32768 - 430 = 32338 = 126 * 256 + 82 + 0
    expect(decodeTerrariumElevationMeters(126, 82, 0)).toBeCloseTo(-430, 3);
  });

  it('builds valid EOxCloudless ({z}/{y}/{x}) and AWS Terrarium ({z}/{x}/{y}) URLs', () => {
    const eox = getEoxTileUrl(5, 11, 18);
    expect(eox).toContain('tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857');
    expect(eox).toMatch(/\/5\/18\/11\.jpg$/);

    const elev = getTerrariumTileUrl(5, 11, 18);
    expect(elev).toContain('s3.amazonaws.com/elevation-tiles-prod/terrarium');
    expect(elev).toMatch(/\/5\/11\/18\.png$/);
  });

  it('round-trips slippy Web-Mercator tile bounds and unit-sphere lat/lon mapping', () => {
    const saoPaulo = latLonToTile(-23.55, -46.63, 6);
    const bounds = tileToLatLonBounds(saoPaulo.z, saoPaulo.x, saoPaulo.y);
    expect(bounds.northDeg).toBeGreaterThan(-23.55);
    expect(bounds.southDeg).toBeLessThanOrEqual(-23.55);
    expect(bounds.westDeg).toBeLessThanOrEqual(-46.63);
    expect(bounds.eastDeg).toBeGreaterThan(-46.63);

    const parent = parentTileCoord(saoPaulo);
    expect(parent).toEqual({
      z: 5,
      x: saoPaulo.x >> 1,
      y: saoPaulo.y >> 1,
    });
    expect(parentTileCoord({ z: 0, x: 0, y: 0 })).toBeNull();

    // Verify sphere mapping aligns with Three.js SphereGeometry equirectangular frame
    const p0 = latLonToSphereUnitVec(0, 0);
    expect(p0.x).toBeCloseTo(1, 5);
    expect(p0.y).toBeCloseTo(0, 5);
    expect(p0.z).toBeCloseTo(0, 5);

    const pEast = latLonToSphereUnitVec(0, 90);
    expect(pEast.x).toBeCloseTo(0, 5);
    expect(pEast.z).toBeCloseTo(-1, 5);

    const back = sphereUnitVecToLatLon(latLonToSphereUnitVec(-22.9, -43.17));
    expect(back.latDeg).toBeCloseTo(-22.9, 4);
    expect(back.lonDeg).toBeCloseTo(-43.17, 4);
  });

  it('scales zoom monotonically and bounds visible tiles strictly for desktop and mobile', () => {
    expect(altitudeToTileZoom(20_000)).toBe(2);
    expect(altitudeToTileZoom(3_000)).toBeGreaterThan(2);
    expect(altitudeToTileZoom(25)).toBe(EARTH_TILE_MAX_ZOOM);

    const camDir = latLonToSphereUnitVec(27.988, 86.925); // Himalayas
    const desktopTiles = selectVisibleEarthTiles(camDir, 45, EARTH_TILE_BUDGET_DESKTOP);
    const mobileTiles = selectVisibleEarthTiles(camDir, 45, EARTH_TILE_BUDGET_MOBILE);

    expect(desktopTiles.length).toBeGreaterThan(0);
    expect(desktopTiles.length).toBeLessThanOrEqual(EARTH_TILE_BUDGET_DESKTOP);
    expect(mobileTiles.length).toBeGreaterThan(0);
    expect(mobileTiles.length).toBeLessThanOrEqual(EARTH_TILE_BUDGET_MOBILE);
    expect(Math.max(...desktopTiles.map((t) => t.z))).toBeGreaterThan(2);
  });

  it('evicts oldest unprotected entries in EarthTileLruCache and invokes dispose hook', () => {
    const evicted: string[] = [];
    const cache = new EarthTileLruCache<number>(4, (k) => evicted.push(k));

    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    cache.set('d', 4);
    // Touch 'a' so 'b' becomes LRU
    expect(cache.get('a')).toBe(1);

    cache.set('e', 5, new Set(['b']));
    expect(cache.size).toBe(4);
    expect(evicted).toEqual(['c']);
    expect(cache.has('b')).toBe(true);

    cache.clear();
    expect(cache.size).toBe(0);
    expect(evicted).toHaveLength(5);
  });

  it('computes smooth atmospheric dive weights that fade clouds below 60 km and tame extreme relief', () => {
    const far = computeAtmosphericDiveMix(40_000);
    const mid = computeAtmosphericDiveMix(1_500);
    const near = computeAtmosphericDiveMix(22);

    expect(far.detailMix).toBe(0);
    expect(far.cloudOpacity).toBe(1);

    expect(mid.detailMix).toBe(1);
    expect(mid.cloudOpacity).toBe(1);
    expect(mid.elevationScale).toBeGreaterThan(4.0);

    expect(near.detailMix).toBe(1);
    expect(near.cloudOpacity).toBe(0);
    // Safe low-altitude relief avoids Everest clipping at 18 km min altitude
    expect(near.elevationScale).toBeLessThan(2.5);
    expect(near.cellScale).toBeLessThanOrEqual(1.0);
  });

  it('enforces strictly ordered polar-safe non-z-fighting Earth radial shells', () => {
    expect(EARTH_BASE_RADIUS_SCALE).toBe(1.0);
    expect(EARTH_TILE_RADIUS_SCALE).toBeGreaterThan(EARTH_BASE_RADIUS_SCALE);
    expect(EARTH_CLOUD_RADIUS_SCALE).toBeGreaterThan(EARTH_TILE_RADIUS_SCALE);
    expect(EARTH_ATMO_RADIUS_SCALE).toBeGreaterThan(EARTH_CLOUD_RADIUS_SCALE);
  });
});
