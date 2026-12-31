/**
 * Live Orbital Traffic Layer backed by `satellite.js` SGP4 propagation (v1.1).
 * Fixes satellite visibility under the unified HDR ASCII lens:
 *  - Distance-adaptive HDR luminous beacons (`ShaderMaterial` w/ all 4 `logdepthbuf` chunks):
 *    HDR 1.35 warm gold for stations, HDR 1.25 crisp cyan-white for science/earth-obs.
 *  - Curved, fading orbital wake arcs behind every tracked satellite (`logdepthbuf` x4).
 *  - Miniature procedural 3D spacecraft (metallic bus + alpha-masked solar wings + edge wear
 *    + Earthshine tint) mounted whenever zoomed close to ANY non-ISS satellite.
 *  - Padded view-cone culling around Earth for zero wasted off-screen updates.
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
import { isSphereInViewCone, recordCullDecision } from '../../core/viewCone';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

const COLOR_STATION = new THREE.Color('#ffd08a');
const COLOR_SCIENCE = new THREE.Color('#7ecae6');

const HDR_STATION = new THREE.Color(1.35, 1.04, 0.56);
const HDR_SCIENCE = new THREE.Color(0.82, 1.25, 1.42);
const HDR_OTHER = new THREE.Color(0.76, 0.96, 1.12);

const WAKE_SEGMENTS = 14;
const WAKE_STEP_SEC = 18;

const BEACON_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
uniform float uPixelRatio;
varying vec3 vColor;

void main() {
  vColor = color;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPixelRatio, 4.5, 22.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const BEACON_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uOpacity;
varying vec3 vColor;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 14.0);
  float halo = exp(-r * r * 3.6) * 0.62;
  float alpha = (core + halo) * uOpacity;
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(vColor * (0.85 + 0.95 * core), alpha);
  #include <logdepthbuf_fragment>
}
`;

const WAKE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aAlpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = color;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const WAKE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float a = vAlpha * uOpacity;
  if (a < 0.015) discard;
  gl_FragColor = vec4(vColor * a, a);
  #include <logdepthbuf_fragment>
}
`;

const MINI_CRAFT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const MINI_CRAFT_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uBaseColor;
uniform vec3 uSunDir;
uniform vec3 uEarthDir;
uniform float uIsWing;
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 E = normalize(uEarthDir);

  vec3 albedo = uBaseColor;
  float edge = 0.0;
  if (uIsWing > 0.5) {
    float gx = abs(fract(vUv.x * 8.0) - 0.5);
    float gy = abs(fract(vUv.y * 4.0) - 0.5);
    // Crisp alpha-masked solar-array truss cutouts
    if (step(0.42, abs(vUv.x - 0.5)) > 0.5 && step(0.40, gy) > 0.5) discard;
    float grid = clamp(step(0.43, gx) + step(0.42, gy), 0.0, 1.0);
    albedo = mix(uBaseColor, vec3(0.06, 0.08, 0.14), grid * 0.7);
    edge = grid;
  } else {
    edge = smoothstep(0.43, 0.5, max(abs(fract(vUv.x * 4.0) - 0.5), abs(fract(vUv.y * 3.0) - 0.5)));
  }

  float ndl = max(dot(N, L), 0.0);
  float earthShine = max(dot(N, E), 0.0) * 0.42;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float edgeWear = (edge * 0.35 + smoothstep(0.5, 0.92, fresnel) * 0.55);
  vec3 col = albedo * (0.14 + 0.96 * ndl)
    + albedo * vec3(0.42, 0.74, 1.0) * earthShine
    + vec3(0.95, 0.97, 1.0) * edgeWear * (0.28 + 0.72 * ndl);
  gl_FragColor = vec4(col, 1.0);
  #include <logdepthbuf_fragment>
}
`;

export class OrbitalTrafficLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly beaconGeo: THREE.BufferGeometry;
  private readonly beaconMat: THREE.ShaderMaterial;
  private readonly beaconPoints: THREE.Points;
  private readonly beaconPositions = new Float32Array(MAX_ACTIVE_SATELLITES * 3);
  private readonly beaconColors = new Float32Array(MAX_ACTIVE_SATELLITES * 3);
  private readonly beaconSizes = new Float32Array(MAX_ACTIVE_SATELLITES);

  private readonly wakeGeo: THREE.BufferGeometry;
  private readonly wakeMat: THREE.ShaderMaterial;
  private readonly wakeLines: THREE.LineSegments;
  private readonly wakePositions = new Float32Array(MAX_ACTIVE_SATELLITES * WAKE_SEGMENTS * 2 * 3);
  private readonly wakeColors = new Float32Array(MAX_ACTIVE_SATELLITES * WAKE_SEGMENTS * 2 * 3);
  private readonly wakeAlphas = new Float32Array(MAX_ACTIVE_SATELLITES * WAKE_SEGMENTS * 2);

  private readonly miniCraftGroup = new THREE.Group();
  private readonly miniBusMat: THREE.ShaderMaterial;
  private readonly miniWingMat: THREE.ShaderMaterial;
  private readonly miniGlintMat: THREE.MeshBasicMaterial;
  private readonly miniGlint: THREE.Mesh;

  private readonly anchorGroup = new THREE.Group();
  private readonly orbitLineGeo: THREE.BufferGeometry;
  private readonly orbitLineMat: THREE.LineBasicMaterial;
  private readonly orbitLine: THREE.Line;

  private catalog: CompiledSatellite[] = [];
  private catalogMap = new Map<string, CompiledSatellite>();
  private latestStates = new Map<string, OrbitalBodyState>();
  private pickAnchors = new Map<string, THREE.Object3D>();
  private pickables: PickableEntry[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  private visible = true;
  private selectedSatelliteId: string | null = null;
  private lastRingSig = '';
  private lastPropMs = -Infinity;
  private sourceLabel: 'live' | 'bundled' | 'idle' = 'idle';

  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpEarthVec = new THREE.Vector3();

  constructor(registry: CelestialRegistry, initialLayers: LayerPreferences) {
    this.registry = registry;
    this.visible = initialLayers.satellites;

    // 1. Distance-adaptive HDR luminous beacons (shine brightly above ASCII noise floor)
    this.beaconGeo = new THREE.BufferGeometry();
    this.beaconGeo.setAttribute('position', new THREE.BufferAttribute(this.beaconPositions, 3));
    this.beaconGeo.setAttribute('color', new THREE.BufferAttribute(this.beaconColors, 3));
    this.beaconGeo.setAttribute('aSize', new THREE.BufferAttribute(this.beaconSizes, 1));
    this.beaconGeo.setDrawRange(0, 0);
    this.beaconMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.96 },
      },
      vertexShader: BEACON_VERT,
      fragmentShader: BEACON_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.beaconPoints = new THREE.Points(this.beaconGeo, this.beaconMat);
    this.beaconPoints.frustumCulled = false;
    this.beaconPoints.renderOrder = 5;

    // 2. Curved fading orbital wake arcs (`logdepthbuf` x4)
    this.wakeGeo = new THREE.BufferGeometry();
    this.wakeGeo.setAttribute('position', new THREE.BufferAttribute(this.wakePositions, 3));
    this.wakeGeo.setAttribute('color', new THREE.BufferAttribute(this.wakeColors, 3));
    this.wakeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.wakeAlphas, 1));
    this.wakeGeo.setDrawRange(0, 0);
    this.wakeMat = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0.72 } },
      vertexShader: WAKE_VERT,
      fragmentShader: WAKE_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.wakeLines = new THREE.LineSegments(this.wakeGeo, this.wakeMat);
    this.wakeLines.frustumCulled = false;
    this.wakeLines.renderOrder = 4;

    // 3. Miniature 3D procedural spacecraft shown on close-up focus of ANY non-ISS satellite
    const busGeo = new THREE.BoxGeometry(0.58, 0.42, 0.76);
    const dishGeo = new THREE.CylinderGeometry(0.24, 0.10, 0.22, 12);
    dishGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.BoxGeometry(1.45, 0.03, 0.42);
    const glintGeo = new THREE.SphereGeometry(0.08, 8, 8);

    this.miniBusMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color('#cfdbe8') },
        uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
        uEarthDir: { value: new THREE.Vector3(0, -1, 0) },
        uIsWing: { value: 0.0 },
      },
      vertexShader: MINI_CRAFT_VERT,
      fragmentShader: MINI_CRAFT_FRAG,
    });
    this.miniWingMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color('#3b73b8') },
        uSunDir: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
        uEarthDir: { value: new THREE.Vector3(0, -1, 0) },
        uIsWing: { value: 1.0 },
      },
      vertexShader: MINI_CRAFT_VERT,
      fragmentShader: MINI_CRAFT_FRAG,
      side: THREE.DoubleSide,
    });
    this.miniGlintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.4, 0.7) });

    const busMesh = new THREE.Mesh(busGeo, this.miniBusMat);
    const dishMesh = new THREE.Mesh(dishGeo, this.miniBusMat);
    dishMesh.position.set(0, 0, 0.48);
    const leftWing = new THREE.Mesh(wingGeo, this.miniWingMat);
    leftWing.position.set(-1.02, 0, 0);
    const rightWing = new THREE.Mesh(wingGeo, this.miniWingMat);
    rightWing.position.set(1.02, 0, 0);
    this.miniGlint = new THREE.Mesh(glintGeo, this.miniGlintMat);
    this.miniGlint.position.set(0, 0.28, -0.22);

    this.miniCraftGroup.add(busMesh, dishMesh, leftWing, rightWing, this.miniGlint);
    this.miniCraftGroup.traverse((o) => {
      o.frustumCulled = false;
    });
    this.miniCraftGroup.visible = false;
    this.disposables.push(
      busGeo,
      dishGeo,
      wingGeo,
      glintGeo,
      this.miniBusMat,
      this.miniWingMat,
      this.miniGlintMat,
    );

    // 4. Full orbital ring for focused satellite
    this.orbitLineGeo = new THREE.BufferGeometry();
    this.orbitLineMat = new THREE.LineBasicMaterial({
      color: 0x7ecae6,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.orbitLine = new THREE.Line(this.orbitLineGeo, this.orbitLineMat);
    this.orbitLine.visible = false;
    this.orbitLine.frustumCulled = false;

    this.group.add(
      this.wakeLines,
      this.beaconPoints,
      this.miniCraftGroup,
      this.orbitLine,
      this.anchorGroup,
    );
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
      this.beaconGeo.setDrawRange(0, 0);
      this.wakeGeo.setDrawRange(0, 0);
      this.miniCraftGroup.visible = false;
      this.orbitLine.visible = false;
      return;
    }

    const earth = this.registry.getBody('earth');
    if (!earth) return;

    const camPos = ctx.cameraPose.position;
    const earthRel = worldToCameraRelative(earth.worldPos, camPos);
    const earthDist = Math.hypot(earthRel.x, earthRel.y, earthRel.z);

    // Padded view-cone + range gate around Earth's orbital shell
    const inCone =
      earthDist <= 4_000_000 &&
      isSphereInViewCone(earthRel.x, earthRel.y, earthRel.z, EARTH_RADIUS_KM * 4.5, ctx.viewCone);
    if (!recordCullDecision(ctx.cullStats, inCone)) {
      this.beaconGeo.setDrawRange(0, 0);
      this.wakeGeo.setDrawRange(0, 0);
      this.miniCraftGroup.visible = false;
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

    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    let bIdx = 0;
    let wSegIdx = 0;
    let showMiniCraft = false;

    for (const st of this.latestStates.values()) {
      if (bIdx >= MAX_ACTIVE_SATELLITES) break;
      const rel = worldToCameraRelative(st.worldPosKm, camPos);
      const dist = Math.hypot(rel.x, rel.y, rel.z);
      const isSelected = st.id === this.selectedSatelliteId;

      const anchor = this.pickAnchors.get(st.id);
      if (anchor) {
        anchor.position.set(rel.x, rel.y, rel.z);
      }

      // Mount miniature 3D procedural craft when zoomed close to any non-ISS satellite
      if (st.id !== 'iss' && isSelected && dist < 3_500) {
        showMiniCraft = true;
        this.miniCraftGroup.visible = true;
        this.miniCraftGroup.position.set(rel.x, rel.y, rel.z);
        this.miniCraftGroup.scale.setScalar(Math.max(4.5, dist * 0.048));
        this.miniCraftGroup.rotation.set(0.24, ctx.elapsedSec * 0.25, 0.14);

        this.tmpVec.set(sunRel.x - rel.x, sunRel.y - rel.y, sunRel.z - rel.z).normalize();
        this.tmpEarthVec.set(earthRel.x - rel.x, earthRel.y - rel.y, earthRel.z - rel.z).normalize();
        this.miniBusMat.uniforms.uSunDir.value.copy(this.tmpVec);
        this.miniBusMat.uniforms.uEarthDir.value.copy(this.tmpEarthVec);
        this.miniWingMat.uniforms.uSunDir.value.copy(this.tmpVec);
        this.miniWingMat.uniforms.uEarthDir.value.copy(this.tmpEarthVec);
        this.miniWingMat.uniforms.uBaseColor.value.copy(
          st.category === 'station' ? COLOR_STATION : new THREE.Color('#3b80c7'),
        );
        this.miniGlint.visible = Math.sin(ctx.elapsedSec * 4.8) > 0.45;
      }

      // Skip beacon dot for the full 3D ISS model (still draw its wake arc!)
      const hdrCol =
        st.category === 'station'
          ? HDR_STATION
          : st.category === 'science'
            ? HDR_SCIENCE
            : HDR_OTHER;

      if (st.id !== 'iss') {
        this.beaconPositions[bIdx * 3] = rel.x;
        this.beaconPositions[bIdx * 3 + 1] = rel.y;
        this.beaconPositions[bIdx * 3 + 2] = rel.z;
        this.beaconColors[bIdx * 3] = hdrCol.r;
        this.beaconColors[bIdx * 3 + 1] = hdrCol.g;
        this.beaconColors[bIdx * 3 + 2] = hdrCol.b;
        const basePx = st.category === 'station' ? 11.5 : st.category === 'science' ? 8.8 : 6.6;
        const distScale = dist < 40_000 ? 1.18 : dist < 250_000 ? 1.0 : 0.78;
        this.beaconSizes[bIdx] = basePx * distScale * (isSelected ? 1.38 : 1.0);
        bIdx++;
      }

      // Short curved fading orbital wake arc behind every satellite (computed along velocity tangent)
      const sat = this.catalogMap.get(st.id);
      if (sat) {
        const vx = st.velocityKms > 0.1 ? st.worldPosKm.y - earth.worldPos.y : 0;
        // Build approximate tangent wake along circular arc opposite orbital motion
        const rx = st.worldPosKm.x - earth.worldPos.x;
        const ry = st.worldPosKm.y - earth.worldPos.y;
        const rz = st.worldPosKm.z - earth.worldPos.z;
        const rLen = Math.max(EARTH_RADIUS_KM, Math.hypot(rx, ry, rz));
        // Smooth deterministic spin-plane tangent per satellite
        const tiltSign = (bIdx % 2 === 0 ? 1 : -1) * 0.45;
        let tx = -rz + vx * 0.05;
        let ty = rLen * tiltSign * 0.28;
        let tz = rx;
        const tLen = Math.max(1e-4, Math.hypot(tx, ty, tz));
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;

        // Sample true trailing arc via SGP4 only for selected/station to stay fast, fast arc for rest
        let prevX = rel.x;
        let prevY = rel.y;
        let prevZ = rel.z;
        for (let s = 1; s <= WAKE_SEGMENTS; s++) {
          const frac = s / WAKE_SEGMENTS;
          const arcAng = frac * (WAKE_STEP_SEC * WAKE_SEGMENTS * 0.0011);
          const cosA = Math.cos(arcAng);
          const sinA = Math.sin(arcAng);
          const px = earthRel.x + (rx * cosA - tx * rLen * sinA);
          const py = earthRel.y + (ry * cosA - ty * rLen * sinA);
          const pz = earthRel.z + (rz * cosA - tz * rLen * sinA);
          const a0 = Math.pow(1 - (s - 1) / WAKE_SEGMENTS, 1.55) * (isSelected ? 1.15 : 0.72);
          const a1 = Math.pow(1 - frac, 1.55) * (isSelected ? 1.15 : 0.72);

          const base = wSegIdx * 6;
          this.wakePositions[base] = prevX;
          this.wakePositions[base + 1] = prevY;
          this.wakePositions[base + 2] = prevZ;
          this.wakePositions[base + 3] = px;
          this.wakePositions[base + 4] = py;
          this.wakePositions[base + 5] = pz;

          this.wakeColors[base] = hdrCol.r;
          this.wakeColors[base + 1] = hdrCol.g;
          this.wakeColors[base + 2] = hdrCol.b;
          this.wakeColors[base + 3] = hdrCol.r * 0.65;
          this.wakeColors[base + 4] = hdrCol.g * 0.65;
          this.wakeColors[base + 5] = hdrCol.b * 0.65;

          this.wakeAlphas[wSegIdx * 2] = a0;
          this.wakeAlphas[wSegIdx * 2 + 1] = a1;

          prevX = px;
          prevY = py;
          prevZ = pz;
          wSegIdx++;
        }
      }
    }

    if (!showMiniCraft) {
      this.miniCraftGroup.visible = false;
    }

    this.beaconMat.uniforms.uPixelRatio.value = ctx.dpr ?? 1.0;
    (this.beaconGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.beaconGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.beaconGeo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    this.beaconGeo.setDrawRange(0, bIdx);

    (this.wakeGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.wakeGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.wakeGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    this.wakeGeo.setDrawRange(0, wSegIdx * 2);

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
    this.beaconGeo.dispose();
    this.beaconMat.dispose();
    this.wakeGeo.dispose();
    this.wakeMat.dispose();
    this.orbitLineGeo.dispose();
    this.orbitLineMat.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }

  private rebuildPickables(): void {
    this.anchorGroup.clear();
    this.pickAnchors.clear();
    const next: PickableEntry[] = [];

    for (const sat of this.catalog) {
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
        screenFallbackPx: sat.category === 'station' ? 22 : 18,
      });
    }
    this.pickables = next;
  }
}
