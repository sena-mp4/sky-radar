/**
 * High-Fidelity Atmospheric-Dive Earth Layer (Spherical Quadtree Tile Patch Globe).
 * Uses `src/core/earthTiles.ts` to stream EOxCloudless s2cloudless-2024 imagery paired
 * with AWS Terrarium 3D-relief elevation tiles inside a bounded LRU cache with strict
 * `.dispose()` cleanup, parent-tile fallback while children load, and graceful offline
 * fallback to local Earth textures.
 *
 * Synchronized directly with Earth's Floating Origin position, axial spin, and tilt.
 * Renders natively on the unified zero-box nocturnal Earth ASCII palette.
 */

import * as THREE from 'three';
import type { CelestialRegistry } from '../../core/celestialRegistry';
import {
  EARTH_TILE_BUDGET_DESKTOP,
  EARTH_TILE_BUDGET_MOBILE,
  EARTH_TILE_CACHE_CAPACITY_DESKTOP,
  EARTH_TILE_CACHE_CAPACITY_MOBILE,
  EARTH_TILE_RADIUS_SCALE,
  EarthTileLruCache,
  computeAtmosphericDiveMix,
  getEoxTileUrl,
  getTerrariumTileUrl,
  latLonToSphereUnitVec,
  parentTileCoord,
  selectVisibleEarthTiles,
  tileKey,
  tileToLatLonBounds,
  type TileCoord,
} from '../../core/earthTiles';
import { EARTH_AXIAL_TILT_RAD, getEarthRotationYRad } from '../../core/orbitalPropagation';
import type { AppPreferences, LayerPreferences, VisualPreset } from '../../core/preferences';
import { EARTH_RADIUS_KM, worldToCameraRelative } from '../../core/universeScale';
import { isSphereInViewCone } from '../../core/viewCone';
import { getPresetAsciiTuning } from '../ascii/asciiSurfaceMaterial';
import {
  createEarthTileMaterial,
  type EarthTileMaterialHandle,
} from '../ascii/earthAsciiMaterial';
import {
  createGlyphAtlas,
  getResponsiveCellSizeCss,
  type GlyphAtlasHandle,
} from '../ascii/glyphAtlas';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const DEG2RAD = Math.PI / 180;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const MAX_CONCURRENT_TILE_FETCHES = 6;

interface CachedTileEntry {
  readonly key: string;
  readonly coord: TileCoord;
  readonly geometry: THREE.BufferGeometry;
  readonly handle: EarthTileMaterialHandle;
  readonly mesh: THREE.Mesh;
  readonly centroidLocal: THREE.Vector3;
  readonly patchRadiusUnit: number;
  desiredVisible: boolean;
  colorTex: THREE.Texture | null;
  elevTex: THREE.Texture | null;
  colorReady: boolean;
  colorFailed: boolean;
  elevReady: boolean;
  elevFailed: boolean;
  loadingStarted: boolean;
}

/**
 * Builds a curved unit-sphere patch covering exact Web-Mercator tile bounds.
 * `uv` runs linearly in Mercator space to match EOxCloudless & Terrarium pixels 1:1.
 * `aEquirectUv` runs linearly in (lon, lat) to match local Earth night/specular/day maps.
 */
function buildMercatorSpherePatchGeometry(tile: TileCoord, segments: number): THREE.BufferGeometry {
  const b = tileToLatLonBounds(tile.z, tile.x, tile.y);
  const seg = Math.max(8, segments);
  const cols = seg + 1;
  const rows = seg + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const eqUvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const n = 1 << tile.z;
  const west = b.westDeg;
  const east = b.eastDeg;

  let ptr = 0;
  let uvPtr = 0;
  for (let iy = 0; iy < rows; iy++) {
    const v = iy / seg; // 0 = bottom (south), 1 = top (north)
    // Exact inverse Web-Mercator latitude matching slippy tile Y row pixels
    const tileYFrac = tile.y + (1 - v);
    const mercY = Math.PI * (1 - (2 * tileYFrac) / n);
    const latDeg = (Math.atan(Math.sinh(mercY)) * 180) / Math.PI;

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / seg;
      const lonDeg = west + (east - west) * u;
      const unit = latLonToSphereUnitVec(latDeg, lonDeg);

      positions[ptr] = unit.x;
      positions[ptr + 1] = unit.y;
      positions[ptr + 2] = unit.z;

      normals[ptr] = unit.x;
      normals[ptr + 1] = unit.y;
      normals[ptr + 2] = unit.z;
      ptr += 3;

      uvs[uvPtr] = u;
      uvs[uvPtr + 1] = v;

      eqUvs[uvPtr] = (lonDeg + 180) / 360;
      eqUvs[uvPtr + 1] = (latDeg + 90) / 180;
      uvPtr += 2;
    }
  }

  for (let iy = 0; iy < seg; iy++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iy * cols + ix;
      const bIdx = a + 1;
      const c = a + cols;
      const d = c + 1;
      // CCW winding viewed from outside the sphere
      indices.push(a, bIdx, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aEquirectUv', new THREE.BufferAttribute(eqUvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export class EarthDetailLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly atlas: GlyphAtlasHandle;
  private readonly earthPivot = new THREE.Group();
  private readonly tileGroup = new THREE.Group();
  private readonly texLoader = new THREE.TextureLoader();
  private readonly cache: EarthTileLruCache<CachedTileEntry>;

  private readonly localTextures: THREE.Texture[] = [];
  private fallbackDayMap: THREE.Texture | null = null;
  private specularMap: THREE.Texture | null = null;
  private nightMap: THREE.Texture | null = null;

  private preset: VisualPreset;
  private asciiIntensity: number;
  private tilesEnabled = true;
  private isMobile: boolean;
  private patchSegments: number;
  private activeLoads = 0;
  private lastSelectionSig = '';
  private disposed = false;

  private readonly tmpSunDir = new THREE.Vector3();
  private readonly tmpInvQuat = new THREE.Quaternion();
  private readonly tmpCamLocal = new THREE.Vector3();
  private readonly tmpPatchWorld = new THREE.Vector3();

  constructor(
    registry: CelestialRegistry,
    initialPreset: VisualPreset,
    initialAsciiIntensity: number,
    _initialLayers: LayerPreferences,
  ) {
    this.registry = registry;
    this.preset = initialPreset;
    this.asciiIntensity = initialAsciiIntensity;
    this.isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    this.patchSegments = this.isMobile ? 16 : 24;

    this.texLoader.setCrossOrigin('anonymous');
    this.atlas = createGlyphAtlas();

    const capacity = this.isMobile
      ? EARTH_TILE_CACHE_CAPACITY_MOBILE
      : EARTH_TILE_CACHE_CAPACITY_DESKTOP;

    this.cache = new EarthTileLruCache<CachedTileEntry>(capacity, (_key, entry) => {
      this.disposeTileEntry(entry);
    });

    this.earthPivot.scale.setScalar(EARTH_RADIUS_KM * EARTH_TILE_RADIUS_SCALE);
    this.earthPivot.rotation.z = EARTH_AXIAL_TILT_RAD;
    this.earthPivot.add(this.tileGroup);
    this.group.add(this.earthPivot);

    this.loadLocalEarthMaps();
  }

  public setVisualPreferences(preset: VisualPreset, asciiIntensity: number): void {
    this.preset = preset;
    this.asciiIntensity = Math.max(0, Math.min(1, asciiIntensity));
    const tuning = getPresetAsciiTuning(preset);

    for (const entry of this.cache.values()) {
      entry.handle.uniforms.uPreset.value = tuning.mode;
      entry.handle.uniforms.uAmbientFloor.value = tuning.ambientFloor;
      entry.handle.uniforms.uCellBgFill.value = tuning.cellBgFill;
      entry.handle.uniforms.uAsciiIntensity.value = this.asciiIntensity;
      entry.handle.uniforms.uMaxLuminance.value = tuning.maxLuminance;
    }
  }

  public setGraphicsPreferences(prefs: AppPreferences): void {
    this.tilesEnabled = prefs.earthTilesEnabled;
    if (!this.tilesEnabled) {
      this.group.visible = false;
    }
    this.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  }

  public getPickables(): PickableEntry[] {
    // SolarLayer owns the Earth pickable entry cleanly to avoid duplicates
    return [];
  }

  public update(ctx: SceneFrameContext): void {
    if (!this.tilesEnabled) {
      this.group.visible = false;
      return;
    }
    const earth = this.registry.getBody('earth');
    if (!earth) {
      this.group.visible = false;
      return;
    }

    const camPos = ctx.cameraPose.position;
    const rel = worldToCameraRelative(earth.worldPos, camPos);
    const distKm = Math.hypot(rel.x, rel.y, rel.z);
    const altitudeKm = Math.max(0, distKm - EARTH_RADIUS_KM);
    const dive = computeAtmosphericDiveMix(altitudeKm);

    if (
      dive.detailMix <= 0.01 ||
      !isSphereInViewCone(rel.x, rel.y, rel.z, EARTH_RADIUS_KM * 1.06, ctx.viewCone)
    ) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    this.earthPivot.position.set(rel.x, rel.y, rel.z);
    const rotY = getEarthRotationYRad(ctx.simDate);
    this.earthPivot.rotation.y = rotY;
    this.earthPivot.rotation.z = EARTH_AXIAL_TILT_RAD;
    this.earthPivot.updateMatrixWorld(true);

    // Direction from Earth toward Sun in world space
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    this.tmpSunDir.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z);
    if (this.tmpSunDir.lengthSq() > 1e-6) {
      this.tmpSunDir.normalize();
    } else {
      this.tmpSunDir.set(1, 0.2, 0.4).normalize();
    }

    // Transform camera direction into Earth's local unit sphere frame for tile selection
    this.tmpInvQuat.copy(this.earthPivot.quaternion).invert();
    this.tmpCamLocal.set(-rel.x, -rel.y, -rel.z).applyQuaternion(this.tmpInvQuat).normalize();

    const vw = ctx.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const dpr = ctx.dpr ?? 1.0;
    const cellCss = getResponsiveCellSizeCss(vw, dpr);
    const mobileNow = vw < 640;
    const budget = mobileNow ? EARTH_TILE_BUDGET_MOBILE : EARTH_TILE_BUDGET_DESKTOP;

    // Select visible tiles quantized lightly to reduce churn during silky orbiting
    const qAlt = Math.round(altitudeKm / Math.max(8, altitudeKm * 0.14)) * Math.max(8, altitudeKm * 0.14);
    const selSig = `${mobileNow ? 'm' : 'd'}|${qAlt.toFixed(0)}|${this.tmpCamLocal.x.toFixed(2)},${this.tmpCamLocal.y.toFixed(2)},${this.tmpCamLocal.z.toFixed(2)}`;
    if (selSig !== this.lastSelectionSig) {
      this.lastSelectionSig = selSig;
      const desired = selectVisibleEarthTiles(
        { x: this.tmpCamLocal.x, y: this.tmpCamLocal.y, z: this.tmpCamLocal.z },
        altitudeKm,
        budget,
      );
      this.syncActiveTiles(desired);
    }

    // Update shader uniforms only on tile patches inside the padded view-cone
    const patchWorldScale = EARTH_RADIUS_KM * EARTH_TILE_RADIUS_SCALE;
    for (const entry of this.cache.values()) {
      if (!entry.desiredVisible) {
        entry.mesh.visible = false;
        continue;
      }
      this.tmpPatchWorld
        .copy(entry.centroidLocal)
        .applyQuaternion(this.earthPivot.quaternion)
        .multiplyScalar(patchWorldScale);
      const px = rel.x + this.tmpPatchWorld.x;
      const py = rel.y + this.tmpPatchWorld.y;
      const pz = rel.z + this.tmpPatchWorld.z;
      const inCone = isSphereInViewCone(
        px,
        py,
        pz,
        entry.patchRadiusUnit * patchWorldScale * 1.15,
        ctx.viewCone,
      );
      entry.mesh.visible = inCone;
      if (!inCone) continue;

      const u = entry.handle.uniforms;
      u.uSunDir.value.copy(this.tmpSunDir);
      u.uTime.value = ctx.elapsedSec;
      u.uDpr.value = dpr;
      u.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
      u.uCellScale.value = dive.cellScale;
      u.uAltitudeKm.value = altitudeKm;
      u.uElevationScale.value = dive.elevationScale;
      u.uOpacity.value = dive.detailMix;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.cache.clear();
    for (const tex of this.localTextures) tex.dispose();
    this.localTextures.length = 0;
    this.atlas.dispose();
  }

  private syncActiveTiles(desired: readonly TileCoord[]): void {
    const protectedKeys = new Set<string>();
    const desiredKeys = new Set<string>();

    for (const t of desired) {
      const k = tileKey(t.z, t.x, t.y);
      desiredKeys.add(k);
      protectedKeys.add(k);
      // Also protect immediate parent fallback so zooming never flickers
      const p = parentTileCoord(t);
      if (p) protectedKeys.add(tileKey(p.z, p.x, p.y));
    }

    // Hide everything first, then reveal desired tiles + parent fallbacks for loading children
    for (const entry of this.cache.values()) {
      entry.desiredVisible = false;
      entry.mesh.visible = false;
    }

    for (const coord of desired) {
      const key = tileKey(coord.z, coord.x, coord.y);
      let entry = this.cache.get(key);
      if (!entry) {
        entry = this.createTileEntry(coord, key);
        this.cache.set(key, entry, protectedKeys);
      }

      if (!entry.loadingStarted && this.activeLoads < MAX_CONCURRENT_TILE_FETCHES) {
        this.startTileFetch(entry);
      }

      // Show tile immediately (using local Earth texture or parent tile underneath while downloading)
      if (entry.colorReady || entry.colorFailed || coord.z <= 2) {
        entry.desiredVisible = true;
        entry.mesh.visible = true;
        entry.mesh.renderOrder = 2 + coord.z;
      } else {
        // Parent fallback stays visible until this child finishes loading
        let ancestor = parentTileCoord(coord);
        while (ancestor) {
          const pk = tileKey(ancestor.z, ancestor.x, ancestor.y);
          const pe = this.cache.get(pk);
          if (pe) {
            pe.desiredVisible = true;
            pe.mesh.visible = true;
            pe.mesh.renderOrder = 2 + ancestor.z;
            break;
          }
          ancestor = parentTileCoord(ancestor);
        }
        // If no cached ancestor exists yet, still show this patch with local fallback texture
        if (!ancestor) {
          entry.desiredVisible = true;
          entry.mesh.visible = true;
          entry.mesh.renderOrder = 2 + coord.z;
        }
      }
    }
  }

  private createTileEntry(coord: TileCoord, key: string): CachedTileEntry {
    const geometry = buildMercatorSpherePatchGeometry(coord, this.patchSegments);
    const bounds = tileToLatLonBounds(coord.z, coord.x, coord.y);
    const midLatRad = ((bounds.northDeg + bounds.southDeg) * 0.5) * DEG2RAD;
    const tileSpanMeters =
      (EARTH_CIRCUMFERENCE_M * Math.max(0.15, Math.cos(midLatRad))) / (1 << coord.z);

    const handle = createEarthTileMaterial({
      atlas: this.atlas.texture,
      fallbackDayMap: this.fallbackDayMap,
      specularMap: this.specularMap,
      nightMap: this.nightMap,
      preset: this.preset,
      asciiIntensity: this.asciiIntensity,
      dpr: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
      tileSpanMeters,
      earthRadiusKm: EARTH_RADIUS_KM,
    });

    const mesh = new THREE.Mesh(geometry, handle.material);
    // Floating-Origin shifted patches must never be frustum-culled prematurely at 12k–23k km
    mesh.frustumCulled = false;
    mesh.renderOrder = 2 + coord.z;
    this.tileGroup.add(mesh);

    const bs = geometry.boundingSphere;
    const centroidLocal = bs ? bs.center.clone() : new THREE.Vector3(0, 1, 0);
    const patchRadiusUnit = bs ? Math.max(0.05, bs.radius) : 1.0;

    return {
      key,
      coord,
      geometry,
      handle,
      mesh,
      centroidLocal,
      patchRadiusUnit,
      desiredVisible: false,
      colorTex: null,
      elevTex: null,
      colorReady: false,
      colorFailed: false,
      elevReady: false,
      elevFailed: false,
      loadingStarted: false,
    };
  }

  private startTileFetch(entry: CachedTileEntry): void {
    entry.loadingStarted = true;
    const { z, x, y } = entry.coord;
    const eoxUrl = getEoxTileUrl(z, x, y);
    const elevUrl = getTerrariumTileUrl(z, x, y);

    this.activeLoads += 1;
    this.texLoader.load(
      eoxUrl,
      (tex) => {
        this.activeLoads = Math.max(0, this.activeLoads - 1);
        if (this.disposed || !this.cache.has(entry.key)) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        entry.colorTex = tex;
        entry.colorReady = true;
        entry.handle.uniforms.uTileColorMap.value = tex;
        entry.handle.uniforms.uHasTileColor.value = 1;
        this.lastSelectionSig = '';
      },
      undefined,
      () => {
        this.activeLoads = Math.max(0, this.activeLoads - 1);
        entry.colorFailed = true;
        this.lastSelectionSig = '';
      },
    );

    this.texLoader.load(
      elevUrl,
      (tex) => {
        if (this.disposed || !this.cache.has(entry.key)) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.NoColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        entry.elevTex = tex;
        entry.elevReady = true;
        entry.handle.uniforms.uElevationMap.value = tex;
        entry.handle.uniforms.uHasElevation.value = 1;
      },
      undefined,
      () => {
        entry.elevFailed = true;
      },
    );
  }

  private disposeTileEntry(entry: CachedTileEntry): void {
    this.tileGroup.remove(entry.mesh);
    entry.geometry.dispose();
    entry.handle.material.dispose();
    entry.colorTex?.dispose();
    entry.elevTex?.dispose();
    entry.colorTex = null;
    entry.elevTex = null;
  }

  private loadLocalEarthMaps(): void {
    const loadLocal = (
      url: string,
      colorSpace: THREE.ColorSpace,
      onReady: (tex: THREE.Texture) => void,
    ): void => {
      this.texLoader.load(
        url,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = colorSpace;
          this.localTextures.push(tex);
          onReady(tex);
        },
        undefined,
        () => {
          // Graceful flat fallback
        },
      );
    };

    loadLocal('./textures/planets/earth-day.jpg', THREE.SRGBColorSpace, (tex) => {
      this.fallbackDayMap = tex;
      for (const e of this.cache.values()) {
        e.handle.uniforms.uFallbackDayMap.value = tex;
        e.handle.uniforms.uHasFallbackDay.value = 1;
      }
    });
    loadLocal('./textures/planets/earth-specular.jpg', THREE.NoColorSpace, (tex) => {
      this.specularMap = tex;
      for (const e of this.cache.values()) {
        e.handle.uniforms.uSpecularMap.value = tex;
        e.handle.uniforms.uHasSpecularMap.value = 1;
      }
    });
    loadLocal('./textures/planets/earth-night.jpg', THREE.SRGBColorSpace, (tex) => {
      this.nightMap = tex;
      for (const e of this.cache.values()) {
        e.handle.uniforms.uNightMap.value = tex;
        e.handle.uniforms.uHasNightMap.value = 1;
      }
    });
  }
}
