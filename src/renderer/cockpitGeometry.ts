import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshStandardMaterial,
  Shape,
  TorusGeometry,
  Vector2,
} from 'three';
import { applyPbrTextureSetToMaterial, PbrTextureSet } from './texturePack';

export type CockpitDetailLevel = 'low' | 'balanced' | 'medium' | 'high';

export interface CockpitBuildOptions {
  detail?: CockpitDetailLevel;
  scale?: number;
  accentIntensity?: number;
  cockpitHullTextures?: PbrTextureSet;
  ceramicPanelTextures?: PbrTextureSet;
  normalScale?: number;
}

export interface CockpitGeometryStats {
  detail: CockpitDetailLevel;
  meshCount: number;
  geometryCount: number;
  materialCount: number;
  triangleCount: number;
  vertexCount: number;
}

export interface CockpitAssembly {
  group: Group;
  parts: {
    canopyFrame: Group;
    dashboard: Group;
    overheadRail: Group;
    viewportRings: Group;
    instrumentBezels: Group;
  };
  stats: CockpitGeometryStats;
  setVisible: (visible: boolean) => void;
  setAccentIntensity: (intensity: number) => void;
  dispose: () => void;
}

interface DetailPreset {
  boxSegments: number;
  bevelSegments: number;
  curveSegments: number;
  latheSegments: number;
  torusRadialSegments: number;
  torusTubularSegments: number;
}

const DETAIL_PRESETS: Record<CockpitDetailLevel, DetailPreset> = {
  low: {
    boxSegments: 2,
    bevelSegments: 2,
    curveSegments: 8,
    latheSegments: 16,
    torusRadialSegments: 8,
    torusTubularSegments: 24,
  },
  balanced: {
    boxSegments: 3,
    bevelSegments: 3,
    curveSegments: 12,
    latheSegments: 24,
    torusRadialSegments: 12,
    torusTubularSegments: 36,
  },
  medium: {
    boxSegments: 3,
    bevelSegments: 3,
    curveSegments: 14,
    latheSegments: 28,
    torusRadialSegments: 14,
    torusTubularSegments: 42,
  },
  high: {
    boxSegments: 4,
    bevelSegments: 4,
    curveSegments: 18,
    latheSegments: 36,
    torusRadialSegments: 16,
    torusTubularSegments: 54,
  },
};

const PALETTE = {
  hullSlate: 0x223040,
  ceramicOffWhite: 0xcfd6df,
  anodizedTitanium: 0x4f5f70,
  cyanAccent: 0x1fc8d4,
  amberAccent: 0xe8b024,
} as const;

function resolveDetail(detail?: CockpitDetailLevel): CockpitDetailLevel {
  if (detail === 'low' || detail === 'medium' || detail === 'high' || detail === 'balanced') {
    return detail;
  }
  return 'balanced';
}

function clampPositive(value: number | undefined, fallback: number, min = 0.01): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, value);
}

function clampUnit(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(2, Math.max(0, value));
}

function ensureSmoothNormals(geometry: BufferGeometry): void {
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
}

/**
 * Builds a rounded console pod or avionics housing using RoundedBoxGeometry.
 */
export function createRoundedConsolePodGeometry(
  width = 1.6,
  height = 0.36,
  depth = 0.56,
  detail: CockpitDetailLevel = 'balanced',
  radius?: number,
): RoundedBoxGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const w = clampPositive(width, 1.6, 0.04);
  const h = clampPositive(height, 0.36, 0.04);
  const d = clampPositive(depth, 0.56, 0.04);
  const maxRadius = Math.min(w, h, d) * 0.42;
  const chamfer = Math.min(maxRadius, clampPositive(radius, Math.min(w, h, d) * 0.18, 0.005));
  const geometry = new RoundedBoxGeometry(w, h, d, preset.boxSegments, chamfer);
  ensureSmoothNormals(geometry);
  return geometry;
}

/**
 * Builds a beveled NASA-punk canopy arch frame using ExtrudeGeometry.
 */
export function createBeveledCanopyArchGeometry(
  detail: CockpitDetailLevel = 'balanced',
  span = 2.6,
  height = 1.45,
  depth = 0.14,
): ExtrudeGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const halfSpan = clampPositive(span, 2.6, 0.4) * 0.5;
  const archHeight = clampPositive(height, 1.45, 0.3);
  const extrudeDepth = clampPositive(depth, 0.14, 0.02);
  const thickness = Math.min(halfSpan * 0.18, archHeight * 0.18, 0.14);

  const outerShape = new Shape();
  outerShape.moveTo(-halfSpan, 0);
  outerShape.lineTo(-halfSpan * 0.86, archHeight * 0.72);
  outerShape.quadraticCurveTo(-halfSpan * 0.45, archHeight, 0, archHeight);
  outerShape.quadraticCurveTo(halfSpan * 0.45, archHeight, halfSpan * 0.86, archHeight * 0.72);
  outerShape.lineTo(halfSpan, 0);
  outerShape.lineTo(halfSpan - thickness, 0);
  outerShape.lineTo(halfSpan * 0.86 - thickness * 0.85, archHeight * 0.68);
  outerShape.quadraticCurveTo(
    halfSpan * 0.4,
    archHeight - thickness,
    0,
    archHeight - thickness,
  );
  outerShape.quadraticCurveTo(
    -halfSpan * 0.4,
    archHeight - thickness,
    -halfSpan * 0.86 + thickness * 0.85,
    archHeight * 0.68,
  );
  outerShape.lineTo(-halfSpan + thickness, 0);
  outerShape.closePath();

  const geometry = new ExtrudeGeometry(outerShape, {
    depth: extrudeDepth,
    steps: 1,
    curveSegments: preset.curveSegments,
    bevelEnabled: true,
    bevelThickness: Math.min(0.024, extrudeDepth * 0.22),
    bevelSize: Math.min(0.02, thickness * 0.2),
    bevelSegments: preset.bevelSegments,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

function createBeveledMullionGeometry(
  detail: CockpitDetailLevel,
  length = 1.25,
  width = 0.08,
  depth = 0.09,
): ExtrudeGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const len = clampPositive(length, 1.25, 0.15);
  const w = clampPositive(width, 0.08, 0.02);
  const d = clampPositive(depth, 0.09, 0.02);

  const shape = new Shape();
  shape.moveTo(-w * 0.5, -len * 0.5);
  shape.lineTo(w * 0.5, -len * 0.5);
  shape.lineTo(w * 0.36, len * 0.5);
  shape.lineTo(-w * 0.36, len * 0.5);
  shape.closePath();

  const geometry = new ExtrudeGeometry(shape, {
    depth: d,
    steps: 1,
    curveSegments: preset.curveSegments,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: preset.bevelSegments,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

function createHoodedVisorGeometry(
  detail: CockpitDetailLevel,
  width = 1.48,
  height = 0.24,
  depth = 0.38,
): ExtrudeGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const halfW = clampPositive(width, 1.48, 0.3) * 0.5;
  const h = clampPositive(height, 0.24, 0.06);
  const d = clampPositive(depth, 0.38, 0.08);
  const wall = Math.min(0.055, h * 0.28);

  const shape = new Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(-halfW * 0.82, h);
  shape.quadraticCurveTo(0, h * 1.12, halfW * 0.82, h);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW - wall, 0);
  shape.lineTo(halfW * 0.78 - wall * 0.7, h - wall);
  shape.quadraticCurveTo(0, h * 1.12 - wall, -halfW * 0.78 + wall * 0.7, h - wall);
  shape.lineTo(-halfW + wall, 0);
  shape.closePath();

  const geometry = new ExtrudeGeometry(shape, {
    depth: d,
    steps: 1,
    curveSegments: preset.curveSegments,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: preset.bevelSegments,
  });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a turned optical/instrument cowl or rotary dial housing using LatheGeometry.
 */
export function createLatheInstrumentCowlGeometry(
  detail: CockpitDetailLevel = 'balanced',
  outerRadius = 0.14,
  length = 0.18,
): LatheGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const r = clampPositive(outerRadius, 0.14, 0.015);
  const len = clampPositive(length, 0.18, 0.02);

  const points: Vector2[] = [
    new Vector2(0.001, -len * 0.5),
    new Vector2(r * 0.72, -len * 0.5),
    new Vector2(r * 0.94, -len * 0.28),
    new Vector2(r, 0),
    new Vector2(r * 0.96, len * 0.28),
    new Vector2(r * 0.82, len * 0.5),
    new Vector2(r * 0.62, len * 0.5),
    new Vector2(r * 0.56, len * 0.15),
    new Vector2(0.001, len * 0.15),
  ];

  const geometry = new LatheGeometry(points, preset.latheSegments);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a circular viewport ring, gauge bezel, or canopy grab-rail using TorusGeometry.
 */
export function createViewportRingGeometry(
  radius = 0.92,
  tube = 0.028,
  detail: CockpitDetailLevel = 'balanced',
  arc = Math.PI * 2,
): TorusGeometry {
  const preset = DETAIL_PRESETS[resolveDetail(detail)];
  const r = clampPositive(radius, 0.92, 0.03);
  const t = clampPositive(tube, 0.028, 0.004);
  const safeArc = clampPositive(arc, Math.PI * 2, 0.25);

  const geometry = new TorusGeometry(
    r,
    t,
    preset.torusRadialSegments,
    preset.torusTubularSegments,
    safeArc,
  );
  ensureSmoothNormals(geometry);
  return geometry;
}

function countGeometryStats(geometries: Iterable<BufferGeometry>, meshes: Iterable<Mesh>): {
  triangleCount: number;
  vertexCount: number;
  geometryCount: number;
  meshCount: number;
} {
  let geometryCount = 0;
  for (const _geom of geometries) {
    geometryCount += 1;
  }

  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;

  for (const mesh of meshes) {
    meshCount += 1;
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (pos) {
      vertexCount += pos.count;
    }
    if (geom.index) {
      triangleCount += Math.floor(geom.index.count / 3);
    } else if (pos) {
      triangleCount += Math.floor(pos.count / 3);
    }
  }

  return { triangleCount, vertexCount, geometryCount, meshCount };
}

/**
 * Creates a lightweight NASA-punk 3D cockpit frame assembly for the observer.
 */
export function createNasaPunkCockpit(options: CockpitBuildOptions = {}): CockpitAssembly {
  const detail = resolveDetail(options.detail);
  const scale = clampPositive(options.scale, 1, 0.1);
  let accentIntensity = clampUnit(options.accentIntensity, 0.85);
  const normalScale = clampPositive(options.normalScale, 0.85, 0);

  const group = new Group();
  group.name = 'NasaPunkCockpit';
  group.scale.setScalar(scale);

  const canopyFrame = new Group();
  canopyFrame.name = 'CockpitCanopyFrame';
  const dashboard = new Group();
  dashboard.name = 'CockpitDashboard';
  const overheadRail = new Group();
  overheadRail.name = 'CockpitOverheadRail';
  const viewportRings = new Group();
  viewportRings.name = 'CockpitViewportRings';
  const instrumentBezels = new Group();
  instrumentBezels.name = 'CockpitInstrumentBezels';

  group.add(canopyFrame, dashboard, overheadRail, viewportRings, instrumentBezels);

  const hullMaterial = new MeshStandardMaterial({
    color: new Color(PALETTE.hullSlate),
    roughness: 0.56,
    metalness: 0.42,
    flatShading: false,
  });

  const ceramicMaterial = new MeshStandardMaterial({
    color: new Color(PALETTE.ceramicOffWhite),
    roughness: 0.42,
    metalness: 0.12,
    flatShading: false,
  });

  const titaniumMaterial = new MeshStandardMaterial({
    color: new Color(PALETTE.anodizedTitanium),
    roughness: 0.36,
    metalness: 0.68,
    flatShading: false,
  });

  const cyanAccentMaterial = new MeshStandardMaterial({
    color: new Color(PALETTE.cyanAccent),
    emissive: new Color(PALETTE.cyanAccent),
    emissiveIntensity: accentIntensity,
    roughness: 0.28,
    metalness: 0.2,
    flatShading: false,
  });

  const amberAccentMaterial = new MeshStandardMaterial({
    color: new Color(PALETTE.amberAccent),
    emissive: new Color(PALETTE.amberAccent),
    emissiveIntensity: accentIntensity * 0.9,
    roughness: 0.3,
    metalness: 0.25,
    flatShading: false,
  });

  if (options.cockpitHullTextures) {
    applyPbrTextureSetToMaterial(hullMaterial, options.cockpitHullTextures, normalScale);
  }
  if (options.ceramicPanelTextures) {
    applyPbrTextureSetToMaterial(ceramicMaterial, options.ceramicPanelTextures, normalScale);
  }

  const materials: Material[] = [
    hullMaterial,
    ceramicMaterial,
    titaniumMaterial,
    cyanAccentMaterial,
    amberAccentMaterial,
  ];
  const geometries = new Set<BufferGeometry>();
  const meshes: Mesh[] = [];

  const registerMesh = (
    name: string,
    geometry: BufferGeometry,
    material: Material,
    parent: Group,
  ): Mesh => {
    geometries.add(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  // 1. Canopy Frame (ExtrudeGeometry with bevels)
  const archGeom = createBeveledCanopyArchGeometry(detail, 2.55, 1.38, 0.13);
  const mainArch = registerMesh('CanopyMainArch', archGeom, hullMaterial, canopyFrame);
  mainArch.position.set(0, -0.08, -1.25);

  const mullionGeom = createBeveledMullionGeometry(detail, 1.24, 0.08, 0.085);
  const leftMullion = registerMesh('CanopyLeftMullion', mullionGeom, titaniumMaterial, canopyFrame);
  leftMullion.position.set(-0.74, 0.44, -1.22);
  leftMullion.rotation.set(0.24, 0.14, -0.26);

  const rightMullion = registerMesh('CanopyRightMullion', mullionGeom, titaniumMaterial, canopyFrame);
  rightMullion.position.set(0.74, 0.44, -1.22);
  rightMullion.rotation.set(0.24, -0.14, 0.26);

  const visorGeom = createHoodedVisorGeometry(detail, 1.46, 0.22, 0.34);
  const visorShroud = registerMesh('DashboardVisorShroud', visorGeom, ceramicMaterial, canopyFrame);
  visorShroud.position.set(0, -0.5, -1.16);
  visorShroud.rotation.set(0.18, 0, 0);

  // 2. Dashboard & Side Avionics Pods (RoundedBoxGeometry)
  const centerPodGeom = createRoundedConsolePodGeometry(1.48, 0.32, 0.52, detail, 0.065);
  const centerPod = registerMesh('DashboardCenterPod', centerPodGeom, hullMaterial, dashboard);
  centerPod.position.set(0, -0.78, -1.06);
  centerPod.rotation.set(-0.26, 0, 0);

  const upperDeckGeom = createRoundedConsolePodGeometry(1.18, 0.1, 0.32, detail, 0.032);
  const upperDeck = registerMesh('DashboardCeramicDeck', upperDeckGeom, ceramicMaterial, dashboard);
  upperDeck.position.set(0, -0.63, -1.08);
  upperDeck.rotation.set(-0.18, 0, 0);

  const sideAvionicsGeom = createRoundedConsolePodGeometry(0.42, 0.28, 0.64, detail, 0.055);
  const leftAvionics = registerMesh('LeftAvionicsHousing', sideAvionicsGeom, hullMaterial, dashboard);
  leftAvionics.position.set(-0.96, -0.72, -0.82);
  leftAvionics.rotation.set(-0.14, 0.42, -0.08);

  const rightAvionics = registerMesh('RightAvionicsHousing', sideAvionicsGeom, hullMaterial, dashboard);
  rightAvionics.position.set(0.96, -0.72, -0.82);
  rightAvionics.rotation.set(-0.14, -0.42, 0.08);

  const trimStripGeom = createRoundedConsolePodGeometry(0.92, 0.028, 0.04, detail, 0.01);
  const cyanTrim = registerMesh('DashboardCyanTrim', trimStripGeom, cyanAccentMaterial, dashboard);
  cyanTrim.position.set(0, -0.61, -0.92);
  cyanTrim.rotation.set(-0.18, 0, 0);

  // 3. Overhead Switch Rail (RoundedBoxGeometry + accent)
  const overheadGeom = createRoundedConsolePodGeometry(1.12, 0.14, 0.28, detail, 0.04);
  const overheadHousing = registerMesh('OverheadSwitchRail', overheadGeom, ceramicMaterial, overheadRail);
  overheadHousing.position.set(0, 1.08, -0.86);
  overheadHousing.rotation.set(0.28, 0, 0);

  const overheadAccentGeom = createRoundedConsolePodGeometry(0.76, 0.024, 0.036, detail, 0.008);
  const overheadAmber = registerMesh('OverheadAmberStrip', overheadAccentGeom, amberAccentMaterial, overheadRail);
  overheadAmber.position.set(0, 1.0, -0.75);
  overheadAmber.rotation.set(0.28, 0, 0);

  // 4. Viewport Rings & Grab-Rail (TorusGeometry)
  const mainViewportGeom = createViewportRingGeometry(0.96, 0.026, detail, Math.PI * 1.18);
  const mainViewportRing = registerMesh('MainViewportRing', mainViewportGeom, titaniumMaterial, viewportRings);
  mainViewportRing.position.set(0, 0.1, -1.24);
  mainViewportRing.rotation.set(0.08, 0, -Math.PI * 0.09);

  const grabRailGeom = createViewportRingGeometry(0.54, 0.018, detail, Math.PI * 0.68);
  const canopyGrabRail = registerMesh('CanopyGrabRail', grabRailGeom, ceramicMaterial, viewportRings);
  canopyGrabRail.position.set(0, 0.94, -0.96);
  canopyGrabRail.rotation.set(0.48, 0, Math.PI * 0.16);

  // 5. Instrument Bezels & Lathe Cowls (TorusGeometry + LatheGeometry)
  const bezelGeom = createViewportRingGeometry(0.115, 0.015, detail);
  const leftBezel = registerMesh('LeftGaugeBezel', bezelGeom, cyanAccentMaterial, instrumentBezels);
  leftBezel.position.set(-0.34, -0.64, -0.91);
  leftBezel.rotation.set(-0.36, 0.12, 0);

  const rightBezel = registerMesh('RightGaugeBezel', bezelGeom, amberAccentMaterial, instrumentBezels);
  rightBezel.position.set(0.34, -0.64, -0.91);
  rightBezel.rotation.set(-0.36, -0.12, 0);

  const cowlGeom = createLatheInstrumentCowlGeometry(detail, 0.12, 0.16);
  const centerCowl = registerMesh('CenterOpticalCowl', cowlGeom, titaniumMaterial, instrumentBezels);
  centerCowl.position.set(0, -0.62, -0.93);
  centerCowl.rotation.set(Math.PI * 0.5 - 0.32, 0, 0);

  const knobGeom = createLatheInstrumentCowlGeometry(detail, 0.042, 0.055);
  const leftKnob = registerMesh('LeftRotaryDial', knobGeom, ceramicMaterial, instrumentBezels);
  leftKnob.position.set(-0.56, -0.69, -0.88);
  leftKnob.rotation.set(Math.PI * 0.5 - 0.36, 0, 0);

  const rightKnob = registerMesh('RightRotaryDial', knobGeom, ceramicMaterial, instrumentBezels);
  rightKnob.position.set(0.56, -0.69, -0.88);
  rightKnob.rotation.set(Math.PI * 0.5 - 0.36, 0, 0);

  const gimbalGeom = createLatheInstrumentCowlGeometry(detail, 0.075, 0.11);
  const sensorGimbal = registerMesh('SensorGimbalHousing', gimbalGeom, hullMaterial, instrumentBezels);
  sensorGimbal.position.set(0, 0.99, -0.88);
  sensorGimbal.rotation.set(Math.PI * 0.5 + 0.34, 0, 0);

  const counted = countGeometryStats(geometries, meshes);
  const stats: CockpitGeometryStats = {
    detail,
    materialCount: materials.length,
    ...counted,
  };

  let disposed = false;

  return {
    group,
    parts: {
      canopyFrame,
      dashboard,
      overheadRail,
      viewportRings,
      instrumentBezels,
    },
    stats,
    setVisible: (visible: boolean): void => {
      group.visible = Boolean(visible);
    },
    setAccentIntensity: (intensity: number): void => {
      accentIntensity = clampUnit(intensity, accentIntensity);
      cyanAccentMaterial.emissiveIntensity = accentIntensity;
      amberAccentMaterial.emissiveIntensity = accentIntensity * 0.9;
    },
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      for (const geometry of geometries) {
        geometry.dispose();
      }
      for (const material of materials) {
        material.dispose();
      }
      geometries.clear();
    },
  };
}
