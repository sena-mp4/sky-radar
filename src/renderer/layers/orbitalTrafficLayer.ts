/**
 * Live Orbital Traffic Layer backed by `satellite.js` SGP4 propagation.
 * Renders up to 80 CelesTrak / bundled-fallback satellites around Earth in a single
 * InstancedMesh (warm antique-gold for stations, ice-cyan for scientific observatories,
 * cool silver-blue for others), registers iconic satellites as clickable pickables,
 * and draws a fine orbital ring for the currently selected / focused satellite.
 */

import * as THREE from 'three';
import type { CelestialRegistry } from '../../core/celestialRegistry';
import {
  MAX_ACTIVE_SATELLITES,
  compileSatelliteCatalog,
  getEarthRotationYRad,
  propagateSatellites,
  sampleSatelliteOrbitRing,
  type CompiledSatellite,
  type OrbitalBodyState,
  type SatelliteOmmRecord,
} from '../../core/orbitalPropagation';
import type { LayerPreferences } from '../../core/preferences';
import { EARTH_RADIUS_KM, worldToCameraRelative, type Vec3D } from '../../core/universeScale';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const COLOR_STATION = new THREE.Color('#ffd08a'); // warm antique-gold (ISS, Tiangong)
const COLOR_SCIENCE = new THREE.Color('#7ecae6'); // ice-cyan (Hubble, Sentinel-2, Terra, etc.)
const COLOR_OTHER = new THREE.Color('#9fb4c7'); // cool silver-blue

export class OrbitalTrafficLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly instancedGeo: THREE.OctahedronGeometry;
  private readonly instancedMat: THREE.MeshBasicMaterial;
  private readonly instancedMesh: THREE.InstancedMesh;
  private readonly anchorGroup = new THREE.Group();
  private readonly orbitLineGeo: THREE.BufferGeometry;
  private readonly orbitLineMat: THREE.LineBasicMaterial;
  private readonly orbitLine: THREE.Line;

  private catalog: CompiledSatellite[] = [];
  private catalogMap = new Map<string, CompiledSatellite>();
  private latestStates = new Map<string, OrbitalBodyState>();
  private pickAnchors = new Map<string, THREE.Object3D>();
  private pickables: PickableEntry[] = [];

  private visible = true;
  private selectedSatelliteId: string | null = null;
  private lastRingSig = '';
  private lastPropMs = -Infinity;
  private sourceLabel: 'live' | 'bundled' | 'idle' = 'idle';

  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();

  constructor(registry: CelestialRegistry, initialLayers: LayerPreferences) {
    this.registry = registry;
    this.visible = initialLayers.satellites;

    this.instancedGeo = new THREE.OctahedronGeometry(1, 0);
    this.instancedMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
    });
    this.instancedMesh = new THREE.InstancedMesh(
      this.instancedGeo,
      this.instancedMat,
      MAX_ACTIVE_SATELLITES,
    );
    this.instancedMesh.count = 0;
    this.instancedMesh.frustumCulled = false;

    this.orbitLineGeo = new THREE.BufferGeometry();
    this.orbitLineMat = new THREE.LineBasicMaterial({
      color: 0x7ecae6,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.orbitLine = new THREE.Line(this.orbitLineGeo, this.orbitLineMat);
    this.orbitLine.visible = false;
    this.orbitLine.frustumCulled = false;

    this.group.add(this.instancedMesh, this.orbitLine, this.anchorGroup);
    this.group.visible = this.visible;
  }

  public setLayers(layers: LayerPreferences): void {
    this.visible = layers.satellites;
    this.group.visible = this.visible;
  }

  public setCatalog(records: readonly SatelliteOmmRecord[], source: 'live' | 'bundled'): void {
    this.sourceLabel = source;
    this.catalog = compileSatelliteCatalog(records);
    this.catalogMap.clear();
    for (const sat of this.catalog) {
      this.catalogMap.set(sat.id, sat);
    }
    this.lastPropMs = -Infinity;
    this.lastRingSig = '';
    this.rebuildPickables();
  }

  public setSelectedSatellite(id: string | null): void {
    if (id && !this.catalogMap.has(id)) {
      this.selectedSatelliteId = null;
      this.orbitLine.visible = false;
      return;
    }
    this.selectedSatelliteId = id;
    this.lastRingSig = '';
  }

  public getSelectedSatelliteId(): string | null {
    return this.selectedSatelliteId;
  }

  public getSatelliteCount(): number {
    return this.catalog.length;
  }

  public getSourceLabel(): 'live' | 'bundled' | 'idle' {
    return this.sourceLabel;
  }

  public hasSatellite(id: string): boolean {
    return this.catalogMap.has(id);
  }

  public getSatelliteState(id: string): OrbitalBodyState | undefined {
    return this.latestStates.get(id);
  }

  public getSatelliteWorldPos(id: string): Vec3D | null {
    return this.latestStates.get(id)?.worldPosKm ?? null;
  }

  public getPickables(): PickableEntry[] {
    return this.visible ? this.pickables : [];
  }

  public update(ctx: SceneFrameContext): void {
    this.group.visible = this.visible;
    if (!this.visible || this.catalog.length === 0) {
      this.instancedMesh.count = 0;
      this.orbitLine.visible = false;
      return;
    }

    const earth = this.registry.getBody('earth');
    if (!earth) return;

    const camPos = ctx.cameraPose.position;
    const earthRel = worldToCameraRelative(earth.worldPos, camPos);
    const earthDist = Math.hypot(earthRel.x, earthRel.y, earthRel.z);

    // Hide satellite swarm gracefully when far out in deep galactic space
    if (earthDist > 4_000_000) {
      this.instancedMesh.count = 0;
      this.orbitLine.visible = false;
      return;
    }

    const rotY = getEarthRotationYRad(ctx.simDate);
    const simMs = ctx.simDate.getTime();
    if (Math.abs(simMs - this.lastPropMs) >= 120 || this.latestStates.size === 0) {
      this.lastPropMs = simMs;
      const propagated = propagateSatellites(this.catalog, ctx.simDate, earth.worldPos, rotY);
      this.latestStates.clear();
      for (const st of propagated) {
        this.latestStates.set(st.id, st);
      }
    }

    let idx = 0;
    for (const st of this.latestStates.values()) {
      if (idx >= MAX_ACTIVE_SATELLITES) break;
      // Full procedural 3D ISS mesh is rendered by SolarLayer (avoid duplicate dot overlay)
      if (st.id === 'iss') continue;
      const rel = worldToCameraRelative(st.worldPosKm, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const isSelected = st.id === this.selectedSatelliteId;

      // Scale subtly with distance so LEO stations read crisply from orbit without overpowering Earth
      const baseRadius = st.category === 'station' ? 42 : st.category === 'science' ? 30 : 22;
      const angularBoost = dist * (st.category === 'station' ? 0.0052 : 0.0038);
      const size = Math.min(260, Math.max(baseRadius, angularBoost)) * (isSelected ? 1.45 : 1.0);

      this.tmpPos.set(rel.x, rel.y, rel.z);
      this.tmpScale.setScalar(size);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.instancedMesh.setMatrixAt(idx, this.tmpMatrix);

      const col =
        st.category === 'station'
          ? COLOR_STATION
          : st.category === 'science'
            ? COLOR_SCIENCE
            : COLOR_OTHER;
      this.instancedMesh.setColorAt(idx, col);

      const anchor = this.pickAnchors.get(st.id);
      if (anchor) {
        anchor.position.set(rel.x, rel.y, rel.z);
      }
      idx++;
    }

    this.instancedMesh.count = idx;
    this.instancedMesh.instanceMatrix.needsUpdate = true;
    if (this.instancedMesh.instanceColor) {
      this.instancedMesh.instanceColor.needsUpdate = true;
    }

    // Fine orbital ring anchored at Earth for the selected/focused satellite
    const activeId = this.selectedSatelliteId;
    if (activeId && this.catalogMap.has(activeId) && earthDist < EARTH_RADIUS_KM * 80) {
      const sat = this.catalogMap.get(activeId)!;
      this.orbitLine.visible = true;
      this.orbitLine.position.set(earthRel.x, earthRel.y, earthRel.z);
      this.orbitLineMat.color.copy(sat.category === 'station' ? COLOR_STATION : COLOR_SCIENCE);

      const bucketMs = Math.floor(simMs / 60_000);
      const ringSig = `${activeId}|${bucketMs}|${rotY.toFixed(3)}`;
      if (ringSig !== this.lastRingSig) {
        this.lastRingSig = ringSig;
        const pts = sampleSatelliteOrbitRing(sat, ctx.simDate, rotY, 96);
        const positions = new Float32Array(pts.length * 3);
        for (let i = 0; i < pts.length; i++) {
          positions[i * 3] = pts[i].x;
          positions[i * 3 + 1] = pts[i].y;
          positions[i * 3 + 2] = pts[i].z;
        }
        this.orbitLineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.orbitLineGeo.computeBoundingSphere();
      }
    } else {
      this.orbitLine.visible = false;
    }
  }

  public dispose(): void {
    this.instancedGeo.dispose();
    this.instancedMat.dispose();
    this.orbitLineGeo.dispose();
    this.orbitLineMat.dispose();
  }

  private rebuildPickables(): void {
    this.anchorGroup.clear();
    this.pickAnchors.clear();
    const next: PickableEntry[] = [];

    for (const sat of this.catalog) {
      // Expose all stations & science observatories (ISS, Tiangong, Hubble, Sentinel-2, etc.) as pickables
      if (sat.category === 'other') continue;
      const anchor = new THREE.Object3D();
      this.anchorGroup.add(anchor);
      this.pickAnchors.set(sat.id, anchor);
      next.push({
        id: sat.id,
        name: sat.name,
        object: anchor,
        getWorldPos: () => this.latestStates.get(sat.id)?.worldPosKm ?? { x: 0, y: 0, z: 0 },
        radiusKm: 0.12,
        screenFallbackPx: sat.category === 'station' ? 20 : 16,
      });
    }
    this.pickables = next;
  }
}
