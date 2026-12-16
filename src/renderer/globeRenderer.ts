import {
  AdditiveBlending,
  BackSide,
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
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  Points,
  RingGeometry,
  Scene,
  ShaderMaterial,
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
import { FlightCameraState, getFlightBasis } from '../astronomy/flightMath';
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
import { MAX_DPR } from '../config/constants';
import {
  createProceduralTextureBank,
  disposeTextureBank,
  ProceduralTextureBank,
} from './proceduralTextures';
import { TexturePackManager } from './texturePack';
import { CockpitAssembly, createNasaPunkCockpit } from './cockpitGeometry';
import {
  AsteroidMineralClass,
  AsteroidVariantBank,
  CelestialBodyMeshId,
  CelestialMeshCatalog,
  createAsteroidVariantBank,
  createCelestialMeshCatalog,
} from './celestialMeshes';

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
  selectedId: string | null;
  cameraMode: CameraMode;
  orbitCamera: OrbitCameraState;
  flightCamera: FlightCameraState;
  surfaceCamera: SurfaceCameraState;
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

const EARTH_RADIUS = 10;
const SKY_RADIUS = 450;
const CONSTELLATION_RADIUS = 446;
const DEEP_SKY_RADIUS = 438;
const BODY_RADIUS = 380;
const HORIZON_RADIUS = 100;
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
  const idx = ((hash % ASTEROID_MINERALS.length) + ASTEROID_MINERALS.length) % ASTEROID_MINERALS.length;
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

  // Concentric ground range rings at y = -0.05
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

  // Radial spokes every 30°
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = deg * DEG2RAD;
    const sx = Math.sin(rad);
    const cz = -Math.cos(rad);
    gridPos.push(10 * sx, -0.05, 10 * cz, radius * sx, -0.05, radius * cz);
  }

  // Horizon ring + 15° compass ticks at y = 0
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

  // Altitude guide rings at 30° and 60° on sky sphere (radius = HORIZON_RADIUS)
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

  private glRenderer: WebGLRenderer | null = null;
  private fallbackEl: HTMLElement | null = null;
  private webglLost = false;
  private dirty = true;
  private rafPending = false;
  private viewWidth = 800;
  private viewHeight = 600;
  private dpr = 1;

  private scene!: Scene;
  private camera!: PerspectiveCamera;
  private glowTexture!: CanvasTexture;
  private textures!: ProceduralTextureBank;
  private texturePack!: TexturePackManager;
  private celestialMeshes!: CelestialMeshCatalog;
  private asteroidBank!: AsteroidVariantBank;
  private cockpit!: CockpitAssembly;
  private sunLight!: DirectionalLight;
  private hemiLight!: HemisphereLight;

  private celestialGroup!: Group;
  private earthGroup!: Group;
  private surfaceGroup!: Group;
  private bodiesGroup!: Group;

  private starPoints: Points | null = null;
  private starMaterial: ShaderMaterial | null = null;
  private milkyWayPoints: Points | null = null;
  private milkyWayMaterial: ShaderMaterial | null = null;
  private deepSkyGroup!: Group;
  private deepSkyEntries: DeepSkyEntry[] = [];
  private constellationLines: LineSegments | null = null;
  private constellationMaterial: LineBasicMaterial | null = null;
  private coastlineLines: LineSegments | null = null;
  private coastlineMaterial: LineBasicMaterial | null = null;

  private earthMaterial!: ShaderMaterial;
  private earthMinorGrid!: LineSegments;
  private earthMajorGrid!: LineSegments;
  private observerMarker!: Group;
  private brasiliaMarker!: Group;
  private issOrbitGroup!: Group;
  private issNadirLine!: Line;
  private issFootprintRing!: Mesh;
  private issSkyMarker!: Group;

  private surfaceGridLines!: LineSegments;
  private surfaceHorizonLines!: LineSegments;
  private surfaceAltGuidesLines!: LineSegments;

  private asteroidsOrbitGroup!: Group;
  private asteroidsSkyGroup!: Group;
  private asteroidPhaGlowMat!: SpriteMaterial;
  private asteroidNormalGlowMat!: SpriteMaterial;
  private asteroidTrailMat!: LineBasicMaterial;
  private asteroidTrailsLine: LineSegments | null = null;
  private asteroidTrailsVertexCapacity = 0;
  private orbitAsteroidPool: AsteroidMarkerVisual[] = [];
  private skyAsteroidPool: AsteroidMarkerVisual[] = [];

  private skyDomeMaterial!: ShaderMaterial;
  private bodyVisuals = new Map<string, BodyVisual>();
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
  private namedStars: NamedStarEntry[] = [];
  private constellationLabels: ConstellationLabelEntry[] = [];

  private readonly tmpVec = new Vector3();
  private readonly tmpNormal = new Vector3();
  private readonly tmpMat4 = new Matrix4();
  private readonly tmpZenithColor = new Color();
  private readonly tmpHorizonColor = new Color();
  private readonly tmpBelowColor = new Color('#07090d');

  private onContextLostBound = (e: Event): void => {
    e.preventDefault();
    this.webglLost = true;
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

  constructor(
    canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    getState: () => GlobeRenderState,
    onTargetsUpdated: (targets: HitTarget[], sunAltitudeDeg: number) => void,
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

    try {
      this.glRenderer = new WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'low-power',
      });
      this.glRenderer.shadowMap.enabled = false;
      this.glRenderer.setClearColor(0x07090d, 1);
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
    this.camera = new PerspectiveCamera(45, 1, 0.2, 1200);
    this.glowTexture = createRadialGlowTexture();
    this.textures = createProceduralTextureBank();
    const maxAniso = this.glRenderer?.capabilities.getMaxAnisotropy() ?? 2;
    this.texturePack = new TexturePackManager({
      anisotropy: Math.min(4, maxAniso),
      onTextureReady: () => this.requestRender(),
    });
    void this.texturePack.getManifest();
    this.celestialMeshes = createCelestialMeshCatalog({
      preset: 'balanced',
      unitRadius: 1,
      saturnRingInnerRatio: 1.45,
      saturnRingOuterRatio: 2.35,
    });

    this.sunLight = new DirectionalLight(0xfff4df, 1.85);
    this.sunLight.castShadow = false;
    this.sunLight.position.set(120, 60, 100);
    this.hemiLight = new HemisphereLight(0x8bb8e8, 0x1a2230, 0.58);
    this.scene.add(this.sunLight, this.hemiLight);

    this.cockpit = createNasaPunkCockpit({
      detail: 'balanced',
      scale: 1,
      cockpitHullTextures: this.texturePack.loadPbrSet('cockpitHull'),
      ceramicPanelTextures: this.texturePack.loadPbrSet('ceramicPanel'),
    });
    this.cockpit.setVisible(false);
    this.camera.add(this.cockpit.group);
    this.scene.add(this.camera);

    this.celestialGroup = new Group();
    this.earthGroup = new Group();
    this.surfaceGroup = new Group();
    this.bodiesGroup = new Group();
    this.scene.add(
      this.celestialGroup,
      this.earthGroup,
      this.surfaceGroup,
      this.bodiesGroup,
    );

    this.buildDeepSpaceEnvironment();
    this.buildEarthGroup();
    this.buildSurfaceGroup();
    this.buildSolarBodies();
    this.buildAsteroidResources();
  }

  private buildDeepSpaceEnvironment(): void {
    // Milky Way galactic dust band (single THREE.Points draw call)
    const mwSamples = generateMilkyWaySamples(900);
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
        vertexShader: `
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
        fragmentShader: `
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

    // Real Supernova Remnants, Nebulae & Andromeda Galaxy
    this.deepSkyGroup = new Group();
    this.deepSkyEntries = [];

    for (const meta of DEEP_SKY_OBJECTS) {
      const tex =
        meta.style === 'snr'
          ? this.textures.supernovaRemnant
          : meta.style === 'galaxy'
            ? this.textures.galaxySpiral
            : this.texturePack.loadNebulaVeil();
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
  }

  private buildCityMarker(hexColor: number, ringInner: number, ringOuter: number): Group {
    const group = new Group();
    const beaconGeo = this.trackGeometry(new OctahedronGeometry(0.14, 0));
    const beaconMat = this.trackMaterial(
      new MeshBasicMaterial({ color: hexColor }),
    );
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

  private buildEarthGroup(): void {
    const earthGeo = this.celestialMeshes.getBodyGeometry('Earth');
    this.earthMaterial = this.trackMaterial(
      new ShaderMaterial({
        uniforms: {
          uSunDir: { value: new Vector3(1, 0, 0) },
          uNightColor: { value: new Color('#080d14') },
          uDayColor: { value: new Color('#122436') },
          uRimColor: { value: new Color('#1fc8d4') },
          uSurfaceTex: { value: this.textures.earthSurface },
        },
        vertexShader: `
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPos = worldPos.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uSunDir;
          uniform vec3 uNightColor;
          uniform vec3 uDayColor;
          uniform vec3 uRimColor;
          uniform sampler2D uSurfaceTex;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          varying vec2 vUv;
          void main() {
            vec3 n = normalize(vWorldNormal);
            vec3 v = normalize(cameraPosition - vWorldPos);
            float sunDot = dot(n, normalize(uSunDir));
            float dayMix = smoothstep(-0.14, 0.22, sunDot);
            vec3 texCol = texture2D(uSurfaceTex, vUv).rgb;
            vec3 nightBase = mix(uNightColor, texCol, 0.32);
            vec3 dayBase = mix(uDayColor, texCol, 0.72);
            vec3 base = mix(nightBase, dayBase, dayMix);
            float twilight = exp(-pow(sunDot * 7.5, 2.0)) * 0.14;
            float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
            vec3 col = base + vec3(0.22, 0.45, 0.78) * twilight + uRimColor * fresnel * 0.48;
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    const earthMesh = new Mesh(earthGeo, this.earthMaterial);
    earthMesh.scale.setScalar(EARTH_RADIUS);
    this.earthGroup.add(earthMesh);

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
    atmosHalo.scale.setScalar(EARTH_RADIUS * 2.45);
    this.earthGroup.add(atmosHalo);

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
        opacity: 0.30,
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

    // Live ISS orbit marker + nadir beam + ground ring
    this.issOrbitGroup = new Group();
    const issMat = this.trackMaterial(new MeshBasicMaterial({ color: 0x2ecc8f }));
    const issCore = new Mesh(
      this.trackGeometry(new OctahedronGeometry(0.16, 0)),
      issMat,
    );
    const issPanels = new Mesh(
      this.trackGeometry(new BoxGeometry(0.55, 0.04, 0.14)),
      issMat,
    );
    this.issOrbitGroup.add(issCore, issPanels);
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

    const footGeo = this.trackGeometry(new RingGeometry(0.12, 0.18, 20));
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

    this.earthGroup.add(
      this.issOrbitGroup,
      this.issNadirLine,
      this.issFootprintRing,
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
        },
        vertexShader: `
          varying vec3 vLocalDir;
          void main() {
            vLocalDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uZenithColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uBelowColor;
          varying vec3 vLocalDir;
          void main() {
            float y = vLocalDir.y;
            vec3 col = y >= 0.0
              ? mix(uHorizonColor, uZenithColor, pow(clamp(y, 0.0, 1.0), 0.65))
              : mix(uHorizonColor, uBelowColor, smoothstep(0.0, -0.15, y));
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
    const groundMat = this.trackMaterial(
      new MeshBasicMaterial({ color: 0x0a0d12 }),
    );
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

    this.surfaceGroup.add(
      this.surfaceGridLines,
      this.surfaceHorizonLines,
      this.surfaceAltGuidesLines,
    );
  }

  private buildSolarBodies(): void {
    const saturnRingGeo = this.celestialMeshes.getSaturnRingGeometry();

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
    const bodyColors: Record<string, string> = {
      Sun: '#ffd966',
      Moon: '#e8ecf4',
      Mercury: '#c4b8a6',
      Venus: '#fff1c9',
      Mars: '#e66e4c',
      Jupiter: '#f0cfa0',
      Saturn: '#e7d29b',
      Uranus: '#8be2e6',
      Neptune: '#5c8cff',
    };

    for (const id of bodyIds) {
      const group = new Group();
      const radius = BODY_VISUAL_RADIUS[id] ?? 2.5;
      const color = bodyColors[id] ?? '#ffffff';
      const tex =
        id === 'Sun'
          ? this.textures.sun
          : id === 'Moon'
            ? this.textures.moon
            : this.textures.planets[id];

      const bodyGeo = this.celestialMeshes.getBodyGeometry(id as CelestialBodyMeshId);
      const sphereMat =
        id === 'Sun'
          ? this.trackMaterial(
              new MeshBasicMaterial({
                color: tex ? '#ffffff' : color,
                map: tex,
              }),
            )
          : this.trackMaterial(
              new MeshStandardMaterial({
                color: tex ? '#ffffff' : color,
                map: tex,
                roughness: 0.88,
                metalness: 0.04,
                flatShading: false,
                emissive: new Color(color),
                emissiveIntensity: 0.14,
              }),
            );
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
        const ring = new Mesh(saturnRingGeo, ringMat);
        ring.scale.setScalar(radius);
        ring.rotation.set(1.15, 0.2, 0.25);
        group.add(ring);
      }

      this.bodiesGroup.add(group);
      this.bodyVisuals.set(id, { group, radius });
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

  private buildAsteroidResources(): void {
    this.asteroidBank = createAsteroidVariantBank({
      preset: 'balanced',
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
        opacity: 0.7,
        depthWrite: false,
      }),
    );

    this.asteroidsOrbitGroup = new Group();
    this.asteroidsSkyGroup = new Group();
    this.earthGroup.add(this.asteroidsOrbitGroup);
    this.bodiesGroup.add(this.asteroidsSkyGroup);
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

  private updateAsteroids3D(
    state: GlobeRenderState,
    isOrbit: boolean,
  ): void {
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
        const s = ast.visualScale;
        entry.mesh.scale.set(1.18 * s, 0.84 * s, 0.96 * s);
        entry.mesh.rotation.set(
          spinPhase + i * 0.9,
          spinPhase * 0.7 + i * 1.4,
          i * 0.5,
        );
        entry.glow.scale.setScalar(0.85 * s);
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
          const rHead = ast.item.hazardous ? 0.91 : 0.91;
          const gHead = ast.item.hazardous ? 0.35 : 0.69;
          const bHead = ast.item.hazardous ? 0.14 : 0.14;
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

    const count = stars.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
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

      sizes[i] = Math.max(1.4, Math.min(6.2, 4.4 - mag * 0.55));
      alphas[i] = Math.max(0.24, Math.min(1.0, 1.12 - mag * 0.14));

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

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new Float32BufferAttribute(alphas, 1));

    if (!this.starMaterial) {
      this.starMaterial = this.trackMaterial(
        new ShaderMaterial({
          uniforms: {
            uPixelRatio: { value: this.dpr },
            uSizeScale: { value: 1.0 },
            uAlphaScale: { value: 1.0 },
            uSprite: { value: this.glowTexture },
          },
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: AdditiveBlending,
          vertexShader: `
            attribute float aSize;
            attribute float aAlpha;
            attribute vec3 aColor;
            uniform float uPixelRatio;
            uniform float uSizeScale;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vColor = aColor;
              vAlpha = aAlpha;
              vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
              gl_Position = projectionMatrix * mvPosition;
              gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio, 1.2, 18.0);
            }
          `,
          fragmentShader: `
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
          opacity: 0.72,
        }),
      );
    }
    this.coastlineLines = new LineSegments(geo, this.coastlineMaterial);
    this.earthGroup.add(this.coastlineLines);
  }

  /** Marks scene dirty and schedules a single frame without running a continuous 60fps loop. */
  public requestRender(): void {
    this.dirty = true;
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      if (this.dirty) {
        this.dirty = false;
        this.renderNow();
      }
    });
  }

  public resize(): { width: number; height: number } {
    this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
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
    }

    this.requestRender();
    return { width, height };
  }

  private updateSkyDomeColors(sunAlt: number): void {
    if (sunAlt > 5) {
      this.tmpZenithColor.set('#10263f');
      this.tmpHorizonColor.set('#2c4b6e');
    } else if (sunAlt > -6) {
      this.tmpZenithColor.set('#0b1424');
      this.tmpHorizonColor.set('#302636');
    } else if (sunAlt > -18) {
      this.tmpZenithColor.set('#080d16');
      this.tmpHorizonColor.set('#132133');
    } else {
      this.tmpZenithColor.set('#07090d');
      this.tmpHorizonColor.set('#0e1622');
    }
    this.skyDomeMaterial.uniforms.uZenithColor.value.copy(this.tmpZenithColor);
    this.skyDomeMaterial.uniforms.uHorizonColor.value.copy(this.tmpHorizonColor);
    this.skyDomeMaterial.uniforms.uBelowColor.value.copy(this.tmpBelowColor);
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

  private renderNow(): void {
    if (!this.glRenderer || this.webglLost) {
      this.overlayCtx.clearRect(0, 0, this.viewWidth, this.viewHeight);
      this.onTargetsUpdated([], -30);
      return;
    }

    const state = this.getState();
    const { date, location, cameraMode } = state;

    this.syncStars(state.stars);
    this.syncConstellations(state.constellations);
    this.syncCoastlines(state.coastlines);

    if (this.constellationLines) {
      this.constellationLines.visible = state.showConstellations;
    }
    this.earthMinorGrid.visible = state.showGrid;
    this.earthMajorGrid.visible = state.showGrid;
    this.surfaceGridLines.visible = state.showGrid;
    this.surfaceAltGuidesLines.visible = state.showGrid;

    const bodies = getSolarSystemBodies(date, location);
    const skyCtx = computeSkyContext(date, location);
    const gmstHours = getGmstHours(date);
    const sun = bodies.find((b) => b.id === 'Sun');
    const sunAlt = sun ? sun.altitude : -30;

    if (cameraMode === 'orbit') {
      this.earthGroup.visible = true;
      this.surfaceGroup.visible = false;
      this.updateAsteroids3D(state, true);

      // Rotate celestial sky around Earth (+Y) by -GMST
      this.celestialGroup.quaternion.setFromAxisAngle(
        Y_AXIS,
        -gmstHours * 15 * DEG2RAD,
      );

      // Update Sun direction for day/night terminator shader
      if (sun) {
        const sunEcef = altAzToEcefVec3(
          sun.altitude,
          sun.azimuth,
          location.lat,
          location.lon,
          1,
        );
        this.earthMaterial.uniforms.uSunDir.value
          .set(sunEcef.x, sunEcef.y, sunEcef.z)
          .normalize();
        this.sunLight.position.set(sunEcef.x * 350, sunEcef.y * 350, sunEcef.z * 350);
      }
      this.sunLight.intensity = 1.85;
      this.hemiLight.intensity = 0.58;
      this.cockpit.setVisible(state.showCockpit && state.flightCamera.freeFlight);
      this.cockpit.setAccentIntensity(0.85);

      // Position observer city marker
      this.positionMarkerOnGlobe(
        this.observerMarker,
        location.lat,
        location.lon,
        EARTH_RADIUS + 0.05,
      );

      // Position live ISS orbit marker if available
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

        const nadirAttr = this.issNadirLine.geometry.getAttribute(
          'position',
        ) as Float32BufferAttribute;
        nadirAttr.setXYZ(0, surfPos.x, surfPos.y, surfPos.z);
        nadirAttr.setXYZ(1, pos.x, pos.y, pos.z);
        nadirAttr.needsUpdate = true;
        this.issNadirLine.visible = true;

        this.issFootprintRing.position.set(surfPos.x, surfPos.y, surfPos.z);
        this.issFootprintRing.quaternion.setFromUnitVectors(Z_AXIS, this.tmpNormal);
        this.issFootprintRing.visible = true;

        issOrbitPos = new Vector3(pos.x, pos.y, pos.z);
      } else {
        this.issOrbitGroup.visible = false;
        this.issNadirLine.visible = false;
        this.issFootprintRing.visible = false;
      }
      this.issSkyMarker.visible = false;

      // Solar system bodies in Earth-fixed space at navigable scenic distances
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

      // Orbit camera: Earth-centered or free-flight 3D spacecraft mode
      if (state.flightCamera.freeFlight) {
        const { pos, yawRad, pitchRad } = state.flightCamera;
        const { forward, up } = getFlightBasis(yawRad, pitchRad);
        this.camera.fov = 52;
        this.camera.position.set(pos.x, pos.y, pos.z);
        this.camera.up.set(up.x, up.y, up.z);
        this.camera.lookAt(
          pos.x + forward.x,
          pos.y + forward.y,
          pos.z + forward.z,
        );
      } else {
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
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.78;
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = 0.24;
      }

      this.glRenderer.render(this.scene, this.camera);
      this.renderOverlayOrbit(state, bodies, bodyPositions, issOrbitPos, skyCtx, sunAlt);
    } else {
      // Surface mode: observer at (0, 0, 0) looking out into open sky
      this.earthGroup.visible = false;
      this.surfaceGroup.visible = true;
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

      this.updateSkyDomeColors(sunAlt);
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
      for (const ds of this.deepSkyEntries) {
        (ds.sprite.material as SpriteMaterial).opacity = 0.78 * starAlphaScale;
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = sunAlt > 5 ? 0.14 : 0.24;
      }

      // Solar bodies in local horizontal frame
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

      // Surface ISS marker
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

      // Surface camera at origin looking at (alt, az)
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
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const camPos = {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    };

    const tryPlaceLabel = (
      text: string,
      x: number,
      y: number,
      align: 'left' | 'center',
      font: string,
      fillStyle: string,
      alpha: number,
    ): void => {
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

    // 2.5 Real-time Near-Earth Asteroids in orbit
    if (state.showAsteroids) {
      for (const ast of state.asteroidPositions) {
        if (
          isRayBlockedBySphere(
            camPos,
            ast.orbitPos,
            EARTH_RADIUS * 0.995,
          )
        ) {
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

    // 2.8 Deep-sky Supernova Remnants, Nebulae & Galaxies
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

    // 3. City markers on visible hemisphere (observer city + Brasília capital)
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
          p.x + 9,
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
            p.x + 9,
            p.y + 6,
            'left',
            '600 10px "JetBrains Mono", ui-monospace, monospace',
            '#e8b024',
            0.92,
          );
        }
      }
    }

    // 4. Bright named stars (unblocked)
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

      const hor = fastRaDecToAltAz(
        skyCtxOrbit,
        star.ra,
        star.dec,
      );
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
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

    const tryPlaceLabel = (
      text: string,
      x: number,
      y: number,
      align: 'left' | 'center',
      font: string,
      fillStyle: string,
      alpha: number,
    ): void => {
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

    // 3. Horizon cardinals & Brasília bearing cue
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

    // 4.5 Deep-sky Supernova Remnants, Nebulae & Galaxies above horizon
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
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    if (this.starPoints) {
      this.starPoints.geometry.dispose();
    }
    if (this.constellationLines) {
      this.constellationLines.geometry.dispose();
    }
    if (this.coastlineLines) {
      this.coastlineLines.geometry.dispose();
    }
    if (this.asteroidTrailsLine) {
      this.asteroidTrailsLine.geometry.dispose();
    }
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.cockpit?.dispose();
    this.asteroidBank?.dispose();
    this.celestialMeshes?.dispose();
    this.texturePack?.dispose();
    this.glowTexture?.dispose();
    if (this.textures) {
      disposeTextureBank(this.textures);
    }
    this.glRenderer?.dispose();
    this.fallbackEl?.remove();
    this.fallbackEl = null;
  }
}
