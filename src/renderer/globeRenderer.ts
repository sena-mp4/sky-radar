import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoToneMapping,
  Object3D,
  OctahedronGeometry,
  PerspectiveCamera,
  Points,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from 'three';
import { AsteroidRealtimePosition } from '../astronomy/asteroidMath';
import {
  DEEP_SKY_OBJECTS,
  DeepSkyObject,
  generateMilkyWaySamples,
} from '../astronomy/deepSkyCatalog';
import {
  EARTH_LANDMARKS,
  EarthLandmarkCategory,
  filterVisibleEarthLandmarks,
} from '../astronomy/earthLandmarks';
import {
  computeThirdPersonChaseCamera,
  FlightCameraState,
  getFlightBasis,
} from '../astronomy/flightMath';
import {
  computeGalaxyCameraPosition,
  DEFAULT_GALAXY_CAMERA,
  GALAXY_DISK_RADIUS,
  GALAXY_LANDMARKS,
  GalaxyCameraState,
  generateGalaxyNebulaClouds,
  generateLivingGalaxyBuffers,
} from '../astronomy/galaxyMath';
import {
  altAzToEcefVec3,
  altAzToLocalVec3,
  BRAZIL_CAPITAL,
  CameraMode,
  computeAngularDistanceDeg,
  computeInitialBearingDeg,
  getEquatorialToLocalBasisRows,
  getGmstHours,
  isPointOnVisibleHemisphere,
  isRayBlockedBySphere,
  latLonToGlobeVec3,
  raDecToEquatorialVec3,
} from '../astronomy/globeMath';
import { HitTarget } from '../astronomy/projection';
import { IssTelemetry, SatelliteLookAngles } from '../astronomy/satelliteMath';
import {
  bvToColor,
  computeSkyContext,
  Constellation,
  fastRaDecToAltAz,
  getSolarSystemBodies,
  ObserverLocation,
  SolarSystemBodyInfo,
  StarRecord,
} from '../astronomy/skyMath';
import {
  computeMajorMoonOffsets,
  computeOrbitEllipsePoints,
  computeSmoothCameraLerp,
  computeSolarSystemOrbits,
  HeliocentricBodyPose,
  MajorMoonOffset,
} from '../astronomy/solarSystemMath';
import { GALAXY_SCALE_RINGS_LY } from '../config/constants';
import {
  getGraphicsProfile,
  GraphicsProfile,
  GraphicsTier,
} from '../config/graphicsQuality';
import {
  AsteroidMineralClass,
  AsteroidVariantBank,
  CelestialBodyMeshId,
  CelestialMeshCatalog,
  createAsteroidVariantBank,
  createCelestialMeshCatalog,
  createUranusRingGeometry,
} from './celestialMeshes';
import {
  CockpitAssembly,
  CockpitDetailLevel,
  createNasaPunkCockpit,
} from './cockpitGeometry';
import { LivingGalaxyAssembly } from './galaxyRenderer';
import { ModelPackManager, ModelSlot } from './modelPack';
import {
  createAtmosphereShellMaterial,
  createEarthShaderMaterial,
  createPlanetLitShaderMaterial,
  createSaturnRingShaderMaterial,
  createSunPlasmaMaterial,
} from './planetShaders';
import {
  PlanetTextureLoader,
  PlanetTextureSlot,
} from './planetTextureLoader';
import {
  createProceduralTextureBank,
  disposeTextureBank,
  ProceduralTextureBank,
  TextureQualityTier,
} from './proceduralTextures';
import {
  createProceduralIssModel,
  createProceduralObservatoryModel,
  createProceduralProbeModel,
  createProceduralStarshipModel,
  ProceduralSpacecraftHandle,
  SpacecraftDetailTier,
} from './spacecraftModels';
import { StarshipVisualRig } from './starshipVisual';
import { TexturePackManager } from './texturePack';

export interface OrbitCameraState {
  latDeg: number;
  lonDeg: number;
  distance: number;
}

export interface SurfaceCameraState {
  azimuthDeg: number;
  altitudeDeg: number;
  fovDeg: number;
}

export interface SolarCameraState {
  focusBodyId: string;
  yawDeg: number;
  pitchDeg: number;
  distance: number;
}

export interface RenderTelemetry {
  fps: number;
  dpr: number;
  quality: GraphicsTier;
  drawCalls: number;
  triangles: number;
  geometries?: number;
  textures?: number;
}

export interface IssRenderSample {
  telemetry: IssTelemetry;
  look: SatelliteLookAngles;
}

export interface GlobeRenderState {
  date: Date;
  location: ObserverLocation;
  stars: StarRecord[];
  constellations: Constellation[];
  coastlines: number[][];
  showConstellations: boolean;
  showLabels: boolean;
  showGrid: boolean;
  showAsteroids: boolean;
  showCockpit: boolean;
  showSolarOrbits?: boolean;
  showEarthLandmarks?: boolean;
  renderStyle?: 'realistic' | 'papercraft';
  selectedId: string | null;
  cameraMode: CameraMode;
  orbitCamera: OrbitCameraState;
  flightCamera: FlightCameraState;
  surfaceCamera: SurfaceCameraState;
  solarCamera?: SolarCameraState;
  galaxyCamera?: GalaxyCameraState;
  timeWarpActive?: boolean;
  quality?: GraphicsTier;
  iss: IssRenderSample | null;
  asteroidPositions: AsteroidRealtimePosition[];
}

interface NamedStarEntry {
  id: string;
  name: string;
  ra: number;
  dec: number;
  mag: number;
  eqDir: Vector3;
}

interface ConstellationLabelEntry {
  name: string;
  eqDir: Vector3;
}

interface BodyVisual {
  group: Group;
  radius: number;
  material: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial;
  ringMaterial?: MeshStandardMaterial | MeshBasicMaterial | null;
}

interface SolarPlanetVisual {
  id: string;
  group: Group;
  tiltGroup: Group;
  sphere: Mesh;
  material: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial;
  atmoMaterial: ShaderMaterial | null;
  ringMaterial: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial | null;
  orbitRing: LineLoop;
  radius: number;
}

interface SolarMoonVisual {
  id: string;
  parentId: 'Earth' | 'Jupiter' | 'Saturn';
  mesh: Mesh;
  material: MeshStandardMaterial | MeshBasicMaterial;
}

interface AsteroidMarkerVisual {
  group: Group;
  mesh: Mesh;
  glow: Sprite;
}

interface DeepSkyEntry {
  meta: DeepSkyObject;
  eqDir: Vector3;
  sprite: Sprite;
}

interface BrightSpikeEntry {
  eqDir: Vector3;
  sprite: Sprite;
  mag: number;
}

interface MountedModelSlot {
  container: Group;
  proceduralHandle: ProceduralSpacecraftHandle | null;
  loadedClone: Group | null;
  targetExtent: number;
  groundAlign: boolean;
}

const EARTH_RADIUS = 10;
const SKY_RADIUS = 450;
const CONSTELLATION_RADIUS = 446;
const DEEP_SKY_RADIUS = 438;
const BODY_RADIUS = 380;
const HORIZON_RADIUS = 100;
const SOLAR_SUN_RADIUS = 5.2;
const PROBE_ORBIT_RADIUS = 22;
const OBSERVATORY_AZIMUTH_DEG = 25;
const OBSERVATORY_DISTANCE = 92;
const DEG2RAD = Math.PI / 180;
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

const ORBIT_BODY_DISTANCES: Record<string, number> = {
  Moon: 62,
  Mercury: 118,
  Venus: 136,
  Mars: 158,
  Jupiter: 205,
  Saturn: 238,
  Uranus: 268,
  Neptune: 292,
  Sun: 330,
};

const ORBIT_BODY_SCALES: Record<string, number> = {
  Sun: 1.72,
  Moon: 0.56,
  Mercury: 0.95,
  Venus: 1.15,
  Mars: 1.15,
  Jupiter: 1.68,
  Saturn: 1.65,
  Uranus: 1.32,
  Neptune: 1.32,
};

const BODY_VISUAL_RADIUS: Record<string, number> = {
  Sun: 5.8,
  Moon: 5.2,
  Mercury: 2.2,
  Venus: 3.1,
  Mars: 2.7,
  Jupiter: 3.6,
  Saturn: 3.1,
  Uranus: 2.4,
  Neptune: 2.4,
};

const BODY_COLORS: Record<string, string> = {
  Sun: '#ffd966',
  Moon: '#e8ecf4',
  Mercury: '#c4b8a6',
  Venus: '#fff1c9',
  Earth: '#5fa4f5',
  Mars: '#e66e4c',
  Jupiter: '#f0cfa0',
  Saturn: '#e7d29b',
  Uranus: '#8be2e6',
  Neptune: '#5c8cff',
};

const PLANET_ATMO_COLORS: Record<
  string,
  { day: number; twilight: number; power: number; intensity: number }
> = {
  Venus: { day: 0xffe4ad, twilight: 0xe6a15c, power: 3.0, intensity: 0.58 },
  Earth: { day: 0x4da6ff, twilight: 0xff7b42, power: 3.4, intensity: 0.85 },
  Mars: { day: 0xe88d67, twilight: 0xc45838, power: 3.2, intensity: 0.42 },
  Jupiter: { day: 0xf0d2a8, twilight: 0xd49b6a, power: 3.6, intensity: 0.36 },
  Saturn: { day: 0xf0dfab, twilight: 0xc9ae72, power: 3.6, intensity: 0.34 },
  Uranus: { day: 0x8be2e6, twilight: 0x489eb3, power: 3.3, intensity: 0.48 },
  Neptune: { day: 0x5c8cff, twilight: 0x2b55b8, power: 3.2, intensity: 0.55 },
};

const DEFAULT_SOLAR_CAMERA: SolarCameraState = {
  focusBodyId: 'Sun',
  yawDeg: 35,
  pitchDeg: 28,
  distance: 118,
};

const ISS_INCLINATION_RAD = 51.64 * DEG2RAD;
const ISS_TRACK_SEGMENTS = 128;

const LANDMARK_CATEGORY_COLORS: Record<EarthLandmarkCategory, string> = {
  capital: '#ffd166',
  observatory: '#1fc8d4',
  spaceport: '#ff9e42',
  natural: '#4ae69a',
};

const LANDMARK_CATEGORY_LABELS: Record<EarthLandmarkCategory, string> = {
  capital: 'Capital / Marco',
  observatory: 'Observatório',
  spaceport: 'Espaçoporto',
  natural: 'Marco Natural',
};

const PLANET_SLOT_TO_BODY_ID: Partial<Record<PlanetTextureSlot, string>> = {
  mercury: 'Mercury',
  venus: 'Venus',
  mars: 'Mars',
  jupiter: 'Jupiter',
  saturn: 'Saturn',
  uranus: 'Uranus',
  neptune: 'Neptune',
};

const ASTEROID_MINERALS: readonly AsteroidMineralClass[] = [
  'silicate',
  'metallic',
  'carbon',
];

function pickAsteroidMineral(id: string): AsteroidMineralClass {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const idx =
    ((hash % ASTEROID_MINERALS.length) + ASTEROID_MINERALS.length) %
    ASTEROID_MINERALS.length;
  return ASTEROID_MINERALS[idx];
}

function createRadialGlowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.24, 'rgba(255, 255, 255, 0.7)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function normalizeObjectScale(
  obj: Object3D,
  targetMaxExtent: number,
  groundAlign: boolean,
): void {
  obj.updateMatrixWorld(true);
  const box = new Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const size = new Vector3();
  const center = new Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim <= 1e-5) return;
  const scale = targetMaxExtent / maxDim;
  obj.scale.multiplyScalar(scale);
  obj.position.set(
    -center.x * scale,
    groundAlign ? -box.min.y * scale : -center.y * scale,
    -center.z * scale,
  );
}

function disposeObject3DTree(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (!mat) return;
    if (Array.isArray(mat)) {
      for (const m of mat) m?.dispose();
    } else {
      mat.dispose();
    }
  });
}

function clearGroup(group: Group): void {
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

function buildGraticuleGeometry(
  radius: number,
  stepDeg: number,
  onlyAxes: boolean,
): BufferGeometry {
  const positions: number[] = [];
  const segs = 72;

  const pushCircleLat = (latDeg: number): void => {
    for (let i = 0; i < segs; i++) {
      const lon1 = -180 + (i * 360) / segs;
      const lon2 = -180 + ((i + 1) * 360) / segs;
      const p1 = latLonToGlobeVec3(latDeg, lon1, radius);
      const p2 = latLonToGlobeVec3(latDeg, lon2, radius);
      positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  };

  const pushMeridianLon = (lonDeg: number): void => {
    for (let i = 0; i < segs; i++) {
      const lat1 = -90 + (i * 180) / segs;
      const lat2 = -90 + ((i + 1) * 180) / segs;
      const p1 = latLonToGlobeVec3(lat1, lonDeg, radius);
      const p2 = latLonToGlobeVec3(lat2, lonDeg, radius);
      positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  };

  if (onlyAxes) {
    pushCircleLat(0);
    pushMeridianLon(0);
    pushMeridianLon(180);
  } else {
    for (let lat = -75; lat <= 75; lat += stepDeg) {
      if (lat === 0) continue;
      pushCircleLat(lat);
    }
    for (let lon = -165; lon < 180; lon += stepDeg) {
      if (lon === 0) continue;
      pushMeridianLon(lon);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geo;
}

function buildSurfaceGridGeometry(radius: number): {
  grid: BufferGeometry;
  horizon: BufferGeometry;
  altGuides: BufferGeometry;
} {
  const gridPos: number[] = [];
  const horizonPos: number[] = [];
  const altPos: number[] = [];
  const segs = 72;

  for (const r of [25, 50, 75]) {
    for (let i = 0; i < segs; i++) {
      const a1 = (i * Math.PI * 2) / segs;
      const a2 = ((i + 1) * Math.PI * 2) / segs;
      gridPos.push(
        r * Math.cos(a1),
        -0.05,
        r * Math.sin(a1),
        r * Math.cos(a2),
        -0.05,
        r * Math.sin(a2),
      );
    }
  }

  for (let deg = 0; deg < 360; deg += 30) {
    const rad = deg * DEG2RAD;
    const sx = Math.sin(rad);
    const cz = -Math.cos(rad);
    gridPos.push(10 * sx, -0.05, 10 * cz, radius * sx, -0.05, radius * cz);
  }

  for (let i = 0; i < segs; i++) {
    const a1 = (i * Math.PI * 2) / segs;
    const a2 = ((i + 1) * Math.PI * 2) / segs;
    horizonPos.push(
      radius * Math.cos(a1),
      0,
      radius * Math.sin(a1),
      radius * Math.cos(a2),
      0,
      radius * Math.sin(a2),
    );
  }
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = deg * DEG2RAD;
    const tickLen = deg % 45 === 0 ? 6 : 3;
    const sx = Math.sin(rad);
    const cz = -Math.cos(rad);
    horizonPos.push(
      radius * sx,
      0,
      radius * cz,
      (radius + tickLen) * sx,
      0,
      (radius + tickLen) * cz,
    );
  }

  for (const altDeg of [30, 60]) {
    const altRad = altDeg * DEG2RAD;
    const ringR = radius * Math.cos(altRad);
    const ringY = radius * Math.sin(altRad);
    for (let i = 0; i < segs; i++) {
      const a1 = (i * Math.PI * 2) / segs;
      const a2 = ((i + 1) * Math.PI * 2) / segs;
      altPos.push(
        ringR * Math.cos(a1),
        ringY,
        ringR * Math.sin(a1),
        ringR * Math.cos(a2),
        ringY,
        ringR * Math.sin(a2),
      );
    }
  }

  const grid = new BufferGeometry();
  grid.setAttribute('position', new Float32BufferAttribute(gridPos, 3));

  const horizon = new BufferGeometry();
  horizon.setAttribute('position', new Float32BufferAttribute(horizonPos, 3));

  const altGuides = new BufferGeometry();
  altGuides.setAttribute('position', new Float32BufferAttribute(altPos, 3));

  return { grid, horizon, altGuides };
}

export class SkyGlobeRenderer {
  private canvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;
  private getState: () => GlobeRenderState;
  private onTargetsUpdated: (targets: HitTarget[], sunAltitudeDeg: number) => void;

  private quality: GraphicsTier;
  private profile: GraphicsProfile;
  private prefersReducedMotion = false;
  private reducedMotionMql: MediaQueryList | null = null;
  private disposed = false;

  private glRenderer: WebGLRenderer | null = null;
  private fallbackEl: HTMLElement | null = null;
  private webglLost = false;
  private dirty = true;
  private rafId: number | null = null;
  private lastLoopFrameMs = 0;
  private lastTelemetryFps = 0;
  private fpsWindowStartMs = 0;
  private fpsFrameCount = 0;
  private startTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  private viewWidth = 800;
  private viewHeight = 600;
  private dpr = 1;

  private scene!: Scene;
  private camera!: PerspectiveCamera;
  private glowTexture!: CanvasTexture;
  private textures!: ProceduralTextureBank;
  private texturePack!: TexturePackManager;
  private planetTextureLoader!: PlanetTextureLoader;
  private modelPack!: ModelPackManager;
  private celestialMeshes!: CelestialMeshCatalog;
  private asteroidBank!: AsteroidVariantBank;
  private cockpit!: CockpitAssembly;
  private galaxyAssembly: LivingGalaxyAssembly | null = null;
  private starshipRig: StarshipVisualRig | null = null;
  private starshipGlbApplied = false;
  private prevChaseCamPos: { x: number; y: number; z: number } | null = null;
  private lastRenderedMode: CameraMode | null = null;
  private lastFlightFrameMs = 0;
  private sunLight!: DirectionalLight;
  private hemiLight!: HemisphereLight;

  private celestialGroup!: Group;
  private earthGroup!: Group;
  private surfaceGroup!: Group;
  private bodiesGroup!: Group;
  private solarGroup!: Group;

  private starPoints: Points | null = null;
  private starMaterial: ShaderMaterial | null = null;
  private brightSpikeGroup: Group | null = null;
  private brightSpikeEntries: BrightSpikeEntry[] = [];
  private milkyWayPoints: Points | null = null;
  private milkyWayMaterial: ShaderMaterial | null = null;
  private milkyWayBgMesh: Mesh | null = null;
  private milkyWayBgMaterial: MeshBasicMaterial | null = null;
  private deepSkyGroup!: Group;
  private deepSkyEntries: DeepSkyEntry[] = [];
  private constellationLines: LineSegments | null = null;
  private constellationMaterial: LineBasicMaterial | null = null;
  private coastlineLines: LineSegments | null = null;
  private coastlineMaterial: LineBasicMaterial | null = null;

  private earthMaterial!: ShaderMaterial;
  private earthAtmoMaterial: ShaderMaterial | null = null;
  private earthMinorGrid!: LineSegments;
  private earthMajorGrid!: LineSegments;
  private earthLandmarkPins: InstancedMesh | null = null;
  private observerMarker!: Group;
  private brasiliaMarker!: Group;

  private issOrbitGroup!: Group;
  private issOrbitSlot: MountedModelSlot | null = null;
  private issOrbitTrackRing!: LineLoop;
  private issNadirLine!: Line;
  private issFootprintRing!: Mesh;
  private issSkyMarker!: Group;

  private relayProbeGroup!: Group;
  private relayProbeSlot: MountedModelSlot | null = null;
  private relayProbeBeaconRing!: Mesh;
  private relayProbeWorldPos = new Vector3();

  private observatoryAnchor!: Group;
  private observatorySlot: MountedModelSlot | null = null;

  private surfaceGridLines!: LineSegments;
  private surfaceHorizonLines!: LineSegments;
  private surfaceAltGuidesLines!: LineSegments;
  private skyDomeMaterial!: ShaderMaterial;

  private asteroidsOrbitGroup!: Group;
  private asteroidsSkyGroup!: Group;
  private asteroidPhaGlowMat!: SpriteMaterial;
  private asteroidNormalGlowMat!: SpriteMaterial;
  private asteroidTrailMat!: LineBasicMaterial;
  private asteroidTrailsLine: LineSegments | null = null;
  private asteroidTrailsVertexCapacity = 0;
  private orbitAsteroidPool: AsteroidMarkerVisual[] = [];
  private skyAsteroidPool: AsteroidMarkerVisual[] = [];

  private bodyVisuals = new Map<string, BodyVisual>();

  // Solar System Orrery visuals
  private solarSunMesh!: Mesh;
  private solarSunMaterial!: ShaderMaterial | MeshBasicMaterial;
  private solarCoronaInnerMat: ShaderMaterial | null = null;
  private solarCoronaOuterMat: ShaderMaterial | null = null;
  private solarPlanets = new Map<string, SolarPlanetVisual>();
  private solarMoons = new Map<string, SolarMoonVisual>();
  private solarMoonGeo: SphereGeometry | null = null;
  private solarFocusCurrent = new Vector3(0, 0, 0);
  private solarCameraInitialized = false;

  private disposableGeometries: BufferGeometry[] = [];
  private disposableMaterials: (
    | ShaderMaterial
    | MeshBasicMaterial
    | MeshStandardMaterial
    | LineBasicMaterial
    | SpriteMaterial
  )[] = [];

  private loadedStarsRef: StarRecord[] | null = null;
  private loadedConstellationsRef: Constellation[] | null = null;
  private loadedCoastlinesRef: number[][] | null = null;
  private coastlinesTextureRef: number[][] | null = null;
  private coastlinesTextureApplied = false;
  private namedStars: NamedStarEntry[] = [];
  private constellationLabels: ConstellationLabelEntry[] = [];
  private pendingModelSlots = new Map<ModelSlot, Promise<Group | null>>();
  private cachedModels = new Map<ModelSlot, Group>();

  private readonly tmpVec = new Vector3();
  private readonly tmpVec2 = new Vector3();
  private readonly tmpNormal = new Vector3();
  private readonly tmpMat4 = new Matrix4();
  private readonly tmpZenithColor = new Color();
  private readonly tmpHorizonColor = new Color();
  private readonly tmpBelowColor = new Color('#07090d');
  private readonly tmpSunGlowColor = new Color('#ff9e5e');

  private onContextLostBound = (e: Event): void => {
    e.preventDefault();
    this.webglLost = true;
    this.cancelScheduledFrame();
    this.showWebglFallback(
      'O contexto WebGL foi interrompido pelo sistema. Recarregue a página para reativar o globo 3D.',
    );
  };

  private onContextRestoredBound = (): void => {
    this.webglLost = false;
    this.fallbackEl?.remove();
    this.fallbackEl = null;
    this.resize();
  };

  private onVisibilityChangeBound = (): void => {
    if (document.hidden) {
      this.cancelScheduledFrame();
      this.lastTelemetryFps = 0;
    } else {
      this.lastLoopFrameMs = 0;
      this.requestRender();
      this.ensureAdaptiveLoop();
    }
  };

  private onReducedMotionChangeBound = (e: MediaQueryListEvent): void => {
    this.prefersReducedMotion = e.matches;
    if (this.prefersReducedMotion && this.isContinuousLoopAllowed() === false) {
      this.cancelScheduledFrame();
      this.lastTelemetryFps = 0;
    } else {
      this.ensureAdaptiveLoop();
    }
    this.requestRender();
  };

  constructor(
    canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    getState: () => GlobeRenderState,
    onTargetsUpdated: (targets: HitTarget[], sunAltitudeDeg: number) => void,
    initialQuality: GraphicsTier = 'medium',
  ) {
    this.canvas = canvas;
    this.overlayCanvas = overlayCanvas;
    const overlayCtx = overlayCanvas.getContext('2d');
    if (!overlayCtx) {
      throw new Error('Contexto Canvas 2D auxiliar indisponível.');
    }
    this.overlayCtx = overlayCtx;
    this.getState = getState;
    this.onTargetsUpdated = onTargetsUpdated;

    this.quality = initialQuality;
    this.profile = getGraphicsProfile(initialQuality);

    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.prefersReducedMotion = this.reducedMotionMql.matches;
      this.reducedMotionMql.addEventListener?.('change', this.onReducedMotionChangeBound);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
    }

    try {
      this.glRenderer = new WebGLRenderer({
        canvas,
        antialias: this.profile.antialias,
        alpha: false,
        powerPreference: this.quality === 'low' ? 'low-power' : 'default',
      });
      this.glRenderer.shadowMap.enabled = false;
      this.glRenderer.setClearColor(0x07090d, 1);
      this.applyToneMapping();
      this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
      this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
      this.initScene();
    } catch {
      this.glRenderer = null;
      this.showWebglFallback(
        'WebGL indisponível neste dispositivo ou navegador. O globo 3D precisa de WebGL habilitado.',
      );
    }
  }

  private applyToneMapping(): void {
    if (!this.glRenderer) return;
    if (this.profile.toneMapping) {
      this.glRenderer.toneMapping = ACESFilmicToneMapping;
      this.glRenderer.toneMappingExposure = 1.08;
    } else {
      this.glRenderer.toneMapping = NoToneMapping;
      this.glRenderer.toneMappingExposure = 1.0;
    }
  }

  private showWebglFallback(message: string): void {
    if (!this.fallbackEl) {
      const box = document.createElement('div');
      box.className = 'webgl-fallback';
      const title = document.createElement('h2');
      title.textContent = 'Visualização 3D indisponível';
      const body = document.createElement('p');
      body.textContent = message;
      box.append(title, body);
      this.canvas.parentElement?.insertBefore(box, this.canvas.nextSibling);
      this.fallbackEl = box;
    } else {
      const p = this.fallbackEl.querySelector('p');
      if (p) p.textContent = message;
    }
  }

  private trackGeometry<T extends BufferGeometry>(geo: T): T {
    this.disposableGeometries.push(geo);
    return geo;
  }

  private trackMaterial<
    T extends
      | ShaderMaterial
      | MeshBasicMaterial
      | MeshStandardMaterial
      | LineBasicMaterial
      | SpriteMaterial,
  >(mat: T): T {
    this.disposableMaterials.push(mat);
    return mat;
  }

  private initScene(): void {
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(45, 1, 0.2, 1800);
    this.glowTexture = createRadialGlowTexture();

    const maxAniso = this.glRenderer?.capabilities.getMaxAnisotropy() ?? 2;
    this.texturePack = new TexturePackManager({
      anisotropy: Math.min(4, maxAniso),
      onTextureReady: () => this.requestRender(),
    });
    void this.texturePack.getManifest();

    this.planetTextureLoader = new PlanetTextureLoader({
      anisotropy: Math.min(this.profile.maxAnisotropy, maxAniso),
      onTextureReady: (slot) => {
        if (this.disposed) return;
        this.applyRealTexture(slot);
        this.requestRender();
      },
    });
    if (this.profile.enableRealPlanetTextures) {
      void this.planetTextureLoader.loadAll();
    }

    this.modelPack = new ModelPackManager();

    this.sunLight = new DirectionalLight(0xfff4df, 1.85);
    this.sunLight.castShadow = false;
    this.sunLight.position.set(120, 60, 100);
    this.hemiLight = new HemisphereLight(0x8bb8e8, 0x1a2230, 0.58);
    this.scene.add(this.sunLight, this.hemiLight, this.camera);

    this.celestialGroup = new Group();
    this.earthGroup = new Group();
    this.surfaceGroup = new Group();
    this.bodiesGroup = new Group();
    this.solarGroup = new Group();
    this.solarGroup.visible = false;
    this.scene.add(
      this.celestialGroup,
      this.earthGroup,
      this.surfaceGroup,
      this.bodiesGroup,
      this.solarGroup,
    );

    this.buildQualityResources();
    this.preloadScultaModels();
    this.ensureAdaptiveLoop();
  }

  private preloadScultaModels(): void {
    const slots: ModelSlot[] = [
      'issStation',
      'deepSpaceProbe',
      'observatoryDome',
      'explorerStarship',
    ];
    for (const slot of slots) {
      if (this.pendingModelSlots.has(slot) || this.cachedModels.has(slot)) continue;
      const task = this.modelPack.loadModel(slot).then((loaded) => {
        if (this.disposed) {
          if (loaded) disposeObject3DTree(loaded);
          return null;
        }
        if (loaded) {
          this.cachedModels.set(slot, loaded);
          this.applyLoadedModelIfMounted(slot);
          this.requestRender();
        }
        return loaded;
      });
      this.pendingModelSlots.set(slot, task);
    }
  }

  private applyLoadedModelIfMounted(slot: ModelSlot): void {
    const cached = this.cachedModels.get(slot);
    if (!cached) return;

    if (slot === 'explorerStarship') {
      if (!this.starshipRig || this.starshipGlbApplied) return;
      const clone = cached.clone(true);
      this.starshipRig.setModel(clone, 2.8, true);
      this.starshipGlbApplied = true;
      return;
    }

    const targetSlot =
      slot === 'issStation'
        ? this.issOrbitSlot
        : slot === 'deepSpaceProbe'
          ? this.relayProbeSlot
          : this.observatorySlot;
    if (!targetSlot || targetSlot.loadedClone) return;

    const clone = cached.clone(true);
    normalizeObjectScale(clone, targetSlot.targetExtent, targetSlot.groundAlign);

    if (targetSlot.proceduralHandle) {
      targetSlot.container.remove(targetSlot.proceduralHandle.group);
      targetSlot.proceduralHandle.dispose();
      targetSlot.proceduralHandle = null;
    }

    targetSlot.container.add(clone);
    targetSlot.loadedClone = clone;
  }

  private mountSpacecraftSlot(
    slot: ModelSlot,
    parent: Group,
    proceduralFactory: () => ProceduralSpacecraftHandle,
    targetExtent: number,
    groundAlign: boolean,
  ): MountedModelSlot {
    const container = new Group();
    container.name = `slot:${slot}`;
    parent.add(container);

    const slotState: MountedModelSlot = {
      container,
      proceduralHandle: null,
      loadedClone: null,
      targetExtent,
      groundAlign,
    };

    const cached = this.cachedModels.get(slot);
    if (cached) {
      const clone = cached.clone(true);
      normalizeObjectScale(clone, targetExtent, groundAlign);
      container.add(clone);
      slotState.loadedClone = clone;
    } else {
      const handle = proceduralFactory();
      normalizeObjectScale(handle.group, targetExtent, groundAlign);
      container.add(handle.group);
      slotState.proceduralHandle = handle;
    }

    return slotState;
  }

  private disposeMountedSlot(slot: MountedModelSlot | null): void {
    if (!slot) return;
    if (slot.proceduralHandle) {
      slot.container.remove(slot.proceduralHandle.group);
      slot.proceduralHandle.dispose();
      slot.proceduralHandle = null;
    }
    if (slot.loadedClone) {
      slot.container.remove(slot.loadedClone);
      disposeObject3DTree(slot.loadedClone);
      slot.loadedClone = null;
    }
    slot.container.parent?.remove(slot.container);
  }

  private disposeQualityResources(): void {
    this.disposeMountedSlot(this.issOrbitSlot);
    this.issOrbitSlot = null;
    this.disposeMountedSlot(this.relayProbeSlot);
    this.relayProbeSlot = null;
    this.disposeMountedSlot(this.observatorySlot);
    this.observatorySlot = null;

    if (this.galaxyAssembly) {
      this.scene.remove(this.galaxyAssembly.group);
      this.galaxyAssembly.dispose();
      this.galaxyAssembly = null;
    }

    if (this.starshipRig) {
      this.scene.remove(this.starshipRig.group);
      this.starshipRig.dispose();
      this.starshipRig = null;
      this.starshipGlbApplied = false;
    }

    if (this.earthLandmarkPins) {
      this.earthLandmarkPins.dispose();
      this.earthLandmarkPins = null;
    }

    if (this.starPoints) {
      this.starPoints.geometry.dispose();
      this.starPoints = null;
    }
    this.starMaterial = null;
    this.brightSpikeGroup = null;
    this.brightSpikeEntries = [];

    if (this.constellationLines) {
      this.constellationLines.geometry.dispose();
      this.constellationLines = null;
    }
    this.constellationMaterial = null;

    if (this.coastlineLines) {
      this.coastlineLines.geometry.dispose();
      this.coastlineLines = null;
    }
    this.coastlineMaterial = null;

    if (this.asteroidTrailsLine) {
      this.asteroidTrailsLine.geometry.dispose();
      this.asteroidTrailsLine = null;
      this.asteroidTrailsVertexCapacity = 0;
    }

    if (this.solarMoonGeo) {
      this.solarMoonGeo.dispose();
      this.solarMoonGeo = null;
    }

    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    this.disposableGeometries = [];

    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.disposableMaterials = [];

    if (this.cockpit) {
      this.camera.remove(this.cockpit.group);
      this.cockpit.dispose();
    }
    if (this.asteroidBank) {
      this.asteroidBank.dispose();
    }
    if (this.celestialMeshes) {
      this.celestialMeshes.dispose();
    }
    if (this.textures) {
      disposeTextureBank(this.textures);
    }

    clearGroup(this.celestialGroup);
    clearGroup(this.earthGroup);
    clearGroup(this.surfaceGroup);
    clearGroup(this.bodiesGroup);
    clearGroup(this.solarGroup);

    this.bodyVisuals.clear();
    this.solarPlanets.clear();
    this.solarMoons.clear();
    this.deepSkyEntries = [];
    this.orbitAsteroidPool = [];
    this.skyAsteroidPool = [];
    this.earthAtmoMaterial = null;
    this.solarCoronaInnerMat = null;
    this.solarCoronaOuterMat = null;
    this.milkyWayBgMesh = null;
    this.milkyWayBgMaterial = null;

    this.loadedStarsRef = null;
    this.loadedConstellationsRef = null;
    this.loadedCoastlinesRef = null;
  }

  private buildQualityResources(): void {
    const tier: TextureQualityTier = this.quality;
    const meshPreset = this.profile.meshPreset;
    const cockpitDetail: CockpitDetailLevel = this.profile.meshPreset;
    const spacecraftTier: SpacecraftDetailTier = this.profile.meshPreset;

    const coastlines = this.coastlinesTextureRef && this.coastlinesTextureRef.length > 0
      ? this.coastlinesTextureRef
      : undefined;

    this.textures = createProceduralTextureBank(tier, coastlines);
    if (coastlines) {
      this.coastlinesTextureApplied = true;
    }

    this.celestialMeshes = createCelestialMeshCatalog({
      preset: meshPreset,
      unitRadius: 1,
      saturnRingInnerRatio: 1.42,
      saturnRingOuterRatio: 2.38,
    });

    this.cockpit = createNasaPunkCockpit({
      detail: cockpitDetail,
      scale: 1,
      cockpitHullTextures: this.texturePack.loadPbrSet('cockpitHull'),
      ceramicPanelTextures: this.texturePack.loadPbrSet('ceramicPanel'),
    });
    this.cockpit.setVisible(false);
    this.camera.add(this.cockpit.group);

    this.buildDeepSpaceEnvironment();
    this.buildEarthGroup(spacecraftTier);
    this.buildSurfaceGroup();
    this.buildSolarBodies();
    this.buildSolarSystemOrrery();
    this.buildAsteroidResources(meshPreset);

    this.galaxyAssembly = new LivingGalaxyAssembly({
      diskRadius: GALAXY_DISK_RADIUS,
      starBuffers: generateLivingGalaxyBuffers(this.profile.galaxyStarCount),
      nebulae: generateGalaxyNebulaClouds(this.profile.galaxyNebulaCount),
      landmarks: GALAXY_LANDMARKS,
      glowTexture: this.glowTexture,
      galaxySpiralTex: this.textures.galaxySpiral,
      showGrid: true,
      pixelRatio: this.dpr,
      scaleRingsLy: GALAXY_SCALE_RINGS_LY,
    });
    this.galaxyAssembly.group.visible = false;
    this.scene.add(this.galaxyAssembly.group);

    const cachedShip = this.cachedModels.get('explorerStarship');
    const initialShipModel = cachedShip
      ? cachedShip.clone(true)
      : createProceduralStarshipModel(spacecraftTier).group;
    this.starshipGlbApplied = Boolean(cachedShip);
    this.starshipRig = new StarshipVisualRig({
      model: initialShipModel,
      ownedModel: true,
      targetLength: 2.8,
      enableWarpStreaks: this.profile.enableWarpStreaks,
    });
    this.starshipRig.group.visible = false;
    this.scene.add(this.starshipRig.group);

    this.applyCachedRealTextures();
  }

  private applyCachedRealTextures(): void {
    if (!this.planetTextureLoader || !this.profile.enableRealPlanetTextures) return;
    const slots: PlanetTextureSlot[] = [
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
    for (const slot of slots) {
      if (this.planetTextureLoader.getLoaded(slot)) {
        this.applyRealTexture(slot);
      }
    }
  }

  private applyRealTexture(slot: PlanetTextureSlot): void {
    const tex = this.planetTextureLoader?.getLoaded(slot);
    if (!tex || !this.profile.enableRealPlanetTextures) return;

    const solarEarth = this.solarPlanets.get('Earth');
    const solarEarthMat =
      solarEarth?.material instanceof ShaderMaterial ? solarEarth.material : null;

    if (slot === 'earthDay') {
      if (this.earthMaterial?.uniforms?.uDayMap) {
        this.earthMaterial.uniforms.uDayMap.value = tex;
      }
      if (solarEarthMat?.uniforms?.uDayMap) {
        solarEarthMat.uniforms.uDayMap.value = tex;
      }
      return;
    }
    if (slot === 'earthNight') {
      if (this.earthMaterial?.uniforms?.uNightMap) {
        this.earthMaterial.uniforms.uNightMap.value = tex;
      }
      if (solarEarthMat?.uniforms?.uNightMap) {
        solarEarthMat.uniforms.uNightMap.value = tex;
      }
      return;
    }
    if (slot === 'earthNormal') {
      const enabled = this.profile.enableNormalMaps ? 1 : 0;
      if (this.earthMaterial?.uniforms?.uNormalMap) {
        this.earthMaterial.uniforms.uNormalMap.value = tex;
        this.earthMaterial.uniforms.uHasNormalMap.value = enabled;
      }
      if (solarEarthMat?.uniforms?.uNormalMap) {
        solarEarthMat.uniforms.uNormalMap.value = tex;
        solarEarthMat.uniforms.uHasNormalMap.value = enabled;
      }
      return;
    }
    if (slot === 'earthSpecular') {
      if (this.earthMaterial?.uniforms?.uSpecularMap) {
        this.earthMaterial.uniforms.uSpecularMap.value = tex;
      }
      if (solarEarthMat?.uniforms?.uSpecularMap) {
        solarEarthMat.uniforms.uSpecularMap.value = tex;
      }
      return;
    }
    if (slot === 'earthClouds') {
      if (this.earthMaterial?.uniforms?.uCloudMap) {
        this.earthMaterial.uniforms.uCloudMap.value = tex;
      }
      if (solarEarthMat?.uniforms?.uCloudMap) {
        solarEarthMat.uniforms.uCloudMap.value = tex;
      }
      return;
    }
    if (slot === 'milkyWayBg') {
      if (this.milkyWayBgMaterial && this.milkyWayBgMesh) {
        this.milkyWayBgMaterial.map = tex;
        this.milkyWayBgMaterial.needsUpdate = true;
        this.milkyWayBgMesh.visible = true;
      }
      return;
    }
    if (slot === 'sun') {
      const sunBody = this.bodyVisuals.get('Sun');
      if (sunBody) {
        if (sunBody.material instanceof ShaderMaterial && sunBody.material.uniforms.uBaseMap) {
          sunBody.material.uniforms.uBaseMap.value = tex;
        } else if (sunBody.material instanceof MeshBasicMaterial) {
          sunBody.material.map = tex;
          sunBody.material.needsUpdate = true;
        }
      }
      if (this.solarSunMaterial instanceof ShaderMaterial && this.solarSunMaterial.uniforms.uBaseMap) {
        this.solarSunMaterial.uniforms.uBaseMap.value = tex;
      } else if (this.solarSunMaterial instanceof MeshBasicMaterial) {
        this.solarSunMaterial.map = tex;
        this.solarSunMaterial.needsUpdate = true;
      }
      return;
    }
    if (slot === 'moon') {
      const moonBody = this.bodyVisuals.get('Moon');
      if (moonBody?.material instanceof MeshStandardMaterial) {
        moonBody.material.map = tex;
        moonBody.material.bumpMap = null;
        moonBody.material.needsUpdate = true;
      }
      const solarMoon = this.solarMoons.get('Moon');
      if (solarMoon?.material instanceof MeshStandardMaterial) {
        solarMoon.material.map = tex;
        solarMoon.material.needsUpdate = true;
      }
      return;
    }
    if (slot === 'saturnRing') {
      const saturnBody = this.bodyVisuals.get('Saturn');
      if (saturnBody?.ringMaterial) {
        saturnBody.ringMaterial.map = tex;
        saturnBody.ringMaterial.needsUpdate = true;
      }
      const saturnSolar = this.solarPlanets.get('Saturn');
      if (saturnSolar?.ringMaterial) {
        if (
          saturnSolar.ringMaterial instanceof ShaderMaterial &&
          saturnSolar.ringMaterial.uniforms.uRingMap
        ) {
          saturnSolar.ringMaterial.uniforms.uRingMap.value = tex;
        } else if (
          saturnSolar.ringMaterial instanceof MeshBasicMaterial ||
          saturnSolar.ringMaterial instanceof MeshStandardMaterial
        ) {
          saturnSolar.ringMaterial.map = tex;
          saturnSolar.ringMaterial.needsUpdate = true;
        }
      }
      return;
    }

    const bodyId = PLANET_SLOT_TO_BODY_ID[slot];
    if (!bodyId) return;
    const bv = this.bodyVisuals.get(bodyId);
    if (bv?.material instanceof MeshStandardMaterial || bv?.material instanceof MeshBasicMaterial) {
      bv.material.map = tex;
      bv.material.needsUpdate = true;
    }
    const pv = this.solarPlanets.get(bodyId);
    if (pv) {
      if (pv.material instanceof ShaderMaterial && pv.material.uniforms.uMap) {
        pv.material.uniforms.uMap.value = tex;
      } else if (
        pv.material instanceof MeshBasicMaterial ||
        pv.material instanceof MeshStandardMaterial
      ) {
        pv.material.map = tex;
        pv.material.needsUpdate = true;
      }
    }
  }

  private buildDeepSpaceEnvironment(): void {
    const bgGeo = this.trackGeometry(new SphereGeometry(SKY_RADIUS + 26, 32, 20));
    this.milkyWayBgMaterial = this.trackMaterial(
      new MeshBasicMaterial({
        color: 0xffffff,
        side: BackSide,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    this.milkyWayBgMesh = new Mesh(bgGeo, this.milkyWayBgMaterial);
    this.milkyWayBgMesh.name = 'sky:milkyway-bg';
    this.milkyWayBgMesh.renderOrder = -20;
    this.milkyWayBgMesh.visible = false;
    this.celestialGroup.add(this.milkyWayBgMesh);

    const mwSamples = generateMilkyWaySamples(this.profile.milkyWayCount);
    const positions = new Float32Array(mwSamples.length * 3);
    const colors = new Float32Array(mwSamples.length * 3);
    const sizes = new Float32Array(mwSamples.length);
    const alphas = new Float32Array(mwSamples.length);
    const tmp = new Color();

    for (let i = 0; i < mwSamples.length; i++) {
      const s = mwSamples[i];
      positions[i * 3] = s.eqDir.x * (SKY_RADIUS + 12);
      positions[i * 3 + 1] = s.eqDir.y * (SKY_RADIUS + 12);
      positions[i * 3 + 2] = s.eqDir.z * (SKY_RADIUS + 12);
      tmp.set(s.tintHex);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
      sizes[i] = s.size;
      alphas[i] = s.alpha;
    }

    const mwGeo = this.trackGeometry(new BufferGeometry());
    mwGeo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    mwGeo.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    mwGeo.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    mwGeo.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1));

    this.milkyWayMaterial = this.trackMaterial(
      new ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: this.dpr },
          uAlphaScale: { value: 1.0 },
          uSprite: { value: this.glowTexture },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aSize;
          attribute float aAlpha;
          attribute vec3 aColor;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vColor = aColor;
            vAlpha = aAlpha;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = clamp(aSize * 6.5 * uPixelRatio, 4.0, 34.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uSprite;
          uniform float uAlphaScale;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec4 tex = texture2D(uSprite, gl_PointCoord);
            float alpha = tex.a * vAlpha * uAlphaScale;
            if (alpha < 0.004) discard;
            gl_FragColor = vec4(vColor * tex.rgb, alpha);
            #include <colorspace_fragment>
          }
        `,
      }),
    );

    this.milkyWayPoints = new Points(mwGeo, this.milkyWayMaterial);
    this.celestialGroup.add(this.milkyWayPoints);

    this.deepSkyGroup = new Group();
    this.deepSkyEntries = [];

    for (const meta of DEEP_SKY_OBJECTS) {
      const tex =
        meta.style === 'snr'
          ? this.textures.supernovaRemnant
          : meta.style === 'galaxy'
            ? this.textures.galaxySpiral
            : this.textures.nebulaCloud;
      const mat = this.trackMaterial(
        new SpriteMaterial({
          map: tex,
          color: meta.colorPrimary,
          transparent: true,
          opacity: 0.78,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const sprite = new Sprite(mat);
      const dir = raDecToEquatorialVec3(meta.raHours, meta.decDeg, 1);
      sprite.position.set(
        dir.x * DEEP_SKY_RADIUS,
        dir.y * DEEP_SKY_RADIUS,
        dir.z * DEEP_SKY_RADIUS,
      );
      sprite.scale.setScalar(meta.angularSize);
      this.deepSkyGroup.add(sprite);
      this.deepSkyEntries.push({
        meta,
        eqDir: new Vector3(dir.x, dir.y, dir.z),
        sprite,
      });
    }
    this.celestialGroup.add(this.deepSkyGroup);

    this.brightSpikeGroup = new Group();
    this.celestialGroup.add(this.brightSpikeGroup);
  }

  private buildCityMarker(hexColor: number, ringInner: number, ringOuter: number): Group {
    const group = new Group();
    const beaconGeo = this.trackGeometry(new OctahedronGeometry(0.14, 0));
    const beaconMat = this.trackMaterial(new MeshBasicMaterial({ color: hexColor }));
    const beacon = new Mesh(beaconGeo, beaconMat);
    group.add(beacon);

    const ringGeo = this.trackGeometry(new RingGeometry(ringInner, ringOuter, 24));
    const ringMat = this.trackMaterial(
      new MeshBasicMaterial({
        color: hexColor,
        side: DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    const ring = new Mesh(ringGeo, ringMat);
    ring.name = 'surface-ring';
    group.add(ring);

    return group;
  }

  private buildEarthGroup(spacecraftTier: SpacecraftDetailTier): void {
    const earthGeo = this.celestialMeshes.getBodyGeometry('Earth');
    const isRich = this.quality !== 'low';

    this.earthMaterial = this.trackMaterial(
      createEarthShaderMaterial({
        dayMap: this.textures.earthSurface,
        nightMap: this.textures.earthNightLights,
        cloudMap: this.textures.earthClouds,
        specularMap: this.textures.earthSpecular,
        sunDir: new Vector3(1, 0.2, 0.3),
        enableCityLights: this.profile.enableCityLights,
        enableClouds: this.profile.enableClouds,
        enableSpecular: isRich,
        cloudOpacity: 0.44,
        papercraftMode: false,
      }),
    );
    const earthMesh = new Mesh(earthGeo, this.earthMaterial);
    earthMesh.scale.setScalar(EARTH_RADIUS);
    this.earthGroup.add(earthMesh);

    if (isRich) {
      this.earthAtmoMaterial = this.trackMaterial(
        createAtmosphereShellMaterial({
          dayColor: 0x4da6ff,
          twilightColor: 0xff7b42,
          power: 3.4,
          intensity: this.quality === 'high' ? 0.9 : 0.72,
          sunDir: new Vector3(1, 0.2, 0.3),
        }),
      );
      const atmoMesh = new Mesh(earthGeo, this.earthAtmoMaterial);
      atmoMesh.scale.setScalar(EARTH_RADIUS * 1.075);
      this.earthGroup.add(atmoMesh);
    } else {
      const atmosHalo = new Sprite(
        this.trackMaterial(
          new SpriteMaterial({
            map: this.glowTexture,
            color: 0x1fc8d4,
            transparent: true,
            opacity: 0.22,
            blending: AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      atmosHalo.scale.setScalar(EARTH_RADIUS * 2.42);
      this.earthGroup.add(atmosHalo);
    }

    const minorGridGeo = this.trackGeometry(
      buildGraticuleGeometry(EARTH_RADIUS + 0.025, 15, false),
    );
    const minorGridMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x4a647a,
        transparent: true,
        opacity: 0.14,
      }),
    );
    this.earthMinorGrid = new LineSegments(minorGridGeo, minorGridMat);
    this.earthGroup.add(this.earthMinorGrid);

    const majorGridGeo = this.trackGeometry(
      buildGraticuleGeometry(EARTH_RADIUS + 0.03, 15, true),
    );
    const majorGridMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x4a647a,
        transparent: true,
        opacity: 0.3,
      }),
    );
    this.earthMajorGrid = new LineSegments(majorGridGeo, majorGridMat);
    this.earthGroup.add(this.earthMajorGrid);

    this.observerMarker = this.buildCityMarker(0x1fc8d4, 0.18, 0.26);
    this.brasiliaMarker = this.buildCityMarker(0xe8b024, 0.2, 0.28);
    this.positionMarkerOnGlobe(
      this.brasiliaMarker,
      BRAZIL_CAPITAL.lat,
      BRAZIL_CAPITAL.lon,
      EARTH_RADIUS + 0.05,
    );
    this.earthGroup.add(this.observerMarker, this.brasiliaMarker);

    // Subtle 3D instanced pins for global Earth landmarks ("Google Earth" view)
    const pinGeo = this.trackGeometry(new OctahedronGeometry(0.088, 0));
    const pinMat = this.trackMaterial(
      new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.earthLandmarkPins = new InstancedMesh(
      pinGeo,
      pinMat,
      EARTH_LANDMARKS.length,
    );
    this.earthLandmarkPins.name = 'earth:landmark-pins';
    const pinDummy = new Object3D();
    const pinColor = new Color();
    for (let i = 0; i < EARTH_LANDMARKS.length; i++) {
      const lm = EARTH_LANDMARKS[i];
      const p = latLonToGlobeVec3(lm.lat, lm.lon, EARTH_RADIUS + 0.06);
      pinDummy.position.set(p.x, p.y, p.z);
      this.tmpNormal.set(p.x, p.y, p.z).normalize();
      pinDummy.quaternion.setFromUnitVectors(Y_AXIS, this.tmpNormal);
      const isSpecial = lm.category === 'observatory' || lm.category === 'spaceport';
      pinDummy.scale.set(
        isSpecial ? 1.15 : 0.9,
        isSpecial ? 1.7 : 1.2,
        isSpecial ? 1.15 : 0.9,
      );
      pinDummy.updateMatrix();
      this.earthLandmarkPins.setMatrixAt(i, pinDummy.matrix);
      pinColor.set(LANDMARK_CATEGORY_COLORS[lm.category]);
      this.earthLandmarkPins.setColorAt(i, pinColor);
    }
    this.earthLandmarkPins.instanceMatrix.needsUpdate = true;
    if (this.earthLandmarkPins.instanceColor) {
      this.earthLandmarkPins.instanceColor.needsUpdate = true;
    }
    this.earthGroup.add(this.earthLandmarkPins);

    // Inclined 51.64° 3D ISS orbital track ring around Earth
    const trackGeo = this.trackGeometry(new BufferGeometry());
    trackGeo.setAttribute(
      'position',
      new Float32BufferAttribute(new Float32Array(ISS_TRACK_SEGMENTS * 3), 3),
    );
    const trackMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x2ecc8f,
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.issOrbitTrackRing = new LineLoop(trackGeo, trackMat);
    this.issOrbitTrackRing.name = 'iss:orbit-track-51.6';
    this.issOrbitTrackRing.visible = false;

    // Live ISS 3D model + nadir beam + ground footprint ring
    this.issOrbitGroup = new Group();
    this.issOrbitSlot = this.mountSpacecraftSlot(
      'issStation',
      this.issOrbitGroup,
      () => createProceduralIssModel(spacecraftTier),
      1.15,
      false,
    );
    this.issOrbitGroup.visible = false;

    const nadirGeo = this.trackGeometry(new BufferGeometry());
    nadirGeo.setAttribute(
      'position',
      new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3),
    );
    const nadirMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x2ecc8f,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.issNadirLine = new Line(nadirGeo, nadirMat);
    this.issNadirLine.visible = false;

    const footGeo = this.trackGeometry(new RingGeometry(0.14, 0.22, 24));
    const footMat = this.trackMaterial(
      new MeshBasicMaterial({
        color: 0x2ecc8f,
        side: DoubleSide,
        transparent: true,
        opacity: 0.72,
      }),
    );
    this.issFootprintRing = new Mesh(footGeo, footMat);
    this.issFootprintRing.visible = false;

    // Deep-Space Relay Probe (probe:relay-01) orbiting Earth at ~22 units
    this.relayProbeGroup = new Group();
    this.relayProbeSlot = this.mountSpacecraftSlot(
      'deepSpaceProbe',
      this.relayProbeGroup,
      () => createProceduralProbeModel(spacecraftTier),
      1.1,
      false,
    );
    const probeRingGeo = this.trackGeometry(new RingGeometry(0.68, 0.76, 32));
    probeRingGeo.rotateX(-Math.PI / 2);
    const probeRingMat = this.trackMaterial(
      new MeshBasicMaterial({
        color: 0x1fc8d4,
        side: DoubleSide,
        transparent: true,
        opacity: 0.52,
      }),
    );
    this.relayProbeBeaconRing = new Mesh(probeRingGeo, probeRingMat);
    this.relayProbeGroup.add(this.relayProbeBeaconRing);

    this.earthGroup.add(
      this.issOrbitGroup,
      this.issOrbitTrackRing,
      this.issNadirLine,
      this.issFootprintRing,
      this.relayProbeGroup,
    );
  }

  private buildSurfaceGroup(): void {
    const domeGeo = this.celestialMeshes.getSkyDomeGeometry();
    this.skyDomeMaterial = this.trackMaterial(
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: {
          uZenithColor: { value: new Color('#030712') },
          uHorizonColor: { value: new Color('#0b1733') },
          uBelowColor: { value: new Color('#03060f') },
          uSunDir: { value: new Vector3(0, 0.3, -1) },
          uSunGlowColor: { value: new Color('#ff9e5e') },
          uSunGlowStrength: { value: 0.0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vLocalDir;
          void main() {
            vLocalDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenithColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uBelowColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunGlowColor;
          uniform float uSunGlowStrength;
          varying vec3 vLocalDir;
          void main() {
            float y = vLocalDir.y;
            vec3 col = y >= 0.0
              ? mix(uHorizonColor, uZenithColor, pow(clamp(y, 0.0, 1.0), 0.65))
              : mix(uHorizonColor, uBelowColor, smoothstep(0.0, -0.15, y));
            if (uSunGlowStrength > 0.005 && y > -0.05) {
              vec3 d = normalize(vLocalDir);
              vec3 s = normalize(uSunDir);
              float sunDot = max(dot(d, s), 0.0);
              float horizonBand = exp(-max(y, 0.0) * 5.2);
              float rayleigh = pow(sunDot, 4.0) * horizonBand * uSunGlowStrength;
              float mie = pow(sunDot, 22.0) * (0.35 + 0.65 * horizonBand) * uSunGlowStrength * 0.65;
              col += uSunGlowColor * (rayleigh + mie);
            }
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    const dome = new Mesh(domeGeo, this.skyDomeMaterial);
    dome.scale.setScalar(480);
    dome.renderOrder = -10;
    this.surfaceGroup.add(dome);

    const groundGeo = this.trackGeometry(new CircleGeometry(240, 48));
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = this.trackMaterial(new MeshBasicMaterial({ color: 0x0a0d12 }));
    const ground = new Mesh(groundGeo, groundMat);
    ground.position.y = -0.15;
    ground.renderOrder = -5;
    this.surfaceGroup.add(ground);

    const { grid, horizon, altGuides } = buildSurfaceGridGeometry(HORIZON_RADIUS);
    this.trackGeometry(grid);
    this.trackGeometry(horizon);
    this.trackGeometry(altGuides);

    const gridMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x3b4d5e,
        transparent: true,
        opacity: 0.26,
      }),
    );
    const horizonMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x1fc8d4,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const altMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x6b8299,
        transparent: true,
        opacity: 0.11,
      }),
    );

    this.surfaceGridLines = new LineSegments(grid, gridMat);
    this.surfaceHorizonLines = new LineSegments(horizon, horizonMat);
    this.surfaceAltGuidesLines = new LineSegments(altGuides, altMat);

    // Architectural Observatory Dome on NE horizon ridge
    this.observatoryAnchor = new Group();
    const obsPos = altAzToLocalVec3(0, OBSERVATORY_AZIMUTH_DEG, OBSERVATORY_DISTANCE);
    this.observatoryAnchor.position.set(obsPos.x, -0.15, obsPos.z);
    this.observatoryAnchor.lookAt(0, -0.15, 0);
    this.observatorySlot = this.mountSpacecraftSlot(
      'observatoryDome',
      this.observatoryAnchor,
      () => createProceduralObservatoryModel(),
      7.2,
      true,
    );

    this.surfaceGroup.add(
      this.surfaceGridLines,
      this.surfaceHorizonLines,
      this.surfaceAltGuidesLines,
      this.observatoryAnchor,
    );
  }

  private buildSolarBodies(): void {
    const saturnRingGeo = this.celestialMeshes.getSaturnRingGeometry();
    const uranusRingGeo = this.trackGeometry(
      createUranusRingGeometry(1.38, 1.82, this.profile.meshPreset),
    );

    const bodyIds = [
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

    for (const id of bodyIds) {
      const group = new Group();
      const radius = BODY_VISUAL_RADIUS[id] ?? 2.5;
      const color = BODY_COLORS[id] ?? '#ffffff';
      const tex =
        id === 'Sun'
          ? this.textures.sun
          : id === 'Moon'
            ? this.textures.moon
            : this.textures.planets[id];

      const bodyGeo = this.celestialMeshes.getBodyGeometry(id as CelestialBodyMeshId);
      let sphereMat: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial;
      if (id === 'Sun') {
        sphereMat =
          this.profile.enableSunPlasma
            ? this.trackMaterial(createSunPlasmaMaterial(this.textures.sun))
            : this.trackMaterial(
                new MeshBasicMaterial({
                  color: tex ? '#ffffff' : color,
                  map: tex,
                }),
              );
      } else {
        sphereMat = this.trackMaterial(
          new MeshStandardMaterial({
            color: tex ? '#ffffff' : color,
            map: tex,
            ...(id === 'Moon'
              ? { bumpMap: this.textures.moonBump, bumpScale: 0.08 }
              : {}),
            roughness: 0.88,
            metalness: 0.04,
            flatShading: false,
            emissive: new Color(color),
            emissiveIntensity: 0.14,
          }),
        );
      }

      const sphere = new Mesh(bodyGeo, sphereMat);
      sphere.name = 'body-sphere';
      sphere.scale.setScalar(radius);
      group.add(sphere);

      const glowMat = this.trackMaterial(
        new SpriteMaterial({
          map: this.glowTexture,
          color,
          transparent: true,
          opacity: id === 'Sun' ? 0.44 : 0.24,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const glow = new Sprite(glowMat);
      glow.scale.setScalar(radius * (id === 'Sun' ? 3.8 : 2.8));
      group.add(glow);

      let bodyRingMat: MeshStandardMaterial | MeshBasicMaterial | null = null;
      if (id === 'Saturn') {
        const ringMat = this.trackMaterial(
          new MeshStandardMaterial({
            color: '#ffffff',
            map: this.textures.saturnRing,
            side: DoubleSide,
            transparent: true,
            opacity: 0.92,
            roughness: 0.9,
            metalness: 0.0,
            emissive: new Color('#3a3326'),
            emissiveIntensity: 0.35,
            flatShading: false,
          }),
        );
        bodyRingMat = ringMat;
        const ring = new Mesh(saturnRingGeo, ringMat);
        ring.scale.setScalar(radius);
        ring.rotation.set(1.15, 0.2, 0.25);
        group.add(ring);
      } else if (id === 'Uranus') {
        const uRingMat = this.trackMaterial(
          new MeshBasicMaterial({
            color: '#ffffff',
            map: this.textures.uranusRing,
            side: DoubleSide,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
          }),
        );
        bodyRingMat = uRingMat;
        const ring = new Mesh(uranusRingGeo, uRingMat);
        ring.scale.setScalar(radius);
        ring.rotation.set(0.15, 0.2, Math.PI * 0.46);
        group.add(ring);
      }

      this.bodiesGroup.add(group);
      this.bodyVisuals.set(id, { group, radius, material: sphereMat, ringMaterial: bodyRingMat });
    }

    // Surface mode ISS marker
    this.issSkyMarker = new Group();
    const issMat = this.trackMaterial(new MeshBasicMaterial({ color: 0x2ecc8f }));
    const issCore = new Mesh(
      this.trackGeometry(new OctahedronGeometry(1.6, 0)),
      issMat,
    );
    const issBar = new Mesh(
      this.trackGeometry(new BoxGeometry(5.5, 0.4, 1.4)),
      issMat,
    );
    const issGlow = new Sprite(
      this.trackMaterial(
        new SpriteMaterial({
          map: this.glowTexture,
          color: 0x2ecc8f,
          transparent: true,
          opacity: 0.48,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    issGlow.scale.setScalar(11);
    this.issSkyMarker.add(issCore, issBar, issGlow);
    this.issSkyMarker.visible = false;
    this.bodiesGroup.add(this.issSkyMarker);
  }

  private buildSolarSystemOrrery(): void {
    const sunGeo = this.celestialMeshes.getBodyGeometry('Sun');
    this.solarSunMaterial = this.profile.enableSunPlasma
      ? this.trackMaterial(createSunPlasmaMaterial(this.textures.sun))
      : this.trackMaterial(
          new MeshBasicMaterial({
            color: '#ffffff',
            map: this.textures.sun,
          }),
        );
    this.solarSunMesh = new Mesh(sunGeo, this.solarSunMaterial);
    this.solarSunMesh.scale.setScalar(SOLAR_SUN_RADIUS);
    this.solarGroup.add(this.solarSunMesh);

    if (this.quality !== 'low') {
      // Soft radial additive glow layers (zero hard concentric edges).
      const innerGlow = new Sprite(
        this.trackMaterial(
          new SpriteMaterial({
            map: this.glowTexture,
            color: 0xffd27a,
            transparent: true,
            opacity: this.quality === 'high' ? 0.68 : 0.56,
            blending: AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      innerGlow.scale.setScalar(SOLAR_SUN_RADIUS * 3.6);
      this.solarGroup.add(innerGlow);

      const outerGlow = new Sprite(
        this.trackMaterial(
          new SpriteMaterial({
            map: this.glowTexture,
            color: 0xff6a18,
            transparent: true,
            opacity: this.quality === 'high' ? 0.36 : 0.28,
            blending: AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      outerGlow.scale.setScalar(SOLAR_SUN_RADIUS * 5.8);
      this.solarGroup.add(outerGlow);
    } else {
      const sunGlow = new Sprite(
        this.trackMaterial(
          new SpriteMaterial({
            map: this.glowTexture,
            color: 0xffc857,
            transparent: true,
            opacity: 0.55,
            blending: AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      sunGlow.scale.setScalar(SOLAR_SUN_RADIUS * 3.8);
      this.solarGroup.add(sunGlow);
    }

    const refPoses = computeSolarSystemOrbits(new Date());
    const saturnRingGeo = this.celestialMeshes.getSaturnRingGeometry();
    const uranusRingGeo = this.trackGeometry(
      createUranusRingGeometry(1.38, 1.85, this.profile.meshPreset),
    );
    const orbitMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x3b5875,
        transparent: true,
        opacity: 0.32,
      }),
    );

    for (const pose of refPoses) {
      const orbitPts = computeOrbitEllipsePoints(pose.orbitalRadiusScene, 96);
      const orbitVerts = new Float32Array(orbitPts.length * 3);
      for (let i = 0; i < orbitPts.length; i++) {
        orbitVerts[i * 3] = orbitPts[i].x;
        orbitVerts[i * 3 + 1] = orbitPts[i].y;
        orbitVerts[i * 3 + 2] = orbitPts[i].z;
      }
      const orbitGeo = this.trackGeometry(new BufferGeometry());
      orbitGeo.setAttribute('position', new Float32BufferAttribute(orbitVerts, 3));
      const orbitRing = new LineLoop(orbitGeo, orbitMat);
      this.solarGroup.add(orbitRing);

      const group = new Group();
      const tiltGroup = new Group();
      tiltGroup.rotation.z = pose.axialTiltDeg * DEG2RAD;
      group.add(tiltGroup);

      const bodyGeo = this.celestialMeshes.getBodyGeometry(
        pose.id as CelestialBodyMeshId,
      );
      const sunDir = new Vector3(1, 0, 0);
      let material: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial;
      let atmoMaterial: ShaderMaterial | null = null;
      let ringMaterial: ShaderMaterial | MeshBasicMaterial | MeshStandardMaterial | null = null;

      if (pose.id === 'Earth') {
        material = this.trackMaterial(
          createEarthShaderMaterial({
            dayMap: this.textures.earthSurface,
            nightMap: this.textures.earthNightLights,
            cloudMap: this.textures.earthClouds,
            specularMap: this.textures.earthSpecular,
            sunDir,
            enableCityLights: this.profile.enableCityLights,
            enableClouds: this.profile.enableClouds,
            enableSpecular: this.quality !== 'low',
            cloudOpacity: 0.44,
            papercraftMode: false,
          }),
        );
      } else if (this.quality !== 'low') {
        const tex = this.textures.planets[pose.id] ?? this.textures.moon;
        const isGasGiant = pose.id === 'Jupiter' || pose.id === 'Saturn';
        material = this.trackMaterial(
          createPlanetLitShaderMaterial({
            map: tex,
            sunDir,
            rimColor: PLANET_ATMO_COLORS[pose.id]?.day ?? 0x7cb8ff,
            rimStrength: 0.24,
            bandFlowSpeed: isGasGiant ? 0.008 : 0,
          }),
        );
      } else {
        const tex = this.textures.planets[pose.id] ?? this.textures.moon;
        material = this.trackMaterial(
          new MeshBasicMaterial({
            color: '#ffffff',
            map: tex,
          }),
        );
      }

      const sphere = new Mesh(bodyGeo, material);
      sphere.scale.setScalar(pose.visualRadius);
      tiltGroup.add(sphere);

      const atmoSpec = PLANET_ATMO_COLORS[pose.id];
      if (atmoSpec && this.quality !== 'low') {
        atmoMaterial = this.trackMaterial(
          createAtmosphereShellMaterial({
            dayColor: atmoSpec.day,
            twilightColor: atmoSpec.twilight,
            power: atmoSpec.power,
            intensity: atmoSpec.intensity * (this.quality === 'high' ? 0.92 : 0.74),
            sunDir,
          }),
        );
        const atmoMesh = new Mesh(bodyGeo, atmoMaterial);
        atmoMesh.scale.setScalar(pose.visualRadius * 1.075);
        tiltGroup.add(atmoMesh);
      }

      if (pose.id === 'Saturn') {
        if (this.quality !== 'low') {
          ringMaterial = this.trackMaterial(
            createSaturnRingShaderMaterial({
              ringMap: this.textures.saturnRing,
              planetCenter: new Vector3(0, 0, 0),
              planetRadius: pose.visualRadius,
              sunDir,
              enablePlanetShadow: this.profile.enableRingShadows,
            }),
          );
        } else {
          ringMaterial = this.trackMaterial(
            new MeshBasicMaterial({
              color: '#ffffff',
              map: this.textures.saturnRing,
              side: DoubleSide,
              transparent: true,
              opacity: 0.88,
              depthWrite: false,
            }),
          );
        }
        const ring = new Mesh(saturnRingGeo, ringMaterial);
        ring.scale.setScalar(pose.visualRadius);
        ring.rotation.x = Math.PI / 2;
        tiltGroup.add(ring);
      } else if (pose.id === 'Uranus') {
        ringMaterial = this.trackMaterial(
          new MeshBasicMaterial({
            color: '#ffffff',
            map: this.textures.uranusRing,
            side: DoubleSide,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          }),
        );
        const ring = new Mesh(uranusRingGeo, ringMaterial);
        ring.scale.setScalar(pose.visualRadius);
        ring.rotation.x = Math.PI / 2;
        tiltGroup.add(ring);
      }

      this.solarGroup.add(group);
      this.solarPlanets.set(pose.id, {
        id: pose.id,
        group,
        tiltGroup,
        sphere,
        material,
        atmoMaterial,
        ringMaterial,
        orbitRing,
        radius: pose.visualRadius,
      });
    }

    // Major moons (Earth's Moon + Galilean moons + Titan)
    this.solarMoonGeo = new SphereGeometry(
      1,
      this.quality === 'high' ? 20 : this.quality === 'medium' ? 14 : 10,
      this.quality === 'high' ? 14 : 10,
    );
    const refMoons = computeMajorMoonOffsets(new Date());
    for (const moon of refMoons) {
      const mat = this.trackMaterial(
        this.quality === 'low'
          ? new MeshBasicMaterial({ color: moon.color })
          : new MeshStandardMaterial({
              color: moon.color,
              ...(moon.id === 'Moon' ? { map: this.textures.moon } : {}),
              roughness: 0.9,
              metalness: 0.04,
            }),
      );
      const mesh = new Mesh(this.solarMoonGeo, mat);
      mesh.scale.setScalar(moon.visualRadius);
      mesh.visible = moon.id === 'Moon' || this.profile.enableGalileanMoons;
      this.solarGroup.add(mesh);
      this.solarMoons.set(moon.id, {
        id: moon.id,
        parentId: moon.parentId,
        mesh,
        material: mat,
      });
    }
  }

  private buildAsteroidResources(meshPreset: GraphicsTier): void {
    this.asteroidBank = createAsteroidVariantBank({
      preset: meshPreset,
      radius: 0.18,
      variantCount: 5,
      textures: {
        silicate: this.texturePack.loadPbrSet('asteroidSilicate'),
        metallic: this.texturePack.loadPbrSet('asteroidMetallic'),
        carbon: this.texturePack.loadPbrSet('asteroidCarbon'),
      },
    });
    this.asteroidPhaGlowMat = this.trackMaterial(
      new SpriteMaterial({
        map: this.glowTexture,
        color: 0xe85a24,
        transparent: true,
        opacity: 0.56,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.asteroidNormalGlowMat = this.trackMaterial(
      new SpriteMaterial({
        map: this.glowTexture,
        color: 0xe8b024,
        transparent: true,
        opacity: 0.44,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.asteroidTrailMat = this.trackMaterial(
      new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );

    this.asteroidsOrbitGroup = new Group();
    this.asteroidsSkyGroup = new Group();
    this.earthGroup.add(this.asteroidsOrbitGroup);
    this.bodiesGroup.add(this.asteroidsSkyGroup);
  }

  private rebuildTexturesWithCoastlines(coastlines: number[][]): void {
    if (!coastlines || coastlines.length === 0) return;
    if (coastlines === this.coastlinesTextureRef || this.coastlinesTextureApplied) return;

    this.coastlinesTextureRef = coastlines;
    this.coastlinesTextureApplied = true;

    const oldTextures = this.textures;
    this.textures = createProceduralTextureBank(this.quality, coastlines);

    // Update Earth shader uniforms in orbit view
    if (this.earthMaterial?.uniforms?.uDayMap) {
      this.earthMaterial.uniforms.uDayMap.value = this.textures.earthSurface;
      this.earthMaterial.uniforms.uNightMap.value = this.textures.earthNightLights;
      this.earthMaterial.uniforms.uCloudMap.value = this.textures.earthClouds;
      this.earthMaterial.uniforms.uSpecularMap.value = this.textures.earthSpecular;
    }

    // Update Solar System Earth + planets + rings + Sun + Moon
    const solarEarth = this.solarPlanets.get('Earth');
    if (solarEarth?.material instanceof ShaderMaterial && solarEarth.material.uniforms.uDayMap) {
      solarEarth.material.uniforms.uDayMap.value = this.textures.earthSurface;
      solarEarth.material.uniforms.uNightMap.value = this.textures.earthNightLights;
      solarEarth.material.uniforms.uCloudMap.value = this.textures.earthClouds;
      solarEarth.material.uniforms.uSpecularMap.value = this.textures.earthSpecular;
    }

    if (this.solarSunMaterial instanceof ShaderMaterial && this.solarSunMaterial.uniforms.uBaseMap) {
      this.solarSunMaterial.uniforms.uBaseMap.value = this.textures.sun;
    } else if (this.solarSunMaterial instanceof MeshBasicMaterial) {
      this.solarSunMaterial.map = this.textures.sun;
      this.solarSunMaterial.needsUpdate = true;
    }

    for (const [id, pv] of this.solarPlanets) {
      if (id === 'Earth') continue;
      const tex = this.textures.planets[id];
      if (tex) {
        if (pv.material instanceof ShaderMaterial && pv.material.uniforms.uMap) {
          pv.material.uniforms.uMap.value = tex;
        } else if (pv.material instanceof MeshBasicMaterial || pv.material instanceof MeshStandardMaterial) {
          pv.material.map = tex;
          pv.material.needsUpdate = true;
        }
      }
      if (id === 'Saturn' && pv.ringMaterial) {
        if (pv.ringMaterial instanceof ShaderMaterial && pv.ringMaterial.uniforms.uRingMap) {
          pv.ringMaterial.uniforms.uRingMap.value = this.textures.saturnRing;
        } else if (pv.ringMaterial instanceof MeshBasicMaterial || pv.ringMaterial instanceof MeshStandardMaterial) {
          pv.ringMaterial.map = this.textures.saturnRing;
          pv.ringMaterial.needsUpdate = true;
        }
      } else if (id === 'Uranus' && pv.ringMaterial instanceof MeshBasicMaterial) {
        pv.ringMaterial.map = this.textures.uranusRing;
        pv.ringMaterial.needsUpdate = true;
      }
    }

    const solarMoon = this.solarMoons.get('Moon');
    if (solarMoon?.material instanceof MeshStandardMaterial) {
      solarMoon.material.map = this.textures.moon;
      solarMoon.material.needsUpdate = true;
    }

    // Update sky/orbit bodies
    for (const [id, bv] of this.bodyVisuals) {
      const tex =
        id === 'Sun'
          ? this.textures.sun
          : id === 'Moon'
            ? this.textures.moon
            : this.textures.planets[id];
      if (!tex) continue;
      if (bv.material instanceof ShaderMaterial && bv.material.uniforms.uBaseMap) {
        bv.material.uniforms.uBaseMap.value = tex;
      } else if (bv.material instanceof MeshBasicMaterial || bv.material instanceof MeshStandardMaterial) {
        bv.material.map = tex;
        if (id === 'Moon' && bv.material instanceof MeshStandardMaterial) {
          bv.material.bumpMap = this.textures.moonBump;
        }
        bv.material.needsUpdate = true;
      }
    }

    // Update deep sky sprites & bright star spikes
    for (const ds of this.deepSkyEntries) {
      const tex =
        ds.meta.style === 'snr'
          ? this.textures.supernovaRemnant
          : ds.meta.style === 'galaxy'
            ? this.textures.galaxySpiral
            : this.textures.nebulaCloud;
      const mat = ds.sprite.material as SpriteMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
    }
    for (const bs of this.brightSpikeEntries) {
      const mat = bs.sprite.material as SpriteMaterial;
      mat.map = this.textures.starDiffraction;
      mat.needsUpdate = true;
    }

    this.applyCachedRealTextures();
    disposeTextureBank(oldTextures);
  }

  public getQuality(): GraphicsTier {
    return this.quality;
  }

  public setQuality(tier: GraphicsTier): void {
    if (this.disposed || tier === this.quality) return;
    this.quality = tier;
    this.profile = getGraphicsProfile(tier);

    if (this.glRenderer) {
      this.applyToneMapping();
      this.dpr = Math.min(window.devicePixelRatio || 1, this.profile.maxDpr);
      this.glRenderer.setPixelRatio(this.dpr);
      const maxAniso = this.glRenderer.capabilities.getMaxAnisotropy();
      this.planetTextureLoader?.setAnisotropy(Math.min(this.profile.maxAnisotropy, maxAniso));
      this.disposeQualityResources();
      this.buildQualityResources();
      this.resize();
    }

    this.cancelScheduledFrame();
    this.lastTelemetryFps = 0;
    this.fpsFrameCount = 0;
    this.fpsWindowStartMs = 0;
    this.requestRender();
    this.ensureAdaptiveLoop();
  }

  public getRenderTelemetry(): RenderTelemetry {
    const info = this.glRenderer?.info.render;
    const mem = this.glRenderer?.info.memory;
    return {
      fps: this.isContinuousLoopAllowed() ? Math.round(this.lastTelemetryFps) : 0,
      dpr: this.dpr,
      quality: this.quality,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      geometries: mem?.geometries ?? 0,
      textures: mem?.textures ?? 0,
    };
  }

  private isContinuousLoopAllowed(): boolean {
    return (
      !this.disposed &&
      !this.webglLost &&
      !this.profile.dirtyOnly &&
      !this.prefersReducedMotion &&
      (typeof document === 'undefined' || !document.hidden)
    );
  }

  private cancelScheduledFrame(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private ensureAdaptiveLoop(): void {
    if (!this.isContinuousLoopAllowed() || this.rafId !== null) return;
    const minIntervalMs =
      this.profile.targetFps > 0 ? 1000 / this.profile.targetFps - 2 : 33;

    const tick = (nowMs: number): void => {
      this.rafId = null;
      if (!this.isContinuousLoopAllowed()) return;

      if (this.dirty || nowMs - this.lastLoopFrameMs >= minIntervalMs) {
        this.dirty = false;
        this.lastLoopFrameMs = nowMs;
        this.renderNow();

        if (this.fpsWindowStartMs === 0) {
          this.fpsWindowStartMs = nowMs;
          this.fpsFrameCount = 1;
        } else {
          this.fpsFrameCount++;
          const elapsed = nowMs - this.fpsWindowStartMs;
          if (elapsed >= 500) {
            this.lastTelemetryFps = (this.fpsFrameCount * 1000) / elapsed;
            this.fpsWindowStartMs = nowMs;
            this.fpsFrameCount = 0;
          }
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  /** Marks scene dirty and schedules a frame (strictly single-frame on LOW / reduced-motion). */
  public requestRender(): void {
    if (this.disposed) return;
    this.dirty = true;
    if (this.isContinuousLoopAllowed()) {
      this.ensureAdaptiveLoop();
      return;
    }
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      if (this.dirty && !this.disposed) {
        this.dirty = false;
        this.renderNow();
      }
    });
  }

  private ensureAsteroidPoolSize(
    pool: AsteroidMarkerVisual[],
    parent: Group,
    targetCount: number,
    glowScale: number,
  ): void {
    while (pool.length < targetCount) {
      const group = new Group();
      const geo = this.asteroidBank.pickGeometry(pool.length);
      const mesh = new Mesh(geo, this.asteroidBank.getMaterial('silicate', false));
      const glow = new Sprite(this.asteroidNormalGlowMat);
      glow.scale.setScalar(glowScale);
      group.add(mesh, glow);
      group.visible = false;
      parent.add(group);
      pool.push({ group, mesh, glow });
    }
  }

  private updateAsteroids3D(state: GlobeRenderState, isOrbit: boolean): void {
    const list = state.showAsteroids ? state.asteroidPositions : [];

    if (!isOrbit || list.length === 0) {
      this.asteroidsOrbitGroup.visible = false;
      if (this.asteroidTrailsLine) {
        this.asteroidTrailsLine.visible = false;
      }
    }

    if (isOrbit || list.length === 0) {
      this.asteroidsSkyGroup.visible = false;
    }

    if (list.length === 0) return;

    const spinPhase = (state.date.getTime() / 60_000) * 0.15;

    if (isOrbit) {
      this.asteroidsOrbitGroup.visible = true;
      this.ensureAsteroidPoolSize(
        this.orbitAsteroidPool,
        this.asteroidsOrbitGroup,
        list.length,
        1.45,
      );

      let totalSegVertices = 0;
      for (let i = 0; i < this.orbitAsteroidPool.length; i++) {
        const entry = this.orbitAsteroidPool[i];
        if (i >= list.length) {
          entry.group.visible = false;
          continue;
        }
        const ast = list[i];
        entry.group.visible = true;
        entry.group.position.set(ast.orbitPos.x, ast.orbitPos.y, ast.orbitPos.z);
        entry.mesh.geometry = this.asteroidBank.pickGeometry(ast.item.id);
        entry.mesh.material = this.asteroidBank.getMaterial(
          pickAsteroidMineral(ast.item.id),
          ast.item.hazardous,
        );
        entry.glow.material = ast.item.hazardous
          ? this.asteroidPhaGlowMat
          : this.asteroidNormalGlowMat;
        const s = ast.visualScale * 0.36;
        entry.mesh.scale.set(1.18 * s, 0.84 * s, 0.96 * s);
        entry.mesh.rotation.set(
          spinPhase + i * 0.9,
          spinPhase * 0.7 + i * 1.4,
          i * 0.5,
        );
        entry.glow.scale.setScalar(1.3 * s);
        totalSegVertices += Math.max(0, ast.trailOrbitPoints.length - 1) * 2;
      }

      if (totalSegVertices > 0) {
        if (
          !this.asteroidTrailsLine ||
          this.asteroidTrailsVertexCapacity !== totalSegVertices
        ) {
          if (this.asteroidTrailsLine) {
            this.asteroidsOrbitGroup.remove(this.asteroidTrailsLine);
            this.asteroidTrailsLine.geometry.dispose();
            this.asteroidTrailsLine = null;
          }
          const geo = new BufferGeometry();
          geo.setAttribute(
            'position',
            new Float32BufferAttribute(new Float32Array(totalSegVertices * 3), 3),
          );
          geo.setAttribute(
            'color',
            new Float32BufferAttribute(new Float32Array(totalSegVertices * 3), 3),
          );
          this.asteroidTrailsLine = new LineSegments(geo, this.asteroidTrailMat);
          this.asteroidTrailsVertexCapacity = totalSegVertices;
          this.asteroidsOrbitGroup.add(this.asteroidTrailsLine);
        }

        const posAttr = this.asteroidTrailsLine.geometry.getAttribute(
          'position',
        ) as Float32BufferAttribute;
        const colAttr = this.asteroidTrailsLine.geometry.getAttribute(
          'color',
        ) as Float32BufferAttribute;

        let vIdx = 0;
        for (const ast of list) {
          const pts = ast.trailOrbitPoints;
          const rHead = 0.91;
          const gHead = ast.item.hazardous ? 0.35 : 0.69;
          const bHead = 0.14;
          const segCount = Math.max(1, pts.length - 1);
          for (let j = 0; j < pts.length - 1; j++) {
            const t1 = j / segCount;
            const t2 = (j + 1) / segCount;
            const fade1 = 0.14 + t1 * 0.76;
            const fade2 = 0.14 + t2 * 0.76;

            posAttr.setXYZ(vIdx, pts[j].x, pts[j].y, pts[j].z);
            colAttr.setXYZ(vIdx, rHead * fade1, gHead * fade1, bHead * fade1);
            vIdx++;

            posAttr.setXYZ(vIdx, pts[j + 1].x, pts[j + 1].y, pts[j + 1].z);
            colAttr.setXYZ(vIdx, rHead * fade2, gHead * fade2, bHead * fade2);
            vIdx++;
          }
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        this.asteroidTrailsLine.visible = true;
      }
    } else {
      this.asteroidsSkyGroup.visible = true;
      this.ensureAsteroidPoolSize(
        this.skyAsteroidPool,
        this.asteroidsSkyGroup,
        list.length,
        10.5,
      );

      for (let i = 0; i < this.skyAsteroidPool.length; i++) {
        const entry = this.skyAsteroidPool[i];
        if (i >= list.length || list[i].altitude < 0) {
          entry.group.visible = false;
          continue;
        }
        const ast = list[i];
        const skyVec = altAzToLocalVec3(ast.altitude, ast.azimuth, 355);
        entry.group.visible = true;
        entry.group.position.set(skyVec.x, skyVec.y, skyVec.z);
        entry.mesh.geometry = this.asteroidBank.pickGeometry(ast.item.id);
        entry.mesh.material = this.asteroidBank.getMaterial(
          pickAsteroidMineral(ast.item.id),
          ast.item.hazardous,
        );
        entry.glow.material = ast.item.hazardous
          ? this.asteroidPhaGlowMat
          : this.asteroidNormalGlowMat;
        const s = 16.0 * ast.visualScale;
        entry.mesh.scale.set(1.18 * s, 0.84 * s, 0.96 * s);
        entry.mesh.rotation.set(spinPhase + i, spinPhase * 0.6 + i, i * 0.4);
        entry.glow.scale.setScalar(10.5 * ast.visualScale);
      }
    }
  }

  private positionMarkerOnGlobe(
    group: Group,
    latDeg: number,
    lonDeg: number,
    radius: number,
  ): void {
    const pos = latLonToGlobeVec3(latDeg, lonDeg, radius);
    group.position.set(pos.x, pos.y, pos.z);
    this.tmpNormal.set(pos.x, pos.y, pos.z).normalize();
    const ring = group.getObjectByName('surface-ring');
    if (ring) {
      ring.quaternion.setFromUnitVectors(Z_AXIS, this.tmpNormal);
    }
  }

  private syncStars(stars: StarRecord[]): void {
    if (stars === this.loadedStarsRef) return;
    this.loadedStarsRef = stars;

    if (this.starPoints) {
      this.celestialGroup.remove(this.starPoints);
      this.starPoints.geometry.dispose();
      this.starPoints = null;
    }

    if (this.brightSpikeGroup) {
      clearGroup(this.brightSpikeGroup);
      this.brightSpikeEntries = [];
    }

    const count = stars.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const phases = new Float32Array(count);
    const tmpColor = new Color();
    const named: NamedStarEntry[] = [];

    for (let i = 0; i < count; i++) {
      const [ra, dec, mag, bv, name] = stars[i];
      const dir = raDecToEquatorialVec3(ra, dec, 1);
      positions[i * 3] = dir.x * SKY_RADIUS;
      positions[i * 3 + 1] = dir.y * SKY_RADIUS;
      positions[i * 3 + 2] = dir.z * SKY_RADIUS;

      tmpColor.set(bvToColor(bv));
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      sizes[i] = Math.max(1.4, Math.min(6.4, 4.4 - mag * 0.55));
      alphas[i] = Math.max(0.24, Math.min(1.0, 1.12 - mag * 0.14));
      phases[i] = (i * 1.6180339) % (Math.PI * 2);

      if (name) {
        named.push({
          id: `star:${name}`,
          name,
          ra,
          dec,
          mag,
          eqDir: new Vector3(dir.x, dir.y, dir.z),
        });
      }
    }

    named.sort((a, b) => a.mag - b.mag);
    this.namedStars = named;

    // Diffraction spike glow sprites for brightest stars on HIGH tier
    if (this.quality === 'high' && this.brightSpikeGroup) {
      const topBright = named.filter((s) => s.mag <= 1.0).slice(0, 10);
      for (const s of topBright) {
        const mat = this.trackMaterial(
          new SpriteMaterial({
            map: this.textures.starDiffraction,
            color: 0xeef5ff,
            transparent: true,
            opacity: Math.max(0.32, Math.min(0.75, 0.65 - s.mag * 0.18)),
            blending: AdditiveBlending,
            depthWrite: false,
          }),
        );
        const sprite = new Sprite(mat);
        sprite.position.copy(s.eqDir).multiplyScalar(SKY_RADIUS - 1);
        sprite.scale.setScalar(Math.max(12, 22 - s.mag * 5));
        this.brightSpikeGroup.add(sprite);
        this.brightSpikeEntries.push({ eqDir: s.eqDir, sprite, mag: s.mag });
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));

    if (!this.starMaterial) {
      this.starMaterial = this.trackMaterial(
        new ShaderMaterial({
          uniforms: {
            uPixelRatio: { value: this.dpr },
            uSizeScale: { value: 1.0 },
            uAlphaScale: { value: 1.0 },
            uTime: { value: 0.0 },
            uScintillate: { value: this.profile.enableStarScintillation ? 1.0 : 0.0 },
            uSprite: { value: this.glowTexture },
          },
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: AdditiveBlending,
          vertexShader: /* glsl */ `
            attribute float aSize;
            attribute float aAlpha;
            attribute float aPhase;
            attribute vec3 aColor;
            uniform float uPixelRatio;
            uniform float uSizeScale;
            uniform float uTime;
            uniform float uScintillate;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vColor = aColor;
              float twinkle = uScintillate > 0.5
                ? (0.88 + 0.12 * sin(uTime * 2.2 + aPhase * 6.283))
                : 1.0;
              vAlpha = aAlpha * twinkle;
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * mvPosition;
              gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio, 1.2, 18.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform sampler2D uSprite;
            uniform float uAlphaScale;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec4 tex = texture2D(uSprite, gl_PointCoord);
              float alpha = tex.a * vAlpha * uAlphaScale;
              if (alpha < 0.01) discard;
              gl_FragColor = vec4(vColor * tex.rgb, alpha);
              #include <colorspace_fragment>
            }
          `,
        }),
      );
    }

    this.starPoints = new Points(geo, this.starMaterial);
    this.celestialGroup.add(this.starPoints);
  }

  private syncConstellations(constellations: Constellation[]): void {
    if (constellations === this.loadedConstellationsRef) return;
    this.loadedConstellationsRef = constellations;

    if (this.constellationLines) {
      this.celestialGroup.remove(this.constellationLines);
      this.constellationLines.geometry.dispose();
      this.constellationLines = null;
    }

    const positions: number[] = [];
    const labels: ConstellationLabelEntry[] = [];

    for (const c of constellations) {
      const sum = new Vector3();
      let count = 0;
      for (const [ra1, dec1, ra2, dec2] of c.lines) {
        const p1 = raDecToEquatorialVec3(ra1, dec1, CONSTELLATION_RADIUS);
        const p2 = raDecToEquatorialVec3(ra2, dec2, CONSTELLATION_RADIUS);
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
        sum.x += p1.x + p2.x;
        sum.y += p1.y + p2.y;
        sum.z += p1.z + p2.z;
        count += 2;
      }
      if (count > 0 && sum.lengthSq() > 1e-6) {
        sum.normalize();
        labels.push({ name: c.name, eqDir: sum });
      }
    }

    this.constellationLabels = labels;

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    if (!this.constellationMaterial) {
      this.constellationMaterial = this.trackMaterial(
        new LineBasicMaterial({
          color: 0x5b7f9e,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        }),
      );
    }
    this.constellationLines = new LineSegments(geo, this.constellationMaterial);
    this.celestialGroup.add(this.constellationLines);
  }

  private syncCoastlines(coastlines: number[][]): void {
    if (coastlines === this.loadedCoastlinesRef) return;
    this.loadedCoastlinesRef = coastlines;

    if (coastlines.length > 0) {
      this.rebuildTexturesWithCoastlines(coastlines);
    }

    if (this.coastlineLines) {
      this.earthGroup.remove(this.coastlineLines);
      this.coastlineLines.geometry.dispose();
      this.coastlineLines = null;
    }

    const positions: number[] = [];
    const coastRadius = EARTH_RADIUS + 0.04;

    for (const poly of coastlines) {
      for (let i = 0; i + 3 < poly.length; i += 2) {
        const p1 = latLonToGlobeVec3(poly[i + 1], poly[i], coastRadius);
        const p2 = latLonToGlobeVec3(poly[i + 3], poly[i + 2], coastRadius);
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    if (!this.coastlineMaterial) {
      this.coastlineMaterial = this.trackMaterial(
        new LineBasicMaterial({
          color: 0x22c3c8,
          transparent: true,
          opacity: 0.42,
        }),
      );
    }
    this.coastlineLines = new LineSegments(geo, this.coastlineMaterial);
    this.earthGroup.add(this.coastlineLines);
  }

  public resize(): { width: number; height: number } {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.profile.maxDpr);
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(320, window.innerHeight);
    this.viewWidth = width;
    this.viewHeight = height;

    this.overlayCanvas.width = Math.round(width * this.dpr);
    this.overlayCanvas.height = Math.round(height * this.dpr);
    this.overlayCanvas.style.width = `${width}px`;
    this.overlayCanvas.style.height = `${height}px`;
    this.overlayCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.glRenderer && !this.webglLost) {
      this.glRenderer.setPixelRatio(this.dpr);
      this.glRenderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      if (this.starMaterial) {
        this.starMaterial.uniforms.uPixelRatio.value = this.dpr;
      }
      if (this.milkyWayMaterial) {
        this.milkyWayMaterial.uniforms.uPixelRatio.value = this.dpr;
      }
      this.galaxyAssembly?.setPixelRatio(this.dpr);
    }

    this.requestRender();
    return { width, height };
  }

  private updateIssOrbitTrack(latDeg: number, lonDeg: number, radius: number): void {
    const sinI = Math.sin(ISS_INCLINATION_RAD);
    const cosI = Math.cos(ISS_INCLINATION_RAD);
    const latRad = Math.max(-89, Math.min(89, latDeg)) * DEG2RAD;
    const lonRad = lonDeg * DEG2RAD;
    const sinU0 = Math.max(-1, Math.min(1, Math.sin(latRad) / Math.max(1e-4, sinI)));
    const u0 = Math.asin(sinU0);
    const lambdaAsc = lonRad - Math.atan2(cosI * Math.sin(u0), Math.cos(u0));

    const attr = this.issOrbitTrackRing.geometry.getAttribute(
      'position',
    ) as Float32BufferAttribute;
    for (let i = 0; i < ISS_TRACK_SEGMENTS; i++) {
      const u = (i / ISS_TRACK_SEGMENTS) * Math.PI * 2;
      const ptLatDeg = Math.asin(Math.max(-1, Math.min(1, sinI * Math.sin(u)))) / DEG2RAD;
      const ptLonDeg = (lambdaAsc + Math.atan2(cosI * Math.sin(u), Math.cos(u))) / DEG2RAD;
      const p = latLonToGlobeVec3(ptLatDeg, ptLonDeg, radius);
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    attr.needsUpdate = true;
  }

  private applyActiveFlightCamera(
    state: GlobeRenderState,
    elapsedSec: number,
    dtSec: number,
    isPapercraft: boolean,
    baseFov: number,
    chaseDistance = 5.4,
    chaseHeight = 1.65,
  ): boolean {
    if (!state.flightCamera.freeFlight) {
      if (this.starshipRig) {
        this.starshipRig.group.visible = false;
      }
      this.prevChaseCamPos = null;
      return false;
    }

    const viewMode = state.flightCamera.viewMode ?? 'third-person';
    if (viewMode === 'cockpit') {
      if (this.starshipRig) {
        this.starshipRig.group.visible = false;
      }
      this.cockpit.setVisible(state.showCockpit);
      this.cockpit.setAccentIntensity(0.85);
      this.prevChaseCamPos = null;

      const { pos, yawRad, pitchRad } = state.flightCamera;
      const { forward, up } = getFlightBasis(yawRad, pitchRad);
      this.camera.fov = state.flightCamera.boostActive ? baseFov + 10 : Math.max(baseFov, 52);
      this.camera.position.set(pos.x, pos.y, pos.z);
      this.camera.up.set(up.x, up.y, up.z);
      this.camera.lookAt(
        pos.x + forward.x,
        pos.y + forward.y,
        pos.z + forward.z,
      );
      return true;
    }

    // 3rd-person Valkyrie-IX hero starship chase camera
    this.cockpit.setVisible(false);
    const chaseScale =
      state.cameraMode === 'galaxy' ? 2.2 : state.cameraMode === 'solar' ? 1.15 : 1.0;

    if (this.starshipRig) {
      this.starshipRig.group.scale.setScalar(chaseScale);
      const v = state.flightCamera.vel;
      const speed = Math.hypot(v.x, v.y, v.z);
      this.starshipRig.syncPose(
        {
          pos: state.flightCamera.pos,
          yawRad: state.flightCamera.yawRad,
          pitchRad: state.flightCamera.pitchRad,
          rollRad: state.flightCamera.rollRad,
          thrustLevel: state.flightCamera.thrustLevel,
          boostActive: state.flightCamera.boostActive,
          speed,
          visible: true,
        },
        elapsedSec,
        this.profile.enableWarpStreaks && !this.profile.dirtyOnly,
        isPapercraft,
      );
    }

    const chase = computeThirdPersonChaseCamera(
      state.flightCamera,
      this.prevChaseCamPos,
      dtSec,
      chaseDistance * chaseScale,
      chaseHeight * chaseScale,
    );
    this.prevChaseCamPos = chase.cameraPos;
    this.camera.fov = state.flightCamera.boostActive ? baseFov + 7 : baseFov;
    this.camera.position.set(chase.cameraPos.x, chase.cameraPos.y, chase.cameraPos.z);
    this.camera.up.set(chase.cameraUp.x, chase.cameraUp.y, chase.cameraUp.z);
    this.camera.lookAt(chase.lookAt.x, chase.lookAt.y, chase.lookAt.z);
    return true;
  }

  private updateSkyDomeColors(sunAlt: number, sunLocalDir: Vector3 | null): void {
    let glowStrength = 0;
    if (sunAlt > 12) {
      this.tmpZenithColor.set('#102847');
      this.tmpHorizonColor.set('#355c82');
      this.tmpSunGlowColor.set('#ffe2b0');
      glowStrength = 0.25;
    } else if (sunAlt > 0) {
      this.tmpZenithColor.set('#0f213b');
      this.tmpHorizonColor.set('#3d3d56');
      this.tmpSunGlowColor.set('#ff9e52');
      glowStrength = 0.72;
    } else if (sunAlt > -8) {
      this.tmpZenithColor.set('#0b1424');
      this.tmpHorizonColor.set('#32263a');
      this.tmpSunGlowColor.set('#ff6c3c');
      glowStrength = 0.65;
    } else if (sunAlt > -18) {
      this.tmpZenithColor.set('#080d16');
      this.tmpHorizonColor.set('#132133');
      this.tmpSunGlowColor.set('#3d5a8a');
      glowStrength = 0.22;
    } else {
      this.tmpZenithColor.set('#07090d');
      this.tmpHorizonColor.set('#0e1622');
      glowStrength = 0;
    }

    this.skyDomeMaterial.uniforms.uZenithColor.value.copy(this.tmpZenithColor);
    this.skyDomeMaterial.uniforms.uHorizonColor.value.copy(this.tmpHorizonColor);
    this.skyDomeMaterial.uniforms.uBelowColor.value.copy(this.tmpBelowColor);
    this.skyDomeMaterial.uniforms.uSunGlowColor.value.copy(this.tmpSunGlowColor);
    this.skyDomeMaterial.uniforms.uSunGlowStrength.value = glowStrength;
    if (sunLocalDir) {
      this.skyDomeMaterial.uniforms.uSunDir.value.copy(sunLocalDir).normalize();
    }
  }

  private projectWorldPoint(
    wx: number,
    wy: number,
    wz: number,
  ): { x: number; y: number; inFront: boolean } {
    this.tmpVec.set(wx, wy, wz).project(this.camera);
    const inFront = this.tmpVec.z >= -1 && this.tmpVec.z <= 1;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * this.viewWidth,
      y: (-this.tmpVec.y * 0.5 + 0.5) * this.viewHeight,
      inFront,
    };
  }

  private createLabelPlacer(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
  ): (
    text: string,
    x: number,
    y: number,
    align: 'left' | 'center',
    font: string,
    fillStyle: string,
    alpha: number,
  ) => void {
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    return (text, x, y, align, font, fillStyle, alpha) => {
      if (x < -40 || x > w + 40 || y < -30 || y > h + 30) return;
      ctx.save();
      ctx.font = font;
      const textW = ctx.measureText(text).width;
      const boxH = 13;
      const x1 = align === 'center' ? x - textW / 2 - 3 : x - 3;
      const x2 = align === 'center' ? x + textW / 2 + 3 : x + textW + 3;
      const y1 = y - boxH / 2 - 1;
      const y2 = y + boxH / 2 + 1;

      for (const box of placedBoxes) {
        if (x1 < box.x2 && x2 > box.x1 && y1 < box.y2 && y2 > box.y1) {
          ctx.restore();
          return;
        }
      }

      placedBoxes.push({ x1, y1, x2, y2 });
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fillStyle;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
      ctx.restore();
    };
  }

  private renderNow(): void {
    if (!this.glRenderer || this.webglLost || this.disposed) {
      this.overlayCtx.clearRect(0, 0, this.viewWidth, this.viewHeight);
      this.onTargetsUpdated([], -30);
      return;
    }

    const state = this.getState();
    const { date, location, cameraMode } = state;
    const isPapercraft = state.renderStyle === 'papercraft';
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsedSec = (nowMs - this.startTimeMs) * 0.001;
    const dtSec =
      this.lastFlightFrameMs > 0
        ? Math.max(0.001, Math.min(0.1, (nowMs - this.lastFlightFrameMs) * 0.001))
        : 0.016;
    this.lastFlightFrameMs = nowMs;

    if (cameraMode !== this.lastRenderedMode) {
      this.prevChaseCamPos = null;
      this.lastRenderedMode = cameraMode;
    }

    this.glRenderer.setClearColor(isPapercraft ? 0x1e2838 : 0x07090d, 1);

    this.syncStars(state.stars);
    this.syncConstellations(state.constellations);
    this.syncCoastlines(state.coastlines);

    if (this.constellationLines) {
      this.constellationLines.visible =
        state.showConstellations && cameraMode !== 'galaxy';
    }
    this.earthMinorGrid.visible = state.showGrid;
    this.earthMajorGrid.visible = state.showGrid;
    this.surfaceGridLines.visible = state.showGrid;
    this.surfaceAltGuidesLines.visible = state.showGrid;

    if (this.earthMaterial?.uniforms?.uPapercraft) {
      this.earthMaterial.uniforms.uPapercraft.value = isPapercraft ? 1 : 0;
    }

    if (this.starMaterial) {
      this.starMaterial.uniforms.uTime.value = elapsedSec;
      this.starMaterial.uniforms.uScintillate.value = this.profile.enableStarScintillation
        ? 1.0
        : 0.0;
    }

    const bodies = getSolarSystemBodies(date, location);
    const skyCtx = computeSkyContext(date, location);
    const gmstHours = getGmstHours(date);
    const sun = bodies.find((b) => b.id === 'Sun');
    const sunAlt = sun ? sun.altitude : -30;

    if (cameraMode === 'galaxy') {
      this.earthGroup.visible = false;
      this.surfaceGroup.visible = false;
      this.bodiesGroup.visible = false;
      this.solarGroup.visible = false;
      if (this.galaxyAssembly) {
        this.galaxyAssembly.group.visible = true;
        this.galaxyAssembly.update(elapsedSec, state.showGrid, isPapercraft);
      }
      this.solarCameraInitialized = false;
      this.celestialGroup.quaternion.identity();

      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = 0.52;
        this.starMaterial.uniforms.uSizeScale.value = 0.85;
      }
      if (this.milkyWayMaterial) {
        this.milkyWayMaterial.uniforms.uAlphaScale.value = 0.25;
      }
      if (this.milkyWayBgMaterial) {
        this.milkyWayBgMaterial.opacity = isPapercraft ? 0.16 : 0.22;
      }
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.18;
      }
      if (this.brightSpikeGroup) {
        this.brightSpikeGroup.visible = false;
      }

      const usedFlight = this.applyActiveFlightCamera(
        state,
        elapsedSec,
        dtSec,
        isPapercraft,
        52,
        5.8,
        1.75,
      );
      if (!usedFlight) {
        this.cockpit.setVisible(false);
        const galaxyCam = state.galaxyCamera ?? DEFAULT_GALAXY_CAMERA;
        const gCamPos = computeGalaxyCameraPosition(galaxyCam);
        this.camera.fov = 48;
        this.camera.position.set(gCamPos.x, gCamPos.y, gCamPos.z);
        this.camera.up.set(0, 1, 0);
        this.camera.lookAt(
          galaxyCam.target.x,
          galaxyCam.target.y,
          galaxyCam.target.z,
        );
      }
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      this.sunLight.position.set(60, 110, 90);
      this.sunLight.intensity = 1.65;
      this.hemiLight.intensity = 0.82;

      this.glRenderer.render(this.scene, this.camera);
      this.renderOverlayGalaxy(state, sunAlt);
      return;
    }

    if (this.galaxyAssembly) {
      this.galaxyAssembly.group.visible = false;
    }

    if (cameraMode === 'solar') {
      this.earthGroup.visible = false;
      this.surfaceGroup.visible = false;
      this.bodiesGroup.visible = false;
      this.solarGroup.visible = true;
      this.solarCameraInitialized = true;

      this.celestialGroup.quaternion.identity();

      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = 1.0;
        this.starMaterial.uniforms.uSizeScale.value = 1.0;
      }
      if (this.milkyWayMaterial) {
        this.milkyWayMaterial.uniforms.uAlphaScale.value = 1.0;
      }
      if (this.milkyWayBgMaterial) {
        this.milkyWayBgMaterial.opacity = isPapercraft ? 0.2 : 0.28;
      }
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.72;
      }
      if (this.brightSpikeGroup) {
        this.brightSpikeGroup.visible = true;
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = 0.16;
      }

      this.renderSolarSystemView(state, elapsedSec, dtSec, isPapercraft, sunAlt);
      return;
    }

    this.solarGroup.visible = false;
    this.bodiesGroup.visible = true;
    this.solarCameraInitialized = false;

    if (cameraMode === 'orbit') {
      this.earthGroup.visible = true;
      this.surfaceGroup.visible = false;
      this.updateAsteroids3D(state, true);
      if (this.earthLandmarkPins) {
        this.earthLandmarkPins.visible = state.showEarthLandmarks !== false;
      }

      this.celestialGroup.quaternion.setFromAxisAngle(
        Y_AXIS,
        -gmstHours * 15 * DEG2RAD,
      );

      if (sun) {
        const sunEcef = altAzToEcefVec3(
          sun.altitude,
          sun.azimuth,
          location.lat,
          location.lon,
          1,
        );
        this.tmpVec2.set(sunEcef.x, sunEcef.y, sunEcef.z).normalize();
        this.earthMaterial.uniforms.uSunDir.value.copy(this.tmpVec2);
        if (this.earthAtmoMaterial) {
          this.earthAtmoMaterial.uniforms.uSunDir.value.copy(this.tmpVec2);
        }
        this.sunLight.position.set(sunEcef.x * 350, sunEcef.y * 350, sunEcef.z * 350);
      }
      this.earthMaterial.uniforms.uTime.value = elapsedSec;
      this.sunLight.intensity = 1.85;
      this.hemiLight.intensity = state.flightCamera.freeFlight ? 0.76 : 0.58;

      this.positionMarkerOnGlobe(
        this.observerMarker,
        location.lat,
        location.lon,
        EARTH_RADIUS + 0.05,
      );

      // ISS 3D position + 51.64° orbital track ring + nadir line + pulsing ground footprint
      let issOrbitPos: Vector3 | null = null;
      if (state.iss) {
        const tel = state.iss.telemetry;
        const clampedAlt = Math.max(250, Math.min(900, tel.altitudeKm));
        const rIss = EARTH_RADIUS * (1 + clampedAlt / 6371);
        const pos = latLonToGlobeVec3(tel.latitude, tel.longitude, rIss);
        const surfPos = latLonToGlobeVec3(
          tel.latitude,
          tel.longitude,
          EARTH_RADIUS + 0.04,
        );
        this.tmpNormal.set(pos.x, pos.y, pos.z).normalize();

        this.issOrbitGroup.position.set(pos.x, pos.y, pos.z);
        this.issOrbitGroup.quaternion.setFromUnitVectors(Y_AXIS, this.tmpNormal);
        this.issOrbitGroup.visible = true;

        this.updateIssOrbitTrack(tel.latitude, tel.longitude, rIss);
        this.issOrbitTrackRing.visible = true;

        const nadirAttr = this.issNadirLine.geometry.getAttribute(
          'position',
        ) as Float32BufferAttribute;
        nadirAttr.setXYZ(0, surfPos.x, surfPos.y, surfPos.z);
        nadirAttr.setXYZ(1, pos.x, pos.y, pos.z);
        nadirAttr.needsUpdate = true;
        this.issNadirLine.visible = true;

        const pulse = this.profile.dirtyOnly ? 1.0 : 0.92 + 0.14 * Math.sin(elapsedSec * 3.0);
        this.issFootprintRing.position.set(surfPos.x, surfPos.y, surfPos.z);
        this.issFootprintRing.quaternion.setFromUnitVectors(Z_AXIS, this.tmpNormal);
        this.issFootprintRing.scale.setScalar(pulse);
        this.issFootprintRing.visible = true;

        issOrbitPos = new Vector3(pos.x, pos.y, pos.z);
      } else {
        this.issOrbitGroup.visible = false;
        this.issOrbitTrackRing.visible = false;
        this.issNadirLine.visible = false;
        this.issFootprintRing.visible = false;
      }
      this.issSkyMarker.visible = false;

      // Deep-space relay probe orbiting Earth at ~22 units
      const probeAngle = (date.getTime() / 86_400_000) * Math.PI * 0.4 + 0.8;
      const probeInc = 18 * DEG2RAD;
      const px = Math.cos(probeAngle) * PROBE_ORBIT_RADIUS;
      const pz = Math.sin(probeAngle) * PROBE_ORBIT_RADIUS;
      const py = Math.sin(probeAngle) * Math.sin(probeInc) * PROBE_ORBIT_RADIUS;
      this.relayProbeWorldPos.set(px, py, pz);
      this.relayProbeGroup.position.copy(this.relayProbeWorldPos);
      this.relayProbeGroup.lookAt(0, 0, 0);
      this.relayProbeBeaconRing.rotation.z = elapsedSec * 0.45;
      this.relayProbeGroup.visible = true;

      // Update Sun plasma uniform in orbit mode
      const sunVis = this.bodyVisuals.get('Sun');
      if (sunVis?.material instanceof ShaderMaterial && sunVis.material.uniforms.uTime) {
        sunVis.material.uniforms.uTime.value = elapsedSec;
      }

      const spinAngle = (date.getTime() / 60_000) * 0.04;
      const bodyPositions = new Map<string, Vector3>();
      for (const body of bodies) {
        const vis = this.bodyVisuals.get(body.id);
        if (!vis) continue;
        const orbitDist = ORBIT_BODY_DISTANCES[body.id] ?? 180;
        const p = altAzToEcefVec3(
          body.altitude,
          body.azimuth,
          location.lat,
          location.lon,
          orbitDist,
        );
        vis.group.visible = true;
        vis.group.position.set(p.x, p.y, p.z);
        vis.group.scale.setScalar(ORBIT_BODY_SCALES[body.id] ?? 1.0);
        const sphereChild = vis.group.getObjectByName('body-sphere');
        if (sphereChild) {
          sphereChild.rotation.y = spinAngle;
        }
        bodyPositions.set(body.id, vis.group.position);
      }

      const usedOrbitFlight = this.applyActiveFlightCamera(
        state,
        elapsedSec,
        dtSec,
        isPapercraft,
        50,
        5.4,
        1.65,
      );
      if (!usedOrbitFlight) {
        this.cockpit.setVisible(false);
        const camVec = latLonToGlobeVec3(
          state.orbitCamera.latDeg,
          state.orbitCamera.lonDeg,
          state.orbitCamera.distance,
        );
        this.camera.fov = 45;
        this.camera.position.set(camVec.x, camVec.y, camVec.z);
        this.camera.up.set(0, 1, 0);
        this.camera.lookAt(0, 0, 0);
      }
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = 1.0;
        this.starMaterial.uniforms.uSizeScale.value = 1.0;
      }
      if (this.milkyWayMaterial) {
        this.milkyWayMaterial.uniforms.uAlphaScale.value = 1.0;
      }
      if (this.milkyWayBgMaterial) {
        this.milkyWayBgMaterial.opacity = isPapercraft ? 0.2 : 0.28;
      }
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.78;
      }
      if (this.brightSpikeGroup) {
        this.brightSpikeGroup.visible = true;
        for (const bs of this.brightSpikeEntries) {
          (bs.sprite.material as SpriteMaterial).opacity = Math.max(
            0.32,
            Math.min(0.75, 0.65 - bs.mag * 0.18),
          );
        }
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = 0.24;
      }

      this.glRenderer.render(this.scene, this.camera);
      this.renderOverlayOrbit(state, bodies, bodyPositions, issOrbitPos, skyCtx, sunAlt);
    } else {
      // Surface 360° mode
      this.earthGroup.visible = false;
      this.surfaceGroup.visible = true;
      if (this.starshipRig) {
        this.starshipRig.group.visible = false;
      }
      this.prevChaseCamPos = null;
      this.updateAsteroids3D(state, false);

      const { rowX, rowY, rowZ } = getEquatorialToLocalBasisRows(
        location.lat,
        skyCtx.lstHours,
      );
      this.tmpMat4.set(
        rowX.x,
        rowX.y,
        rowX.z,
        0,
        rowY.x,
        rowY.y,
        rowY.z,
        0,
        rowZ.x,
        rowZ.y,
        rowZ.z,
        0,
        0,
        0,
        0,
        1,
      );
      this.celestialGroup.quaternion.setFromRotationMatrix(this.tmpMat4);

      const sunLocalDir = sun
        ? (() => {
            const p = altAzToLocalVec3(sun.altitude, sun.azimuth, 1);
            return this.tmpVec2.set(p.x, p.y, p.z).normalize();
          })()
        : null;
      this.updateSkyDomeColors(sunAlt, sunLocalDir);

      if (sun) {
        const sunLocal = altAzToLocalVec3(Math.max(sun.altitude, -12), sun.azimuth, 350);
        this.sunLight.position.set(sunLocal.x, sunLocal.y, sunLocal.z);
      }
      this.sunLight.intensity = sunAlt > 5 ? 1.85 : sunAlt > -6 ? 1.25 : 0.85;
      this.hemiLight.intensity = sunAlt > 5 ? 0.65 : 0.48;
      this.cockpit.setVisible(state.showCockpit);
      this.cockpit.setAccentIntensity(sunAlt > 5 ? 0.55 : 0.9);

      const starAlphaScale = sunAlt > 5 ? 0.16 : sunAlt > -6 ? 0.55 : 1.0;
      const starSizeScale = Math.max(
        0.85,
        Math.min(1.65, 65 / state.surfaceCamera.fovDeg),
      );
      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = starAlphaScale;
        this.starMaterial.uniforms.uSizeScale.value = starSizeScale;
      }
      if (this.milkyWayMaterial) {
        this.milkyWayMaterial.uniforms.uAlphaScale.value = starAlphaScale;
      }
      if (this.milkyWayBgMaterial) {
        this.milkyWayBgMaterial.opacity = (isPapercraft ? 0.2 : 0.28) * starAlphaScale;
      }
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.78 * starAlphaScale;
      }
      if (this.brightSpikeGroup) {
        this.brightSpikeGroup.visible = starAlphaScale > 0.25;
        for (const bs of this.brightSpikeEntries) {
          (bs.sprite.material as SpriteMaterial).opacity =
            Math.max(0.32, Math.min(0.75, 0.65 - bs.mag * 0.18)) * starAlphaScale;
        }
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = sunAlt > 5 ? 0.14 : 0.24;
      }

      const sunVis = this.bodyVisuals.get('Sun');
      if (sunVis?.material instanceof ShaderMaterial && sunVis.material.uniforms.uTime) {
        sunVis.material.uniforms.uTime.value = elapsedSec;
      }

      const bodyPositions = new Map<string, Vector3>();
      for (const body of bodies) {
        const vis = this.bodyVisuals.get(body.id);
        if (!vis) continue;
        if (body.altitude < -1.5) {
          vis.group.visible = false;
          continue;
        }
        const p = altAzToLocalVec3(body.altitude, body.azimuth, BODY_RADIUS);
        vis.group.visible = true;
        vis.group.scale.setScalar(1.0);
        vis.group.position.set(p.x, p.y, p.z);
        bodyPositions.set(body.id, vis.group.position);
      }

      let issSkyPos: Vector3 | null = null;
      if (state.iss && state.iss.look.visibleAboveHorizon) {
        const p = altAzToLocalVec3(
          state.iss.look.altitude,
          state.iss.look.azimuth,
          340,
        );
        this.issSkyMarker.position.set(p.x, p.y, p.z);
        this.issSkyMarker.visible = true;
        issSkyPos = this.issSkyMarker.position;
      } else {
        this.issSkyMarker.visible = false;
      }

      const lookTarget = altAzToLocalVec3(
        state.surfaceCamera.altitudeDeg,
        state.surfaceCamera.azimuthDeg,
        10,
      );
      const upDir = altAzToLocalVec3(
        state.surfaceCamera.altitudeDeg + 90,
        state.surfaceCamera.azimuthDeg,
        1,
      );
      this.camera.fov = state.surfaceCamera.fovDeg;
      this.camera.position.set(0, 0, 0);
      this.camera.up.set(upDir.x, upDir.y, upDir.z);
      this.camera.lookAt(lookTarget.x, lookTarget.y, lookTarget.z);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      this.glRenderer.render(this.scene, this.camera);
      this.renderOverlaySurface(
        state,
        bodies,
        bodyPositions,
        issSkyPos,
        skyCtx,
        starAlphaScale,
        sunAlt,
      );
    }
  }

  private renderSolarSystemView(
    state: GlobeRenderState,
    elapsedSec: number,
    dtSec: number,
    isPapercraft: boolean,
    sunAlt: number,
  ): void {
    const solarCam = state.solarCamera ?? DEFAULT_SOLAR_CAMERA;
    const showOrbits = state.showSolarOrbits !== false;

    if (this.solarSunMaterial instanceof ShaderMaterial && this.solarSunMaterial.uniforms.uTime) {
      this.solarSunMaterial.uniforms.uTime.value = elapsedSec;
    }
    if (this.solarCoronaInnerMat) {
      this.solarCoronaInnerMat.uniforms.uTime.value = elapsedSec;
    }
    if (this.solarCoronaOuterMat) {
      this.solarCoronaOuterMat.uniforms.uTime.value = elapsedSec * 0.85 + 1.4;
    }

    const poses = computeSolarSystemOrbits(state.date);
    const moons = computeMajorMoonOffsets(state.date);
    const poseById = new Map<string, HeliocentricBodyPose>();
    const planetPositions = new Map<string, Vector3>();
    const moonPositions = new Map<string, { moon: MajorMoonOffset; pos: Vector3 }>();

    for (const pose of poses) {
      poseById.set(pose.id, pose);
      const pv = this.solarPlanets.get(pose.id);
      if (!pv) continue;

      pv.orbitRing.visible = showOrbits;
      pv.group.position.set(pose.position.x, pose.position.y, pose.position.z);
      pv.sphere.rotation.y = elapsedSec * 0.08;
      planetPositions.set(pose.id, pv.group.position);

      // Sun direction from planet back to origin (0,0,0)
      this.tmpVec2.set(-pose.position.x, -pose.position.y, -pose.position.z).normalize();

      if (pv.material instanceof ShaderMaterial) {
        if (pv.material.uniforms.uSunDir) {
          pv.material.uniforms.uSunDir.value.copy(this.tmpVec2);
        }
        if (pv.material.uniforms.uTime) {
          pv.material.uniforms.uTime.value = elapsedSec;
        }
        if (pv.material.uniforms.uPapercraft) {
          pv.material.uniforms.uPapercraft.value = isPapercraft ? 1 : 0;
        }
      }
      if (pv.atmoMaterial?.uniforms.uSunDir) {
        pv.atmoMaterial.uniforms.uSunDir.value.copy(this.tmpVec2);
      }
      if (pv.ringMaterial instanceof ShaderMaterial) {
        if (pv.ringMaterial.uniforms.uPlanetCenter) {
          pv.ringMaterial.uniforms.uPlanetCenter.value.copy(pv.group.position);
        }
        if (pv.ringMaterial.uniforms.uSunDir) {
          pv.ringMaterial.uniforms.uSunDir.value.copy(this.tmpVec2);
        }
      }
    }

    for (const moon of moons) {
      const mv = this.solarMoons.get(moon.id);
      const parentPos = planetPositions.get(moon.parentId);
      if (!mv || !parentPos) continue;
      const visible = moon.id === 'Moon' || this.profile.enableGalileanMoons;
      mv.mesh.visible = visible;
      if (!visible) continue;
      mv.mesh.position.set(
        parentPos.x + moon.offset.x,
        parentPos.y + moon.offset.y,
        parentPos.z + moon.offset.z,
      );
      moonPositions.set(moon.id, { moon, pos: mv.mesh.position });
    }

    // Smooth camera focus tracking
    const focusId = solarCam.focusBodyId || 'Sun';
    const focusTargetPos =
      focusId === 'Sun'
        ? { x: 0, y: 0, z: 0 }
        : planetPositions.get(focusId)
          ? {
              x: planetPositions.get(focusId)!.x,
              y: planetPositions.get(focusId)!.y,
              z: planetPositions.get(focusId)!.z,
            }
          : moonPositions.get(focusId)
            ? {
                x: moonPositions.get(focusId)!.pos.x,
                y: moonPositions.get(focusId)!.pos.y,
                z: moonPositions.get(focusId)!.pos.z,
              }
            : { x: 0, y: 0, z: 0 };

    if (this.profile.enableSmoothFlyTo && this.solarCameraInitialized) {
      const next = computeSmoothCameraLerp(
        {
          x: this.solarFocusCurrent.x,
          y: this.solarFocusCurrent.y,
          z: this.solarFocusCurrent.z,
        },
        focusTargetPos,
        0.16,
      );
      this.solarFocusCurrent.set(next.x, next.y, next.z);
    } else {
      this.solarFocusCurrent.set(focusTargetPos.x, focusTargetPos.y, focusTargetPos.z);
    }

    const usedSolarFlight = this.applyActiveFlightCamera(
      state,
      elapsedSec,
      dtSec,
      isPapercraft,
      50,
      5.4,
      1.65,
    );
    if (!usedSolarFlight) {
      this.cockpit.setVisible(false);
      const yaw = solarCam.yawDeg * DEG2RAD;
      const pitch = Math.max(-80, Math.min(80, solarCam.pitchDeg)) * DEG2RAD;
      const dist = Math.max(3.5, Math.min(240, solarCam.distance));
      const cosPitch = Math.cos(pitch);
      const camX = this.solarFocusCurrent.x + Math.cos(yaw) * cosPitch * dist;
      const camY = this.solarFocusCurrent.y + Math.sin(pitch) * dist;
      const camZ = this.solarFocusCurrent.z + Math.sin(yaw) * cosPitch * dist;

      this.camera.fov = 45;
      this.camera.position.set(camX, camY, camZ);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.solarFocusCurrent);
    }
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.sunLight.position.set(0, 10, 0);
    this.sunLight.intensity = 1.55;
    this.hemiLight.intensity = state.flightCamera.freeFlight ? 0.8 : 0.55;

    this.glRenderer!.render(this.scene, this.camera);

    // Overlay labels & clickable HitTargets (zero shadowBlur!)
    const ctx = this.overlayCtx;
    const w = this.viewWidth;
    const h = this.viewHeight;
    ctx.clearRect(0, 0, w, h);
    const tryPlaceLabel = this.createLabelPlacer(ctx, w, h);
    const targets: HitTarget[] = [];

    // Sun target
    const sunScreen = this.projectWorldPoint(0, 0, 0);
    if (sunScreen.inFront && sunScreen.x >= -30 && sunScreen.x <= w + 30 && sunScreen.y >= -30 && sunScreen.y <= h + 30) {
      if (state.showLabels) {
        tryPlaceLabel(
          'Sol',
          sunScreen.x + 12,
          sunScreen.y,
          'left',
          '700 12px "Chakra Petch", system-ui, sans-serif',
          '#ffd966',
          1,
        );
      }
      targets.push({
        id: 'body:Sun',
        name: 'Sol',
        kind: 'star',
        x: sunScreen.x,
        y: sunScreen.y,
        altitude: 0,
        azimuth: 0,
        magnitude: -26.74,
        distanceAu: 0,
        category: 'Estrela G2V',
        worldPos: { x: 0, y: 0, z: 0 },
      });
    }

    // Planets
    for (const pose of poses) {
      const pWorld = planetPositions.get(pose.id);
      if (!pWorld) continue;
      const p = this.projectWorldPoint(pWorld.x, pWorld.y, pWorld.z);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }
      if (state.showLabels) {
        const distToCam = this.camera.position.distanceTo(pWorld);
        const approxPxRadius = Math.max(
          10,
          Math.min(72, (pose.visualRadius / Math.max(1, distToCam)) * (h * 1.2)),
        );
        tryPlaceLabel(
          pose.name,
          p.x + approxPxRadius + 6,
          p.y,
          'left',
          '600 11px "Chakra Petch", system-ui, sans-serif',
          pose.color,
          1,
        );
      }
      targets.push({
        id: `body:${pose.id}`,
        name: pose.name,
        kind: 'planet',
        x: p.x,
        y: p.y,
        altitude: 0,
        azimuth: 0,
        magnitude: 0,
        distanceAu: pose.distanceSunAu,
        velocityKmh: pose.speedKmS * 3600,
        worldPos: { x: pWorld.x, y: pWorld.y, z: pWorld.z },
      });
    }

    // Major moons (visible when zoomed close or labeled)
    for (const { moon, pos } of moonPositions.values()) {
      const p = this.projectWorldPoint(pos.x, pos.y, pos.z);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }
      const distToCam = this.camera.position.distanceTo(pos);
      if (state.showLabels && (distToCam < 48 || moon.id === 'Moon')) {
        tryPlaceLabel(
          moon.name,
          p.x + 7,
          p.y,
          'left',
          '500 9.5px "JetBrains Mono", ui-monospace, monospace',
          moon.color,
          0.88,
        );
      }
      targets.push({
        id: `moon:${moon.id}`,
        name: moon.name,
        kind: 'moon',
        x: p.x,
        y: p.y,
        altitude: 0,
        azimuth: 0,
        magnitude: 4.5,
        worldPos: { x: pos.x, y: pos.y, z: pos.z },
      });
    }

    this.onTargetsUpdated(targets, sunAlt);
  }

  private renderOverlayOrbit(
    state: GlobeRenderState,
    bodies: SolarSystemBodyInfo[],
    bodyPositions: Map<string, Vector3>,
    issOrbitPos: Vector3 | null,
    skyCtxOrbit: ReturnType<typeof computeSkyContext>,
    sunAlt: number,
  ): void {
    const ctx = this.overlayCtx;
    const w = this.viewWidth;
    const h = this.viewHeight;
    ctx.clearRect(0, 0, w, h);

    const targets: HitTarget[] = [];
    const tryPlaceLabel = this.createLabelPlacer(ctx, w, h);
    const camPos = {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };

    // 1. Solar system bodies (unoccluded by Earth)
    for (const body of bodies) {
      const pos = bodyPositions.get(body.id);
      if (!pos) continue;
      if (
        isRayBlockedBySphere(
          camPos,
          { x: pos.x, y: pos.y, z: pos.z },
          EARTH_RADIUS * 0.995,
        )
      ) {
        continue;
      }
      const p = this.projectWorldPoint(pos.x, pos.y, pos.z);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }
      if (state.showLabels) {
        tryPlaceLabel(
          body.name,
          p.x + 10,
          p.y,
          'left',
          '600 11px "Chakra Petch", system-ui, sans-serif',
          body.color,
          1,
        );
      }
      targets.push({
        id: `body:${body.id}`,
        name: body.name,
        kind: body.kind,
        x: p.x,
        y: p.y,
        altitude: body.altitude,
        azimuth: body.azimuth,
        magnitude: body.magnitude,
        distanceAu: body.distanceAu,
        distanceKm: body.distanceKm,
        phaseName: body.phaseName,
        phaseFraction: body.phaseFraction,
        worldPos: { x: pos.x, y: pos.y, z: pos.z },
      });
    }

    // 2. Live ISS marker in orbit
    if (state.iss && issOrbitPos) {
      const { telemetry, look } = state.iss;
      if (
        !isRayBlockedBySphere(
          camPos,
          { x: issOrbitPos.x, y: issOrbitPos.y, z: issOrbitPos.z },
          EARTH_RADIUS * 0.995,
        )
      ) {
        const p = this.projectWorldPoint(
          issOrbitPos.x,
          issOrbitPos.y,
          issOrbitPos.z,
        );
        if (p.inFront && p.x >= -30 && p.x <= w + 30 && p.y >= -30 && p.y <= h + 30) {
          if (state.showLabels) {
            tryPlaceLabel(
              'ISS',
              p.x + 10,
              p.y,
              'left',
              '600 10.5px "JetBrains Mono", ui-monospace, monospace',
              '#2ecc8f',
              1,
            );
          }
          targets.push({
            id: 'iss:25544',
            name: 'Estação Espacial (ISS)',
            kind: 'iss',
            x: p.x,
            y: p.y,
            altitude: look.altitude,
            azimuth: look.azimuth,
            magnitude: -2.5,
            distanceKm: look.slantRangeKm,
            velocityKmh: telemetry.velocityKmh,
            orbitalAltKm: telemetry.altitudeKm,
            visibility: telemetry.visibility,
            worldPos: { x: issOrbitPos.x, y: issOrbitPos.y, z: issOrbitPos.z },
          });
        }
      }
    }

    // 2.2 Deep-Space Relay Probe (probe:relay-01)
    if (
      this.relayProbeGroup.visible &&
      !isRayBlockedBySphere(
        camPos,
        {
          x: this.relayProbeWorldPos.x,
          y: this.relayProbeWorldPos.y,
          z: this.relayProbeWorldPos.z,
        },
        EARTH_RADIUS * 0.995,
      )
    ) {
      const p = this.projectWorldPoint(
        this.relayProbeWorldPos.x,
        this.relayProbeWorldPos.y,
        this.relayProbeWorldPos.z,
      );
      if (p.inFront && p.x >= -30 && p.x <= w + 30 && p.y >= -30 && p.y <= h + 30) {
        if (state.showLabels) {
          tryPlaceLabel(
            'Relay-01',
            p.x + 10,
            p.y,
            'left',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            '#1fc8d4',
            0.94,
          );
        }
        targets.push({
          id: 'probe:relay-01',
          name: 'Sonda Relay-01',
          kind: 'iss',
          x: p.x,
          y: p.y,
          altitude: 0,
          azimuth: 0,
          magnitude: 11.2,
          distanceKm: 35786,
          velocityKmh: 11068,
          orbitalAltKm: 35786,
          category: 'Sonda de Retransmissão',
          description: 'Sonda espacial em órbita alta de transferência terrestre. Modelo 3D CAD gerado com wrong-nebula/Sculta.',
          worldPos: {
            x: this.relayProbeWorldPos.x,
            y: this.relayProbeWorldPos.y,
            z: this.relayProbeWorldPos.z,
          },
        });
      }
    }

    // 2.5 Real-time Near-Earth Asteroids in orbit
    if (state.showAsteroids) {
      for (const ast of state.asteroidPositions) {
        if (isRayBlockedBySphere(camPos, ast.orbitPos, EARTH_RADIUS * 0.995)) {
          continue;
        }
        const p = this.projectWorldPoint(
          ast.orbitPos.x,
          ast.orbitPos.y,
          ast.orbitPos.z,
        );
        if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
          continue;
        }
        if (state.showLabels) {
          tryPlaceLabel(
            ast.item.name.replace(/\s*\(exemplo offline\)\s*/i, ''),
            p.x + 12,
            p.y,
            'left',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            ast.item.hazardous ? '#e85a24' : '#e8b024',
            0.95,
          );
        }
        targets.push({
          id: `asteroid:${ast.item.id}`,
          name: ast.item.name,
          kind: 'asteroid',
          x: p.x,
          y: p.y,
          altitude: ast.altitude,
          azimuth: ast.azimuth,
          magnitude: ast.item.hazardous ? 14.5 : 16.2,
          distanceKm: ast.currentDistanceKm,
          missDistanceKm: ast.item.missDistanceKm,
          missDistanceLunar: ast.item.missDistanceLunar,
          velocityKmh: ast.item.velocityKmh,
          diameterMinM: ast.item.diameterMinM,
          diameterMaxM: ast.item.diameterMaxM,
          hazardous: ast.item.hazardous,
          closeApproachDate: ast.item.closeApproachDate,
          hoursFromClosestApproach: ast.hoursFromClosestApproach,
          subLatDeg: ast.subLatDeg,
          subLonDeg: ast.subLonDeg,
          simulatedTrack: true,
          worldPos: { x: ast.orbitPos.x, y: ast.orbitPos.y, z: ast.orbitPos.z },
        });
      }
    }

    // 2.8 Deep-sky objects
    const rotQuatDs = this.celestialGroup.quaternion;
    for (const ds of this.deepSkyEntries) {
      const worldPos = this.tmpVec
        .copy(ds.eqDir)
        .applyQuaternion(rotQuatDs)
        .multiplyScalar(DEEP_SKY_RADIUS);
      const wx = worldPos.x;
      const wy = worldPos.y;
      const wz = worldPos.z;
      if (isRayBlockedBySphere(camPos, { x: wx, y: wy, z: wz }, EARTH_RADIUS * 0.995)) {
        continue;
      }
      const p = this.projectWorldPoint(wx, wy, wz);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }
      if (state.showLabels) {
        tryPlaceLabel(
          ds.meta.name,
          p.x + 12,
          p.y,
          'left',
          '500 10px "JetBrains Mono", ui-monospace, monospace',
          ds.meta.colorPrimary,
          0.86,
        );
      }
      const hor = fastRaDecToAltAz(skyCtxOrbit, ds.meta.raHours, ds.meta.decDeg);
      targets.push({
        id: `deepsky:${ds.meta.id}`,
        name: ds.meta.name,
        kind: 'deepsky',
        x: p.x,
        y: p.y,
        altitude: hor.altitude,
        azimuth: hor.azimuth,
        magnitude: ds.meta.magnitude,
        distanceLy: ds.meta.distanceLy,
        category: ds.meta.category,
        description: ds.meta.description,
        worldPos: { x: wx, y: wy, z: wz },
      });
    }

    // 3. City markers on visible hemisphere
    const obsDistToBsb = computeAngularDistanceDeg(
      state.location.lat,
      state.location.lon,
      BRAZIL_CAPITAL.lat,
      BRAZIL_CAPITAL.lon,
    );
    const sameAsCapital = obsDistToBsb < 0.25;

    const obsGlobe = latLonToGlobeVec3(
      state.location.lat,
      state.location.lon,
      EARTH_RADIUS + 0.08,
    );
    if (isPointOnVisibleHemisphere(obsGlobe, camPos)) {
      const p = this.projectWorldPoint(obsGlobe.x, obsGlobe.y, obsGlobe.z);
      if (p.inFront) {
        tryPlaceLabel(
          sameAsCapital
            ? 'Brasília, DF · Capital'
            : `${state.location.name} (Você)`,
          p.x + 18,
          p.y - 6,
          'left',
          '600 10.5px "JetBrains Mono", ui-monospace, monospace',
          sameAsCapital ? '#e8b024' : '#1fc8d4',
          0.95,
        );
      }
    }

    if (!sameAsCapital) {
      const bsbGlobe = latLonToGlobeVec3(
        BRAZIL_CAPITAL.lat,
        BRAZIL_CAPITAL.lon,
        EARTH_RADIUS + 0.08,
      );
      if (isPointOnVisibleHemisphere(bsbGlobe, camPos)) {
        const p = this.projectWorldPoint(bsbGlobe.x, bsbGlobe.y, bsbGlobe.z);
        if (p.inFront) {
          tryPlaceLabel(
            'Brasília, DF · Capital',
            p.x + 18,
            p.y + 6,
            'left',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            '#e8b024',
            0.92,
          );
        }
      }
    }

    // 3.5 Progressive Google-Earth global landmarks (zero shadowBlur!)
    if (state.showEarthLandmarks !== false) {
      const effectiveOrbitDist = state.flightCamera.freeFlight
        ? Math.hypot(camPos.x, camPos.y, camPos.z)
        : state.orbitCamera.distance;
      const visibleLandmarks = filterVisibleEarthLandmarks(effectiveOrbitDist, 28);
      for (const lm of visibleLandmarks) {
        const lmPos = latLonToGlobeVec3(lm.lat, lm.lon, EARTH_RADIUS + 0.08);
        if (!isPointOnVisibleHemisphere(lmPos, camPos)) continue;
        const p = this.projectWorldPoint(lmPos.x, lmPos.y, lmPos.z);
        if (!p.inFront || p.x < -24 || p.x > w + 24 || p.y < -24 || p.y > h + 24) {
          continue;
        }
        const pinColor = LANDMARK_CATEGORY_COLORS[lm.category];
        const isSelected = state.selectedId === `landmark:${lm.id}`;

        ctx.save();
        ctx.fillStyle = pinColor;
        ctx.globalAlpha = isSelected ? 1 : 0.88;
        ctx.beginPath();
        ctx.arc(p.x, p.y, isSelected ? 4.2 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (isSelected) {
          ctx.strokeStyle = pinColor;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        const isObsDuplicate =
          computeAngularDistanceDeg(lm.lat, lm.lon, state.location.lat, state.location.lon) < 0.25;
        const isBsbDuplicate =
          computeAngularDistanceDeg(lm.lat, lm.lon, BRAZIL_CAPITAL.lat, BRAZIL_CAPITAL.lon) < 0.25;

        if (state.showLabels && !isObsDuplicate && !isBsbDuplicate) {
          tryPlaceLabel(
            lm.name,
            p.x + 8,
            p.y,
            'left',
            '500 9.5px "JetBrains Mono", ui-monospace, monospace',
            pinColor,
            0.88,
          );
        }

        targets.push({
          id: `landmark:${lm.id}`,
          name: lm.name,
          kind: 'landmark',
          x: p.x,
          y: p.y,
          altitude: 0,
          azimuth: 0,
          magnitude: 0,
          subLatDeg: lm.lat,
          subLonDeg: lm.lon,
          country: lm.country,
          elevationM: lm.elevation,
          category: LANDMARK_CATEGORY_LABELS[lm.category],
          description: lm.description,
          worldPos: { x: lmPos.x, y: lmPos.y, z: lmPos.z },
        });
      }
    }

    // 4. Bright named stars
    const rotQuat = this.celestialGroup.quaternion;
    for (const star of this.namedStars) {
      if (star.mag > 3.5) break;
      const worldPos = this.tmpVec
        .copy(star.eqDir)
        .applyQuaternion(rotQuat)
        .multiplyScalar(SKY_RADIUS);
      const wx = worldPos.x;
      const wy = worldPos.y;
      const wz = worldPos.z;
      if (
        isRayBlockedBySphere(camPos, { x: wx, y: wy, z: wz }, EARTH_RADIUS * 0.995)
      ) {
        continue;
      }
      const p = this.projectWorldPoint(wx, wy, wz);
      if (!p.inFront || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
        continue;
      }

      const hor = fastRaDecToAltAz(skyCtxOrbit, star.ra, star.dec);
      targets.push({
        id: star.id,
        name: star.name,
        kind: 'star',
        x: p.x,
        y: p.y,
        altitude: hor.altitude,
        azimuth: hor.azimuth,
        magnitude: star.mag,
        worldPos: { x: wx, y: wy, z: wz },
      });

      if (state.showLabels && star.mag <= 1.85) {
        tryPlaceLabel(
          star.name,
          p.x + 7,
          p.y,
          'left',
          '500 10px "Chakra Petch", system-ui, sans-serif',
          '#eae6dc',
          0.78,
        );
      }
    }

    // 5. Constellations
    if (state.showConstellations && state.showLabels) {
      for (const cl of this.constellationLabels) {
        const worldPos = this.tmpVec
          .copy(cl.eqDir)
          .applyQuaternion(rotQuat)
          .multiplyScalar(CONSTELLATION_RADIUS);
        const wx = worldPos.x;
        const wy = worldPos.y;
        const wz = worldPos.z;
        if (
          isRayBlockedBySphere(
            camPos,
            { x: wx, y: wy, z: wz },
            EARTH_RADIUS * 0.995,
          )
        ) {
          continue;
        }
        const p = this.projectWorldPoint(wx, wy, wz);
        if (p.inFront) {
          tryPlaceLabel(
            cl.name,
            p.x,
            p.y,
            'center',
            '600 9.5px "Chakra Petch", system-ui, sans-serif',
            'rgba(162, 169, 176, 0.56)',
            1,
          );
        }
      }
    }

    this.onTargetsUpdated(targets, sunAlt);
  }

  private renderOverlayGalaxy(state: GlobeRenderState, sunAlt: number): void {
    const ctx = this.overlayCtx;
    const w = this.viewWidth;
    const h = this.viewHeight;
    ctx.clearRect(0, 0, w, h);

    if (!this.galaxyAssembly) {
      this.onTargetsUpdated([], sunAlt);
      return;
    }

    const tryPlaceLabel = this.createLabelPlacer(ctx, w, h);
    const targets: HitTarget[] = [];

    // Subtle concentric scale ring badges (15k, 30k, 50k al)
    if (state.showGrid && state.showLabels) {
      for (const ly of GALAXY_SCALE_RINGS_LY) {
        const r = Math.min(GALAXY_DISK_RADIUS * 1.12, ly / 300);
        const pt = this.projectWorldPoint(r, 0, 0);
        if (pt.inFront && pt.x >= 8 && pt.x <= w - 8 && pt.y >= 8 && pt.y <= h - 8) {
          tryPlaceLabel(
            `${Math.round(ly / 1000)}k al`,
            pt.x,
            pt.y - 6,
            'center',
            '500 9px "JetBrains Mono", ui-monospace, monospace',
            'rgba(124, 188, 240, 0.72)',
            0.85,
          );
        }
      }
    }

    const projected = this.galaxyAssembly.collectProjectedLandmarks(this.camera, w, h);
    for (const item of projected) {
      if (!item.visible) continue;
      const lm = item.landmark;
      const isSol = lm.id === 'sol';
      const isCore = lm.id === 'sgr-a';
      const isSelected = state.selectedId === `galaxy:${lm.id}`;
      const pinColor = isSol ? '#5ef2ff' : lm.colorHex;

      ctx.save();
      ctx.strokeStyle = pinColor;
      ctx.lineWidth = isSol || isSelected ? 1.7 : 1.15;
      ctx.globalAlpha = isSol || isCore || isSelected ? 0.95 : 0.78;
      ctx.beginPath();
      ctx.arc(item.x, item.y, isSol ? 7.5 : isSelected ? 7 : 4.2, 0, Math.PI * 2);
      ctx.stroke();

      if (isSol) {
        ctx.strokeStyle = '#ffd46b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(item.x, item.y, 11.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = pinColor;
      ctx.beginPath();
      ctx.arc(item.x, item.y, isSol || isCore ? 2.6 : 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (state.showLabels) {
        const labelText = isSol ? 'Sol (Você)' : lm.name;
        tryPlaceLabel(
          labelText,
          item.x + (isSol ? 15 : 10),
          item.y,
          'left',
          isSol || isCore
            ? '700 11px "Chakra Petch", system-ui, sans-serif'
            : '500 9.5px "JetBrains Mono", ui-monospace, monospace',
          pinColor,
          isSol || isCore ? 1 : 0.9,
        );
      }

      targets.push({
        id: `galaxy:${lm.id}`,
        name: lm.name,
        kind: 'galaxy',
        x: item.x,
        y: item.y,
        altitude: 0,
        azimuth: 0,
        magnitude: 0,
        distanceLy: lm.distanceLy,
        category: lm.category,
        region: lm.region,
        description: lm.description,
        diveMode: lm.diveMode as HitTarget['diveMode'],
        worldPos: {
          x: lm.position.x,
          y: lm.position.y,
          z: lm.position.z,
        },
      });
    }

    this.onTargetsUpdated(targets, sunAlt);
  }

  private renderOverlaySurface(
    state: GlobeRenderState,
    bodies: SolarSystemBodyInfo[],
    bodyPositions: Map<string, Vector3>,
    issSkyPos: Vector3 | null,
    skyCtx: ReturnType<typeof computeSkyContext>,
    starAlphaScale: number,
    sunAlt: number,
  ): void {
    const ctx = this.overlayCtx;
    const w = this.viewWidth;
    const h = this.viewHeight;
    ctx.clearRect(0, 0, w, h);

    const targets: HitTarget[] = [];
    const tryPlaceLabel = this.createLabelPlacer(ctx, w, h);

    // 1. Solar system bodies above horizon
    for (const body of bodies) {
      if (body.altitude < 0) continue;
      const pos = bodyPositions.get(body.id);
      if (!pos) continue;
      const p = this.projectWorldPoint(pos.x, pos.y, pos.z);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }

      if (state.showLabels) {
        tryPlaceLabel(
          body.name,
          p.x + 11,
          p.y,
          'left',
          '600 11px "Chakra Petch", system-ui, sans-serif',
          body.color,
          1,
        );
      }

      targets.push({
        id: `body:${body.id}`,
        name: body.name,
        kind: body.kind,
        x: p.x,
        y: p.y,
        altitude: body.altitude,
        azimuth: body.azimuth,
        magnitude: body.magnitude,
        distanceAu: body.distanceAu,
        distanceKm: body.distanceKm,
        phaseName: body.phaseName,
        phaseFraction: body.phaseFraction,
      });
    }

    // 2. ISS in sky (or horizon bearing indicator)
    if (state.iss) {
      const { telemetry, look } = state.iss;
      if (look.visibleAboveHorizon && issSkyPos) {
        const p = this.projectWorldPoint(issSkyPos.x, issSkyPos.y, issSkyPos.z);
        if (p.inFront && p.x >= -30 && p.x <= w + 30 && p.y >= -30 && p.y <= h + 30) {
          if (state.showLabels) {
            tryPlaceLabel(
              'ISS',
              p.x + 11,
              p.y,
              'left',
              '600 10.5px "JetBrains Mono", ui-monospace, monospace',
              '#2ecc8f',
              1,
            );
          }
          targets.push({
            id: 'iss:25544',
            name: 'Estação Espacial (ISS)',
            kind: 'iss',
            x: p.x,
            y: p.y,
            altitude: look.altitude,
            azimuth: look.azimuth,
            magnitude: -2.5,
            distanceKm: look.slantRangeKm,
            velocityKmh: telemetry.velocityKmh,
            orbitalAltKm: telemetry.altitudeKm,
            visibility: telemetry.visibility,
          });
        }
      } else {
        const bearingVec = altAzToLocalVec3(0, look.azimuth, HORIZON_RADIUS);
        const p = this.projectWorldPoint(
          bearingVec.x,
          bearingVec.y,
          bearingVec.z,
        );
        if (p.inFront && p.x >= 10 && p.x <= w - 10 && p.y >= 10 && p.y <= h - 10) {
          ctx.fillStyle = 'rgba(46, 204, 143, 0.85)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
          ctx.fill();
          if (state.showLabels) {
            tryPlaceLabel(
              'ISS (abaixo)',
              p.x,
              p.y + 13,
              'center',
              '600 9.5px "JetBrains Mono", ui-monospace, monospace',
              'rgba(46, 204, 143, 0.85)',
              1,
            );
          }
        }
      }
    }

    // 2.5 Real-time Near-Earth Asteroids above horizon
    if (state.showAsteroids) {
      for (const ast of state.asteroidPositions) {
        if (ast.altitude < 0) continue;
        const worldPos = altAzToLocalVec3(ast.altitude, ast.azimuth, 355);
        const p = this.projectWorldPoint(worldPos.x, worldPos.y, worldPos.z);
        if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
          continue;
        }
        if (state.showLabels) {
          tryPlaceLabel(
            ast.item.name.replace(/\s*\(exemplo offline\)\s*/i, ''),
            p.x + 10,
            p.y,
            'left',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            ast.item.hazardous ? '#e85a24' : '#e8b024',
            0.95,
          );
        }
        targets.push({
          id: `asteroid:${ast.item.id}`,
          name: ast.item.name,
          kind: 'asteroid',
          x: p.x,
          y: p.y,
          altitude: ast.altitude,
          azimuth: ast.azimuth,
          magnitude: ast.item.hazardous ? 14.5 : 16.2,
          distanceKm: ast.currentDistanceKm,
          missDistanceKm: ast.item.missDistanceKm,
          missDistanceLunar: ast.item.missDistanceLunar,
          velocityKmh: ast.item.velocityKmh,
          diameterMinM: ast.item.diameterMinM,
          diameterMaxM: ast.item.diameterMaxM,
          hazardous: ast.item.hazardous,
          closeApproachDate: ast.item.closeApproachDate,
          hoursFromClosestApproach: ast.hoursFromClosestApproach,
          subLatDeg: ast.subLatDeg,
          subLonDeg: ast.subLonDeg,
          simulatedTrack: true,
        });
      }
    }

    // 3. Horizon cardinals & Observatory label & Brasília bearing cue
    const cardinals: { label: string; az: number; major: boolean }[] = [
      { label: 'N', az: 0, major: true },
      { label: 'NE', az: 45, major: false },
      { label: 'L', az: 90, major: true },
      { label: 'SE', az: 135, major: false },
      { label: 'S', az: 180, major: true },
      { label: 'SO', az: 225, major: false },
      { label: 'O', az: 270, major: true },
      { label: 'NO', az: 315, major: false },
    ];
    for (const c of cardinals) {
      const pos = altAzToLocalVec3(1.5, c.az, HORIZON_RADIUS);
      const p = this.projectWorldPoint(pos.x, pos.y, pos.z);
      if (!p.inFront) continue;
      const color =
        c.label === 'N' ? '#e85a24' : c.major ? '#eae6dc' : '#6c747e';
      const font = c.major
        ? '700 12px "JetBrains Mono", ui-monospace, monospace'
        : '500 10px "JetBrains Mono", ui-monospace, monospace';
      tryPlaceLabel(c.label, p.x, p.y, 'center', font, color, 1);
    }

    if (state.showLabels) {
      const obsLabelPos = altAzToLocalVec3(5.2, OBSERVATORY_AZIMUTH_DEG, OBSERVATORY_DISTANCE);
      const op = this.projectWorldPoint(obsLabelPos.x, obsLabelPos.y, obsLabelPos.z);
      if (op.inFront && op.x >= 10 && op.x <= w - 10 && op.y >= 10 && op.y <= h - 10) {
        tryPlaceLabel(
          'Observatório',
          op.x,
          op.y,
          'center',
          '500 9.5px "JetBrains Mono", ui-monospace, monospace',
          'rgba(162, 196, 214, 0.72)',
          1,
        );
      }
    }

    const distToCapital = computeAngularDistanceDeg(
      state.location.lat,
      state.location.lon,
      BRAZIL_CAPITAL.lat,
      BRAZIL_CAPITAL.lon,
    );
    if (distToCapital > 0.25) {
      const bsbAz = computeInitialBearingDeg(
        state.location.lat,
        state.location.lon,
        BRAZIL_CAPITAL.lat,
        BRAZIL_CAPITAL.lon,
      );
      const bsbVec = altAzToLocalVec3(0, bsbAz, HORIZON_RADIUS);
      const p = this.projectWorldPoint(bsbVec.x, bsbVec.y, bsbVec.z);
      if (p.inFront && p.x >= 10 && p.x <= w - 10 && p.y >= 10 && p.y <= h - 10) {
        ctx.fillStyle = '#e8b024';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        if (state.showLabels) {
          tryPlaceLabel(
            'Brasília',
            p.x,
            p.y - 12,
            'center',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            '#e8b024',
            0.9,
          );
        }
      }
    }

    // 4. Named stars above horizon
    const labelMagCutoff = state.surfaceCamera.fovDeg <= 45 ? 3.2 : 1.85;
    for (const star of this.namedStars) {
      const hor = fastRaDecToAltAz(skyCtx, star.ra, star.dec);
      if (hor.altitude < 0) continue;
      const worldPos = altAzToLocalVec3(hor.altitude, hor.azimuth, SKY_RADIUS);
      const p = this.projectWorldPoint(worldPos.x, worldPos.y, worldPos.z);
      if (!p.inFront || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
        continue;
      }

      targets.push({
        id: star.id,
        name: star.name,
        kind: 'star',
        x: p.x,
        y: p.y,
        altitude: hor.altitude,
        azimuth: hor.azimuth,
        magnitude: star.mag,
      });

      if (state.showLabels && star.mag <= labelMagCutoff) {
        tryPlaceLabel(
          star.name,
          p.x + 8,
          p.y,
          'left',
          '500 10.5px "Chakra Petch", system-ui, sans-serif',
          '#eae6dc',
          0.78 * starAlphaScale,
        );
      }
    }

    // 4.5 Deep-sky objects above horizon
    for (const ds of this.deepSkyEntries) {
      const hor = fastRaDecToAltAz(skyCtx, ds.meta.raHours, ds.meta.decDeg);
      if (hor.altitude < 0) continue;
      const worldPos = altAzToLocalVec3(hor.altitude, hor.azimuth, DEEP_SKY_RADIUS);
      const p = this.projectWorldPoint(worldPos.x, worldPos.y, worldPos.z);
      if (!p.inFront || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) {
        continue;
      }
      targets.push({
        id: `deepsky:${ds.meta.id}`,
        name: ds.meta.name,
        kind: 'deepsky',
        x: p.x,
        y: p.y,
        altitude: hor.altitude,
        azimuth: hor.azimuth,
        magnitude: ds.meta.magnitude,
        distanceLy: ds.meta.distanceLy,
        category: ds.meta.category,
        description: ds.meta.description,
      });
      if (state.showLabels) {
        tryPlaceLabel(
          ds.meta.name,
          p.x + 12,
          p.y,
          'left',
          '500 10px "JetBrains Mono", ui-monospace, monospace',
          ds.meta.colorPrimary,
          0.85 * starAlphaScale,
        );
      }
    }

    // 5. Constellation names above horizon
    if (state.showConstellations && state.showLabels) {
      const rotQuat = this.celestialGroup.quaternion;
      for (const cl of this.constellationLabels) {
        const worldPos = this.tmpVec
          .copy(cl.eqDir)
          .applyQuaternion(rotQuat)
          .multiplyScalar(CONSTELLATION_RADIUS);
        if (worldPos.y < 0) continue;
        const p = this.projectWorldPoint(worldPos.x, worldPos.y, worldPos.z);
        if (p.inFront) {
          tryPlaceLabel(
            cl.name,
            p.x,
            p.y,
            'center',
            '600 10px "Chakra Petch", system-ui, sans-serif',
            'rgba(162, 169, 176, 0.56)',
            1,
          );
        }
      }
    }

    this.onTargetsUpdated(targets, sunAlt);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelScheduledFrame();

    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
    }
    this.reducedMotionMql?.removeEventListener?.('change', this.onReducedMotionChangeBound);

    this.disposeQualityResources();
    for (const model of this.cachedModels.values()) {
      disposeObject3DTree(model);
    }
    this.cachedModels.clear();
    this.pendingModelSlots.clear();
    this.modelPack?.dispose();
    this.planetTextureLoader?.dispose();
    this.texturePack?.dispose();
    this.glowTexture?.dispose();
    this.glRenderer?.dispose();
    this.fallbackEl?.remove();
    this.fallbackEl = null;
  }
}
