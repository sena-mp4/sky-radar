import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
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
  selectedId: string | null;
  cameraMode: CameraMode;
  orbitCamera: OrbitCameraState;
  surfaceCamera: SurfaceCameraState;
  iss: IssRenderSample | null;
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

const EARTH_RADIUS = 10;
const SKY_RADIUS = 450;
const CONSTELLATION_RADIUS = 446;
const BODY_RADIUS = 380;
const HORIZON_RADIUS = 100;
const DEG2RAD = Math.PI / 180;
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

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
  private onTargetsUpdated: (targets: HitTarget[]) => void;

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

  private celestialGroup!: Group;
  private earthGroup!: Group;
  private surfaceGroup!: Group;
  private bodiesGroup!: Group;

  private starPoints: Points | null = null;
  private starMaterial: ShaderMaterial | null = null;
  private constellationLines: LineSegments | null = null;
  private constellationMaterial: LineBasicMaterial | null = null;
  private coastlineLines: LineSegments | null = null;
  private coastlineMaterial: LineBasicMaterial | null = null;

  private earthMaterial!: ShaderMaterial;
  private observerMarker!: Group;
  private brasiliaMarker!: Group;
  private issOrbitGroup!: Group;
  private issNadirLine!: Line;
  private issFootprintRing!: Mesh;
  private issSkyMarker!: Group;

  private skyDomeMaterial!: ShaderMaterial;
  private bodyVisuals = new Map<string, BodyVisual>();
  private disposableGeometries: BufferGeometry[] = [];
  private disposableMaterials: (
    | ShaderMaterial
    | MeshBasicMaterial
    | LineBasicMaterial
    | SpriteMaterial
  )[] = [];

  private loadedStarsRef: StarRecord[] | null = null;
  private loadedConstellationsRef: Constellation[] | null = null;
  private loadedCoastlinesRef: number[][] | null = null;
  private namedStars: NamedStarEntry[] = [];
  private constellationLabels: ConstellationLabelEntry[] = [];

  private readonly tmpVec = new Vector3();
  private readonly tmpMat4 = new Matrix4();
  private readonly tmpZenithColor = new Color();
  private readonly tmpHorizonColor = new Color();
  private readonly tmpBelowColor = new Color('#03060f');

  private onContextLostBound = (e: Event): void => {
    e.preventDefault();
    this.webglLost = true;
    this.showWebglFallback(
      'O contexto WebGL foi interrompido pelo sistema. Recarregue a página para reativar o globo 3D.',
    );
  };

  constructor(
    canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    getState: () => GlobeRenderState,
    onTargetsUpdated: (targets: HitTarget[]) => void,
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
      this.glRenderer.setClearColor(0x03060f, 1);
      this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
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

    this.buildEarthGroup();
    this.buildSurfaceGroup();
    this.buildSolarBodies();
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
    const earthGeo = this.trackGeometry(new SphereGeometry(EARTH_RADIUS, 48, 32));
    this.earthMaterial = this.trackMaterial(
      new ShaderMaterial({
        uniforms: {
          uSunDir: { value: new Vector3(1, 0, 0) },
          uNightColor: { value: new Color('#060d1d') },
          uDayColor: { value: new Color('#0f2342') },
          uRimColor: { value: new Color('#38bdf8') },
        },
        vertexShader: `
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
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
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vec3 n = normalize(vWorldNormal);
            vec3 v = normalize(cameraPosition - vWorldPos);
            float sunDot = dot(n, normalize(uSunDir));
            float dayMix = smoothstep(-0.14, 0.22, sunDot);
            vec3 base = mix(uNightColor, uDayColor, dayMix);
            float twilight = exp(-pow(sunDot * 7.5, 2.0)) * 0.14;
            float fresnel = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
            vec3 col = base + vec3(0.22, 0.45, 0.78) * twilight + uRimColor * fresnel * 0.45;
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    );
    this.earthGroup.add(new Mesh(earthGeo, this.earthMaterial));

    const minorGridGeo = this.trackGeometry(
      buildGraticuleGeometry(EARTH_RADIUS + 0.025, 15, false),
    );
    const minorGridMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.15,
      }),
    );
    this.earthGroup.add(new LineSegments(minorGridGeo, minorGridMat));

    const majorGridGeo = this.trackGeometry(
      buildGraticuleGeometry(EARTH_RADIUS + 0.03, 15, true),
    );
    const majorGridMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
      }),
    );
    this.earthGroup.add(new LineSegments(majorGridGeo, majorGridMat));

    this.observerMarker = this.buildCityMarker(0x38bdf8, 0.18, 0.26);
    this.brasiliaMarker = this.buildCityMarker(0xfbbf24, 0.2, 0.28);
    this.positionMarkerOnGlobe(
      this.brasiliaMarker,
      BRAZIL_CAPITAL.lat,
      BRAZIL_CAPITAL.lon,
      EARTH_RADIUS + 0.05,
    );
    this.earthGroup.add(this.observerMarker, this.brasiliaMarker);

    // Live ISS orbit marker + nadir beam + ground ring
    this.issOrbitGroup = new Group();
    const issMat = this.trackMaterial(new MeshBasicMaterial({ color: 0x34d399 }));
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
        color: 0x34d399,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.issNadirLine = new Line(nadirGeo, nadirMat);
    this.issNadirLine.visible = false;

    const footGeo = this.trackGeometry(new RingGeometry(0.12, 0.18, 20));
    const footMat = this.trackMaterial(
      new MeshBasicMaterial({
        color: 0x34d399,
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
    const domeGeo = this.trackGeometry(new SphereGeometry(480, 24, 16));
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
    dome.renderOrder = -10;
    this.surfaceGroup.add(dome);

    const groundGeo = this.trackGeometry(new CircleGeometry(240, 48));
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = this.trackMaterial(
      new MeshBasicMaterial({ color: 0x050a14 }),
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
        color: 0x3b6ea5,
        transparent: true,
        opacity: 0.22,
      }),
    );
    const horizonMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.45,
      }),
    );
    const altMat = this.trackMaterial(
      new LineBasicMaterial({
        color: 0x94b3e0,
        transparent: true,
        opacity: 0.08,
      }),
    );

    this.surfaceGroup.add(
      new LineSegments(grid, gridMat),
      new LineSegments(horizon, horizonMat),
      new LineSegments(altGuides, altMat),
    );
  }

  private buildSolarBodies(): void {
    const sharedSphere = this.trackGeometry(new SphereGeometry(1, 16, 12));
    const saturnRingGeo = this.trackGeometry(new RingGeometry(1.45, 2.35, 32));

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

      const sphereMat = this.trackMaterial(
        new MeshBasicMaterial({ color }),
      );
      const sphere = new Mesh(sharedSphere, sphereMat);
      sphere.scale.setScalar(radius);
      group.add(sphere);

      const glowMat = this.trackMaterial(
        new SpriteMaterial({
          map: this.glowTexture,
          color,
          transparent: true,
          opacity: id === 'Sun' ? 0.42 : 0.26,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      const glow = new Sprite(glowMat);
      glow.scale.setScalar(radius * (id === 'Sun' ? 3.8 : 3.0));
      group.add(glow);

      if (id === 'Saturn') {
        const ringMat = this.trackMaterial(
          new MeshBasicMaterial({
            color: '#e7d29b',
            side: DoubleSide,
            transparent: true,
            opacity: 0.85,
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
    const issMat = this.trackMaterial(new MeshBasicMaterial({ color: 0x34d399 }));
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
          color: 0x34d399,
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

  private positionMarkerOnGlobe(
    group: Group,
    latDeg: number,
    lonDeg: number,
    radius: number,
  ): void {
    const pos = latLonToGlobeVec3(latDeg, lonDeg, radius);
    group.position.set(pos.x, pos.y, pos.z);
    const normal = new Vector3(pos.x, pos.y, pos.z).normalize();
    const ring = group.getObjectByName('surface-ring');
    if (ring) {
      ring.quaternion.setFromUnitVectors(Z_AXIS, normal);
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
          color: 0x6ba7ff,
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
          color: 0x5eead4,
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
    }

    this.requestRender();
    return { width, height };
  }

  private updateSkyDomeColors(sunAlt: number): void {
    if (sunAlt > 5) {
      this.tmpZenithColor.set('#103563');
      this.tmpHorizonColor.set('#396ca8');
    } else if (sunAlt > -6) {
      this.tmpZenithColor.set('#0a1632');
      this.tmpHorizonColor.set('#3a2d4c');
    } else if (sunAlt > -18) {
      this.tmpZenithColor.set('#050b1a');
      this.tmpHorizonColor.set('#122244');
    } else {
      this.tmpZenithColor.set('#030712');
      this.tmpHorizonColor.set('#0b1733');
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
      this.onTargetsUpdated([]);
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

    const bodies = getSolarSystemBodies(date, location);
    const skyCtx = computeSkyContext(date, location);
    const gmstHours = getGmstHours(date);
    const sun = bodies.find((b) => b.id === 'Sun');
    const sunAlt = sun ? sun.altitude : -30;

    if (cameraMode === 'orbit') {
      this.earthGroup.visible = true;
      this.surfaceGroup.visible = false;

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
      }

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
        const normal = new Vector3(pos.x, pos.y, pos.z).normalize();

        this.issOrbitGroup.position.set(pos.x, pos.y, pos.z);
        this.issOrbitGroup.quaternion.setFromUnitVectors(Y_AXIS, normal);
        this.issOrbitGroup.visible = true;

        const nadirAttr = this.issNadirLine.geometry.getAttribute(
          'position',
        ) as Float32BufferAttribute;
        nadirAttr.setXYZ(0, surfPos.x, surfPos.y, surfPos.z);
        nadirAttr.setXYZ(1, pos.x, pos.y, pos.z);
        nadirAttr.needsUpdate = true;
        this.issNadirLine.visible = true;

        this.issFootprintRing.position.set(surfPos.x, surfPos.y, surfPos.z);
        this.issFootprintRing.quaternion.setFromUnitVectors(Z_AXIS, normal);
        this.issFootprintRing.visible = true;

        issOrbitPos = new Vector3(pos.x, pos.y, pos.z);
      } else {
        this.issOrbitGroup.visible = false;
        this.issNadirLine.visible = false;
        this.issFootprintRing.visible = false;
      }
      this.issSkyMarker.visible = false;

      // Solar system bodies in Earth-fixed space
      const bodyPositions = new Map<string, Vector3>();
      for (const body of bodies) {
        const vis = this.bodyVisuals.get(body.id);
        if (!vis) continue;
        const p = altAzToEcefVec3(
          body.altitude,
          body.azimuth,
          location.lat,
          location.lon,
          BODY_RADIUS,
        );
        vis.group.visible = true;
        vis.group.position.set(p.x, p.y, p.z);
        bodyPositions.set(body.id, vis.group.position);
      }

      // Orbit camera looking at Earth center
      const camVec = latLonToGlobeVec3(
        state.orbitCamera.latDeg,
        state.orbitCamera.lonDeg,
        state.orbitCamera.distance,
      );
      this.camera.fov = 45;
      this.camera.position.set(camVec.x, camVec.y, camVec.z);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();

      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = 1.0;
        this.starMaterial.uniforms.uSizeScale.value = 1.0;
      }
      if (this.constellationMaterial) {
        this.constellationMaterial.opacity = 0.24;
      }

      this.glRenderer.render(this.scene, this.camera);
      this.renderOverlayOrbit(state, bodies, bodyPositions, issOrbitPos);
    } else {
      // Surface mode: observer at (0, 0, 0) looking out into open sky
      this.earthGroup.visible = false;
      this.surfaceGroup.visible = true;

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

      const starAlphaScale = sunAlt > 5 ? 0.16 : sunAlt > -6 ? 0.55 : 1.0;
      const starSizeScale = Math.max(
        0.85,
        Math.min(1.65, 65 / state.surfaceCamera.fovDeg),
      );
      if (this.starMaterial) {
        this.starMaterial.uniforms.uAlphaScale.value = starAlphaScale;
        this.starMaterial.uniforms.uSizeScale.value = starSizeScale;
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
      );
    }
  }

  private renderOverlayOrbit(
    state: GlobeRenderState,
    bodies: SolarSystemBodyInfo[],
    bodyPositions: Map<string, Vector3>,
    issOrbitPos: Vector3 | null,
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
          '600 11.5px system-ui, -apple-system, sans-serif',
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
              '600 11px system-ui, -apple-system, sans-serif',
              '#6ee7b7',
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
      }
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
          '600 11px system-ui, -apple-system, sans-serif',
          sameAsCapital ? '#fcd34d' : '#7dd3fc',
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
            '600 10.5px system-ui, -apple-system, sans-serif',
            '#fcd34d',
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
        computeSkyContext(state.date, state.location),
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
      });

      if (state.showLabels && star.mag <= 1.85) {
        tryPlaceLabel(
          star.name,
          p.x + 7,
          p.y,
          'left',
          '10.5px system-ui, -apple-system, sans-serif',
          '#dbe7ff',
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
            '500 10px system-ui, -apple-system, sans-serif',
            'rgba(148, 192, 248, 0.5)',
            1,
          );
        }
      }
    }

    this.drawSelectionReticleIfMatched(ctx, state.selectedId, targets);
    this.onTargetsUpdated(targets);
  }

  private renderOverlaySurface(
    state: GlobeRenderState,
    bodies: SolarSystemBodyInfo[],
    bodyPositions: Map<string, Vector3>,
    issSkyPos: Vector3 | null,
    skyCtx: ReturnType<typeof computeSkyContext>,
    starAlphaScale: number,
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
          '600 11.5px system-ui, -apple-system, sans-serif',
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
              '600 11px system-ui, -apple-system, sans-serif',
              '#6ee7b7',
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
          ctx.fillStyle = 'rgba(52, 211, 153, 0.8)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
          ctx.fill();
          if (state.showLabels) {
            tryPlaceLabel(
              'ISS (abaixo)',
              p.x,
              p.y + 13,
              'center',
              '600 9.5px system-ui, -apple-system, sans-serif',
              'rgba(52, 211, 153, 0.82)',
              1,
            );
          }
        }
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
        c.label === 'N' ? '#fb7185' : c.major ? '#cbd5e1' : '#64748b';
      const font = c.major
        ? '700 12.5px system-ui, -apple-system, sans-serif'
        : '500 10px system-ui, -apple-system, sans-serif';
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
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        if (state.showLabels) {
          tryPlaceLabel(
            'Brasília',
            p.x,
            p.y - 12,
            'center',
            '600 10px system-ui, -apple-system, sans-serif',
            '#fcd34d',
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
          '11px system-ui, -apple-system, sans-serif',
          '#dbe7ff',
          0.78 * starAlphaScale,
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
            '500 10.5px system-ui, -apple-system, sans-serif',
            'rgba(148, 192, 248, 0.52)',
            1,
          );
        }
      }
    }

    this.drawSelectionReticleIfMatched(ctx, state.selectedId, targets);
    this.onTargetsUpdated(targets);
  }

  private drawSelectionReticleIfMatched(
    ctx: CanvasRenderingContext2D,
    selectedId: string | null,
    targets: HitTarget[],
  ): void {
    if (!selectedId) return;
    const selected = targets.find((t) => t.id === selectedId);
    if (!selected) return;

    const r = 15;
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const start = i * (Math.PI / 2) + 0.25;
      const end = (i + 1) * (Math.PI / 2) - 0.25;
      ctx.beginPath();
      ctx.arc(selected.x, selected.y, r, start, end);
      ctx.stroke();
    }
    ctx.restore();
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    if (this.starPoints) {
      this.starPoints.geometry.dispose();
    }
    if (this.constellationLines) {
      this.constellationLines.geometry.dispose();
    }
    if (this.coastlineLines) {
      this.coastlineLines.geometry.dispose();
    }
    for (const geo of this.disposableGeometries) {
      geo.dispose();
    }
    for (const mat of this.disposableMaterials) {
      mat.dispose();
    }
    this.glowTexture?.dispose();
    this.glRenderer?.dispose();
    this.fallbackEl?.remove();
    this.fallbackEl = null;
  }
}
