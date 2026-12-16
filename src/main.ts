import './style.css';
import {
  AsteroidRealtimePosition,
  computeAsteroidRealtimePositions,
} from './astronomy/asteroidMath';
import {
  clampFlightPitch,
  computeApproachCameraState,
  createFlightStateFromOrbit,
  FlightCameraState,
  FlightInputState,
  getFlightBasis,
  stepFlightCamera,
} from './astronomy/flightMath';
import {
  CameraMode,
  latLonToGlobeVec3,
  normalizeAzimuthDeg,
  normalizeLongitudeDeg,
} from './astronomy/globeMath';
import { findClosestTarget, HitTarget } from './astronomy/projection';
import {
  computeSatelliteLookAngles,
  SatelliteLookAngles,
} from './astronomy/satelliteMath';
import {
  Constellation,
  ObserverLocation,
  StarRecord,
} from './astronomy/skyMath';
import { DEFAULT_LOCATION, REALTIME_REFRESH_MS } from './config/constants';
import {
  isGeolocationSupported,
  registerAppServiceWorker,
  requestDevicePosition,
} from './platform/device';
import {
  IssRenderSample,
  OrbitCameraState,
  SkyGlobeRenderer,
  SurfaceCameraState,
} from './renderer/globeRenderer';
import {
  AsteroidsFeed,
  fetchAsteroidsFeed,
  ISS_POLL_INTERVAL_MS,
  IssFeedState,
  IssPoller,
  sanitizeLabel,
} from './services/spaceFeeds';
import { ActiveDrawer, SkyHud } from './ui/hud';

const canvas = document.getElementById('sky-canvas') as HTMLCanvasElement;
const overlayCanvas = document.getElementById('sky-overlay') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

interface AppState {
  stars: StarRecord[];
  constellations: Constellation[];
  coastlines: number[][];
  asteroids: AsteroidsFeed;
  issFeed: IssFeedState;
  location: ObserverLocation;
  geoStatus: string | null;
  isLive: boolean;
  baseDateMs: number;
  sliderHours: number;
  cameraMode: CameraMode;
  orbitCamera: OrbitCameraState;
  flightCamera: FlightCameraState;
  surfaceCamera: SurfaceCameraState;
  sunAltitudeDeg: number;
  showConstellations: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showAsteroids: boolean;
  showSpaceFx: boolean;
  showCockpit: boolean;
  selectedId: string | null;
  activeDrawer: ActiveDrawer;
  theme: 'dark' | 'light';
  targets: HitTarget[];
  asteroidPositions: AsteroidRealtimePosition[];
}

const DEFAULT_ORBIT_DISTANCE = 29;
const MIN_ORBIT_DISTANCE = 13.5;
const MAX_ORBIT_DISTANCE = 68;
const DEFAULT_SURFACE_ALT = 26;
const DEFAULT_SURFACE_FOV = 65;
const MIN_SURFACE_FOV = 22;
const MAX_SURFACE_FOV = 95;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const initialFlight = createFlightStateFromOrbit(
  clamp(DEFAULT_LOCATION.lat, -82, 82),
  normalizeLongitudeDeg(DEFAULT_LOCATION.lon),
  DEFAULT_ORBIT_DISTANCE,
);
initialFlight.freeFlight = false;

const state: AppState = {
  stars: [],
  constellations: [],
  coastlines: [],
  asteroids: { updatedAt: null, source: 'fallback', count: 0, items: [] },
  issFeed: { status: 'idle', data: null, lastUpdatedMs: null, errorMessage: null },
  location: { ...DEFAULT_LOCATION },
  geoStatus: null,
  isLive: true,
  baseDateMs: Date.now(),
  sliderHours: 0,
  cameraMode: 'orbit',
  orbitCamera: {
    latDeg: clamp(DEFAULT_LOCATION.lat, -82, 82),
    lonDeg: normalizeLongitudeDeg(DEFAULT_LOCATION.lon),
    distance: DEFAULT_ORBIT_DISTANCE,
  },
  flightCamera: initialFlight,
  surfaceCamera: {
    azimuthDeg: 0,
    altitudeDeg: DEFAULT_SURFACE_ALT,
    fovDeg: DEFAULT_SURFACE_FOV,
  },
  sunAltitudeDeg: -30,
  showConstellations: true,
  showGrid: true,
  showLabels: true,
  showAsteroids: true,
  showSpaceFx: true,
  showCockpit: true,
  selectedId: null,
  activeDrawer: 'none',
  theme: 'dark',
  targets: [],
  asteroidPositions: [],
};

function applyTheme(theme: 'dark' | 'light'): void {
  document.documentElement.dataset.theme = theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#0E1115' : '#EEF1F5');
  }
}

function getEffectiveDate(): Date {
  const base = state.isLive ? Date.now() : state.baseDateMs;
  return new Date(base + state.sliderHours * 3600_000);
}

function getCurrentIssLook(): SatelliteLookAngles | null {
  const tel = state.issFeed.data;
  if (!tel) return null;
  return computeSatelliteLookAngles(
    state.location,
    tel.latitude,
    tel.longitude,
    tel.altitudeKm,
  );
}

function getIssRenderSample(): IssRenderSample | null {
  const tel = state.issFeed.data;
  const look = getCurrentIssLook();
  if (!tel || !look) return null;
  return { telemetry: tel, look };
}

function resetActiveCamera(): void {
  stopFlightLoop();
  exitFlightPointerLock();
  if (state.cameraMode === 'orbit') {
    state.orbitCamera.latDeg = clamp(state.location.lat, -82, 82);
    state.orbitCamera.lonDeg = normalizeLongitudeDeg(state.location.lon);
    state.orbitCamera.distance = DEFAULT_ORBIT_DISTANCE;
    state.flightCamera = createFlightStateFromOrbit(
      state.orbitCamera.latDeg,
      state.orbitCamera.lonDeg,
      state.orbitCamera.distance,
    );
    state.flightCamera.freeFlight = false;
  } else {
    state.surfaceCamera.azimuthDeg = 0;
    state.surfaceCamera.altitudeDeg = DEFAULT_SURFACE_ALT;
    state.surfaceCamera.fovDeg = DEFAULT_SURFACE_FOV;
  }
}

function setCameraMode(mode: CameraMode): void {
  if (state.cameraMode === mode) return;
  stopFlightLoop();
  state.cameraMode = mode;
  state.selectedId = null;
  if (mode === 'surface') {
    state.flightCamera.freeFlight = false;
    exitFlightPointerLock();
  }
  renderer.requestRender();
  syncHud();
}

function approachTarget(target: HitTarget): void {
  if (!target.worldPos || state.cameraMode !== 'orbit') return;
  const currentPos = state.flightCamera.freeFlight
    ? state.flightCamera.pos
    : latLonToGlobeVec3(
        state.orbitCamera.latDeg,
        state.orbitCamera.lonDeg,
        state.orbitCamera.distance,
      );

  const standoff =
    target.kind === 'asteroid'
      ? 2.2
      : target.kind === 'iss'
        ? 2.0
        : target.kind === 'moon'
          ? 8.5
          : target.kind === 'planet'
            ? target.id === 'body:Jupiter' || target.id === 'body:Saturn'
              ? 18
              : 11
            : target.id === 'body:Sun'
              ? 32
              : target.kind === 'deepsky'
                ? 42
                : 28;

  state.flightCamera = computeApproachCameraState(
    target.worldPos,
    currentPos,
    standoff,
  );
  renderer.requestRender();
  syncHud();
}

const renderer = new SkyGlobeRenderer(
  canvas,
  overlayCanvas,
  () => {
    const effectiveDate = getEffectiveDate();
    state.asteroidPositions = computeAsteroidRealtimePositions(
      state.asteroids.items,
      effectiveDate,
      state.location,
    );
    return {
      date: effectiveDate,
      location: state.location,
      stars: state.stars,
      constellations: state.constellations,
      coastlines: state.coastlines,
      showConstellations: state.showConstellations,
      showGrid: state.showGrid,
      showLabels: state.showLabels,
      showAsteroids: state.showAsteroids,
      showCockpit: state.showCockpit,
      selectedId: state.selectedId,
      cameraMode: state.cameraMode,
      orbitCamera: state.orbitCamera,
      flightCamera: state.flightCamera,
      surfaceCamera: state.surfaceCamera,
      iss: getIssRenderSample(),
      asteroidPositions: state.asteroidPositions,
    };
  },
  (targets, sunAltitudeDeg) => {
    state.targets = targets;
    state.sunAltitudeDeg = sunAltitudeDeg;
    syncHud();
  },
);

const issPoller = new IssPoller((nextFeed) => {
  state.issFeed = nextFeed;
  renderer.requestRender();
  syncHud();
}, ISS_POLL_INTERVAL_MS);

// Dirty-flag driven WASD & mouse free-flight loop (0 FPS when idle)
const heldFlightKeys = new Set<string>();
let holdThrustDir = 0;
let flightRafId: number | null = null;
let lastFlightTickMs = 0;

function stopFlightLoop(): void {
  if (flightRafId !== null) {
    cancelAnimationFrame(flightRafId);
    flightRafId = null;
  }
  heldFlightKeys.clear();
  holdThrustDir = 0;
  state.flightCamera.vel = { x: 0, y: 0, z: 0 };
}

const FLIGHT_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'ControlLeft',
]);

function readFlightInput(): FlightInputState {
  const fwdKey =
    (heldFlightKeys.has('KeyW') || heldFlightKeys.has('ArrowUp') ? 1 : 0) -
    (heldFlightKeys.has('KeyS') || heldFlightKeys.has('ArrowDown') ? 1 : 0);
  const right =
    (heldFlightKeys.has('KeyD') || heldFlightKeys.has('ArrowRight') ? 1 : 0) -
    (heldFlightKeys.has('KeyA') || heldFlightKeys.has('ArrowLeft') ? 1 : 0);
  const up =
    (heldFlightKeys.has('KeyE') || heldFlightKeys.has('Space') ? 1 : 0) -
    (heldFlightKeys.has('KeyQ') || heldFlightKeys.has('ControlLeft') ? 1 : 0);
  const boost =
    heldFlightKeys.has('ShiftLeft') || heldFlightKeys.has('ShiftRight');

  return {
    forward: clamp(fwdKey + holdThrustDir, -1, 1),
    right,
    up,
    boost,
  };
}

function scheduleFlightTick(): void {
  if (flightRafId !== null) return;
  lastFlightTickMs = performance.now();
  flightRafId = requestAnimationFrame(() => {
    flightRafId = null;
    if (state.cameraMode !== 'orbit' || !state.flightCamera.freeFlight) {
      heldFlightKeys.clear();
      holdThrustDir = 0;
      return;
    }

    const now = performance.now();
    const dtSec = clamp((now - lastFlightTickMs) / 1000, 0.001, 0.05);
    lastFlightTickMs = now;

    const input = readFlightInput();
    const res = stepFlightCamera(state.flightCamera, input, dtSec);
    state.flightCamera = res.state;
    renderer.requestRender();

    if (res.isMoving) {
      scheduleFlightTick();
    } else {
      syncHud();
    }
  });
}

let pointerLockCooldownUntil = 0;

function isFlightPointerLocked(): boolean {
  return document.pointerLockElement === canvas;
}

function requestFlightPointerLock(): void {
  if (performance.now() < pointerLockCooldownUntil) return;
  if (state.cameraMode !== 'orbit' || !state.flightCamera.freeFlight) return;
  if (document.pointerLockElement === canvas) return;
  if (typeof canvas.requestPointerLock !== 'function') return;
  try {
    const res = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
  } catch {
    // Ignore browser pointer lock cooldown or user gesture restrictions
  }
}

function exitFlightPointerLock(): void {
  canvas.classList.remove('pointer-locked');
  pointerLockCooldownUntil = performance.now() + 1000;
  if (!document.pointerLockElement) return;
  if (typeof document.exitPointerLock !== 'function') return;
  try {
    document.exitPointerLock();
  } catch {
    // Ignore
  }
}

function ensureFreeFlightEnabled(): void {
  if (!state.flightCamera.freeFlight) {
    state.flightCamera = createFlightStateFromOrbit(
      state.orbitCamera.latDeg,
      state.orbitCamera.lonDeg,
      state.orbitCamera.distance,
    );
  }
}

const hud = new SkyHud(hudRoot, {
  onSetCameraMode: (mode) => {
    setCameraMode(mode);
  },
  onToggleConstellations: () => {
    state.showConstellations = !state.showConstellations;
    renderer.requestRender();
    syncHud();
  },
  onToggleGrid: () => {
    state.showGrid = !state.showGrid;
    renderer.requestRender();
    syncHud();
  },
  onToggleLabels: () => {
    state.showLabels = !state.showLabels;
    renderer.requestRender();
    syncHud();
  },
  onToggleAsteroidsLayer: () => {
    state.showAsteroids = !state.showAsteroids;
    if (!state.showAsteroids && state.selectedId?.startsWith('asteroid:')) {
      state.selectedId = null;
    }
    renderer.requestRender();
    syncHud();
  },
  onToggleSpaceFx: () => {
    state.showSpaceFx = !state.showSpaceFx;
    syncHud();
  },
  onToggleCockpit: () => {
    state.showCockpit = !state.showCockpit;
    renderer.requestRender();
    syncHud();
  },
  onToggleTheme: () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    syncHud();
  },
  onToggleFreeFlight: () => {
    if (state.cameraMode !== 'orbit') return;
    if (state.flightCamera.freeFlight) {
      stopFlightLoop();
      state.flightCamera.freeFlight = false;
      exitFlightPointerLock();
    } else {
      ensureFreeFlightEnabled();
      requestFlightPointerLock();
    }
    renderer.requestRender();
    syncHud();
  },
  onThrustHold: (forwardDir) => {
    holdThrustDir = forwardDir;
    if (forwardDir !== 0 && state.cameraMode === 'orbit') {
      ensureFreeFlightEnabled();
      scheduleFlightTick();
    }
  },
  onApproachTarget: (target) => {
    approachTarget(target);
  },
  onFocusAsteroid: (asteroidId) => {
    state.showAsteroids = true;
    state.selectedId = `asteroid:${asteroidId}`;
    const positions = computeAsteroidRealtimePositions(
      state.asteroids.items,
      getEffectiveDate(),
      state.location,
    );
    state.asteroidPositions = positions;
    const ast = positions.find((p) => p.item.id === asteroidId);
    if (ast) {
      if (state.cameraMode === 'orbit') {
        if (state.flightCamera.freeFlight) {
          state.flightCamera = computeApproachCameraState(
            ast.orbitPos,
            state.flightCamera.pos,
            2.4,
          );
        } else {
          state.orbitCamera.latDeg = clamp(ast.subLatDeg, -82, 82);
          state.orbitCamera.lonDeg = normalizeLongitudeDeg(ast.subLonDeg);
          state.orbitCamera.distance = clamp(
            Math.max(state.orbitCamera.distance, ast.visualOrbitRadius + 15),
            MIN_ORBIT_DISTANCE,
            MAX_ORBIT_DISTANCE,
          );
        }
      } else if (ast.altitude >= 0) {
        state.surfaceCamera.altitudeDeg = clamp(ast.altitude, -4, 89);
        state.surfaceCamera.azimuthDeg = normalizeAzimuthDeg(ast.azimuth);
      } else {
        state.cameraMode = 'orbit';
        state.flightCamera.freeFlight = false;
        exitFlightPointerLock();
        state.orbitCamera.latDeg = clamp(ast.subLatDeg, -82, 82);
        state.orbitCamera.lonDeg = normalizeLongitudeDeg(ast.subLonDeg);
        state.orbitCamera.distance = clamp(
          Math.max(DEFAULT_ORBIT_DISTANCE, ast.visualOrbitRadius + 15),
          MIN_ORBIT_DISTANCE,
          MAX_ORBIT_DISTANCE,
        );
      }
    }
    state.activeDrawer = 'none';
    renderer.requestRender();
    syncHud();
  },
  onInspectFromSurface: (target) => {
    if (target.altitude < 0) return;
    stopFlightLoop();
    state.flightCamera.freeFlight = false;
    exitFlightPointerLock();
    state.cameraMode = 'surface';
    state.selectedId = target.id;
    state.surfaceCamera.azimuthDeg = normalizeAzimuthDeg(target.azimuth);
    state.surfaceCamera.altitudeDeg = clamp(target.altitude, -4, 89);
    state.activeDrawer = 'none';
    renderer.requestRender();
    syncHud();
  },
  onSlewOrbitToTarget: (target) => {
    stopFlightLoop();
    state.flightCamera.freeFlight = false;
    exitFlightPointerLock();
    if (target.subLatDeg !== undefined && target.subLonDeg !== undefined) {
      state.orbitCamera.latDeg = clamp(target.subLatDeg, -82, 82);
      state.orbitCamera.lonDeg = normalizeLongitudeDeg(target.subLonDeg);
    } else if (target.kind === 'iss' && state.issFeed.data) {
      state.orbitCamera.latDeg = clamp(state.issFeed.data.latitude, -82, 82);
      state.orbitCamera.lonDeg = normalizeLongitudeDeg(state.issFeed.data.longitude);
    }
    renderer.requestRender();
    syncHud();
  },
  onResetView: () => {
    resetActiveCamera();
    renderer.requestRender();
    syncHud();
  },
  onTimeOffsetHours: (hoursDelta) => {
    if (state.isLive) {
      state.isLive = false;
      state.baseDateMs = Date.now();
    }
    state.baseDateMs += hoursDelta * 3600_000;
    renderer.requestRender();
    syncHud();
  },
  onSetSliderHours: (hoursFromBase) => {
    if (state.isLive) {
      state.isLive = false;
      state.baseDateMs = Date.now();
    }
    state.sliderHours = hoursFromBase;
    renderer.requestRender();
    syncHud();
  },
  onResetNow: () => {
    state.isLive = true;
    state.baseDateMs = Date.now();
    state.sliderHours = 0;
    renderer.requestRender();
    syncHud();
  },
  onSelectLocation: (loc) => {
    state.location = loc;
    state.geoStatus = null;
    state.orbitCamera.latDeg = clamp(loc.lat, -82, 82);
    state.orbitCamera.lonDeg = normalizeLongitudeDeg(loc.lon);
    if (state.cameraMode === 'orbit' && state.flightCamera.freeFlight) {
      stopFlightLoop();
      exitFlightPointerLock();
      state.flightCamera = createFlightStateFromOrbit(
        state.orbitCamera.latDeg,
        state.orbitCamera.lonDeg,
        state.orbitCamera.distance,
      );
      state.flightCamera.freeFlight = false;
    }
    renderer.requestRender();
    syncHud();
  },
  onRequestGeolocation: () => {
    void handleLocalGeolocation();
  },
  onRefreshIss: () => {
    issPoller.refreshNow();
  },
  onCloseInfo: () => {
    state.selectedId = null;
    renderer.requestRender();
    syncHud();
  },
  onToggleDrawer: (drawer) => {
    state.activeDrawer = state.activeDrawer === drawer ? 'none' : drawer;
    if (state.activeDrawer !== 'none') {
      exitFlightPointerLock();
    }
    syncHud();
  },
  onCloseDrawer: () => {
    state.activeDrawer = 'none';
    syncHud();
  },
});

function syncHud(): void {
  const effectiveDate = getEffectiveDate();
  if (state.asteroidPositions.length !== state.asteroids.items.length) {
    state.asteroidPositions = computeAsteroidRealtimePositions(
      state.asteroids.items,
      effectiveDate,
      state.location,
    );
  }
  const selectedTarget =
    state.targets.find((t) => t.id === state.selectedId) ?? null;
  hud.update({
    date: effectiveDate,
    isLive: state.isLive,
    sliderHours: state.sliderHours,
    location: state.location,
    geoStatus: state.geoStatus,
    cameraMode: state.cameraMode,
    orbitCamera: state.orbitCamera,
    flightCamera: state.flightCamera,
    surfaceCamera: state.surfaceCamera,
    sunAltitudeDeg: state.sunAltitudeDeg,
    showConstellations: state.showConstellations,
    showGrid: state.showGrid,
    showLabels: state.showLabels,
    showAsteroids: state.showAsteroids,
    showSpaceFx: state.showSpaceFx,
    showCockpit: state.showCockpit,
    theme: state.theme,
    selectedTarget,
    activeDrawer: state.activeDrawer,
    issFeed: state.issFeed,
    issLook: getCurrentIssLook(),
    asteroids: state.asteroids,
    asteroidPositions: state.asteroidPositions,
  });
}

async function handleLocalGeolocation(): Promise<void> {
  if (!isGeolocationSupported()) {
    state.geoStatus = 'Geolocalização indisponível; usando Teresina, PI.';
    syncHud();
    return;
  }

  state.geoStatus = 'Obtendo localização local...';
  syncHud();

  try {
    state.location = await requestDevicePosition();
    state.geoStatus = 'Localização ativa apenas em memória local.';
  } catch {
    state.location = { ...DEFAULT_LOCATION };
    state.geoStatus = 'Permissão negada ou indisponível. Usando Teresina, PI.';
  }
  state.orbitCamera.latDeg = clamp(state.location.lat, -82, 82);
  state.orbitCamera.lonDeg = normalizeLongitudeDeg(state.location.lon);
  if (state.cameraMode === 'orbit' && state.flightCamera.freeFlight) {
    stopFlightLoop();
    exitFlightPointerLock();
    state.flightCamera = createFlightStateFromOrbit(
      state.orbitCamera.latDeg,
      state.orbitCamera.lonDeg,
      state.orbitCamera.distance,
    );
    state.flightCamera.freeFlight = false;
  }
  renderer.requestRender();
  syncHud();
}

// Multi-touch drag & pinch-zoom + free-flight steering + click hit-testing (dirty-flag rendered)
const activePointers = new Map<number, { x: number; y: number }>();
let dragMoved = false;
let lastCenter: { x: number; y: number } | null = null;
let lastPinchDist: number | null = null;

function getPointersSummary(): {
  center: { x: number; y: number };
  dist: number | null;
} {
  const pts = Array.from(activePointers.values());
  if (pts.length === 1) {
    return { center: pts[0], dist: null };
  }
  const x = (pts[0].x + pts[1].x) / 2;
  const y = (pts[0].y + pts[1].y) / 2;
  const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  return { center: { x, y }, dist };
}

document.addEventListener('pointerlockchange', () => {
  const locked = isFlightPointerLocked();
  canvas.classList.toggle('pointer-locked', locked);
  activePointers.clear();
  lastCenter = null;
  lastPinchDist = null;
  dragMoved = false;
  if (!locked) {
    pointerLockCooldownUntil = performance.now() + 800;
    stopFlightLoop();
  }
  syncHud();
});

document.addEventListener('pointerlockerror', () => {
  canvas.classList.remove('pointer-locked');
});

document.addEventListener('mousemove', (e) => {
  if (!isFlightPointerLocked() || state.cameraMode !== 'orbit' || !state.flightCamera.freeFlight) {
    return;
  }
  const dx = clamp(e.movementX, -220, 220);
  const dy = clamp(e.movementY, -220, 220);
  if (dx === 0 && dy === 0) return;
  state.flightCamera.yawRad += dx * 0.0024;
  state.flightCamera.pitchRad = clampFlightPitch(
    state.flightCamera.pitchRad - dy * 0.0024,
  );
  renderer.requestRender();
});

canvas.addEventListener('pointerdown', (e) => {
  if (isFlightPointerLocked()) {
    const hit = findClosestTarget(
      window.innerWidth / 2,
      window.innerHeight / 2,
      state.targets,
      36,
    );
    state.selectedId = hit ? hit.id : null;
    renderer.requestRender();
    syncHud();
    return;
  }
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    dragMoved = false;
  }
  const summary = getPointersSummary();
  lastCenter = summary.center;
  lastPinchDist = summary.dist;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (isFlightPointerLocked()) return;
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  const summary = getPointersSummary();
  if (lastCenter) {
    const dx = summary.center.x - lastCenter.x;
    const dy = summary.center.y - lastCenter.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragMoved = true;
    }

    if (state.cameraMode === 'orbit') {
      if (state.flightCamera.freeFlight) {
        state.flightCamera.yawRad -= dx * 0.0032;
        state.flightCamera.pitchRad = clampFlightPitch(
          state.flightCamera.pitchRad + dy * 0.0032,
        );
      } else {
        const sens = 0.22 * (state.orbitCamera.distance / DEFAULT_ORBIT_DISTANCE);
        state.orbitCamera.lonDeg = normalizeLongitudeDeg(
          state.orbitCamera.lonDeg - dx * sens,
        );
        state.orbitCamera.latDeg = clamp(
          state.orbitCamera.latDeg + dy * sens,
          -82,
          82,
        );
      }
    } else {
      const sens = 0.14 * (state.surfaceCamera.fovDeg / DEFAULT_SURFACE_FOV);
      state.surfaceCamera.azimuthDeg = normalizeAzimuthDeg(
        state.surfaceCamera.azimuthDeg - dx * sens,
      );
      state.surfaceCamera.altitudeDeg = clamp(
        state.surfaceCamera.altitudeDeg + dy * sens,
        -8,
        89,
      );
    }
  }

  if (summary.dist !== null && lastPinchDist !== null && lastPinchDist > 10) {
    dragMoved = true;
    const zoomFactor = summary.dist / lastPinchDist;
    if (state.cameraMode === 'orbit' && !state.flightCamera.freeFlight) {
      state.orbitCamera.distance = clamp(
        state.orbitCamera.distance / zoomFactor,
        MIN_ORBIT_DISTANCE,
        MAX_ORBIT_DISTANCE,
      );
    } else if (state.cameraMode === 'surface') {
      state.surfaceCamera.fovDeg = clamp(
        state.surfaceCamera.fovDeg / zoomFactor,
        MIN_SURFACE_FOV,
        MAX_SURFACE_FOV,
      );
    }
  }

  lastCenter = summary.center;
  lastPinchDist = summary.dist;
  renderer.requestRender();
});

function handlePointerEnd(e: PointerEvent): void {
  if (isFlightPointerLocked()) return;
  const wasSingleTap = activePointers.size === 1 && !dragMoved;
  activePointers.delete(e.pointerId);

  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }

  if (activePointers.size > 0) {
    const summary = getPointersSummary();
    lastCenter = summary.center;
    lastPinchDist = summary.dist;
    return;
  }

  lastCenter = null;
  lastPinchDist = null;

  if (wasSingleTap) {
    if (state.activeDrawer !== 'none') {
      state.activeDrawer = 'none';
    }
    const hit = findClosestTarget(e.clientX, e.clientY, state.targets, 26);
    state.selectedId = hit ? hit.id : null;
    renderer.requestRender();
    syncHud();
  }
}

canvas.addEventListener('pointerup', handlePointerEnd);
canvas.addEventListener('pointercancel', handlePointerEnd);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (state.cameraMode === 'orbit') {
      if (state.flightCamera.freeFlight) {
        const { forward } = getFlightBasis(
          state.flightCamera.yawRad,
          state.flightCamera.pitchRad,
        );
        const pos = state.flightCamera.pos;
        const r = Math.hypot(pos.x, pos.y, pos.z);
        const step = (e.deltaY < 0 ? 1 : -1) * clamp(r * 0.08, 1.0, 14);
        let nx = pos.x + forward.x * step;
        let ny = pos.y + forward.y * step;
        let nz = pos.z + forward.z * step;
        const nr = Math.hypot(nx, ny, nz);
        if (nr < 11.4) {
          const s = 11.4 / Math.max(1e-4, nr);
          nx *= s;
          ny *= s;
          nz *= s;
        } else if (nr > 355) {
          const s = 355 / nr;
          nx *= s;
          ny *= s;
          nz *= s;
        }
        state.flightCamera.pos = { x: nx, y: ny, z: nz };
      } else {
        const factor = e.deltaY < 0 ? 0.9 : 1.11;
        state.orbitCamera.distance = clamp(
          state.orbitCamera.distance * factor,
          MIN_ORBIT_DISTANCE,
          MAX_ORBIT_DISTANCE,
        );
      }
    } else {
      const factor = e.deltaY < 0 ? 0.92 : 1.09;
      state.surfaceCamera.fovDeg = clamp(
        state.surfaceCamera.fovDeg * factor,
        MIN_SURFACE_FOV,
        MAX_SURFACE_FOV,
      );
    }
    renderer.requestRender();
  },
  { passive: false },
);

window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' || e.code === 'Escape') {
      if (
        isFlightPointerLocked() ||
        document.pointerLockElement !== null ||
        canvas.classList.contains('pointer-locked')
      ) {
        exitFlightPointerLock();
        stopFlightLoop();
        syncHud();
      }
    }
  },
  { capture: true },
);

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  const isButtonSpace = tag === 'BUTTON' && e.code === 'Space';
  if (state.cameraMode === 'orbit' && state.activeDrawer === 'none' && !isButtonSpace) {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      heldFlightKeys.add(e.code);
      return;
    }
    if (FLIGHT_KEY_CODES.has(e.code)) {
      e.preventDefault();
      const wasFreeFlight = state.flightCamera.freeFlight;
      ensureFreeFlightEnabled();
      if (!e.repeat) {
        requestFlightPointerLock();
      }
      heldFlightKeys.add(e.code);
      scheduleFlightTick();
      if (!wasFreeFlight) {
        syncHud();
      }
      return;
    }
  }

  const key = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (state.activeDrawer !== 'none' || state.selectedId !== null) {
      state.activeDrawer = 'none';
      state.selectedId = null;
      renderer.requestRender();
      syncHud();
    }
  } else if (key === 'v') {
    setCameraMode(state.cameraMode === 'orbit' ? 'surface' : 'orbit');
  } else if (key === 'r') {
    resetActiveCamera();
    renderer.requestRender();
    syncHud();
  } else if (key === 'c') {
    state.showConstellations = !state.showConstellations;
    renderer.requestRender();
    syncHud();
  } else if (key === 'g') {
    state.showGrid = !state.showGrid;
    renderer.requestRender();
    syncHud();
  } else if (key === 'n') {
    state.showAsteroids = !state.showAsteroids;
    if (!state.showAsteroids && state.selectedId?.startsWith('asteroid:')) {
      state.selectedId = null;
    }
    renderer.requestRender();
    syncHud();
  } else if (key === 'x') {
    state.showSpaceFx = !state.showSpaceFx;
    syncHud();
  } else if (key === 'h' && (state.cameraMode === 'surface' || state.flightCamera.freeFlight)) {
    state.showCockpit = !state.showCockpit;
    renderer.requestRender();
    syncHud();
  } else if (key === 'l') {
    state.showLabels = !state.showLabels;
    renderer.requestRender();
    syncHud();
  } else if (key === 't') {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    syncHud();
  } else if (key === 'f' && state.cameraMode === 'orbit' && state.selectedId) {
    const selectedTarget = state.targets.find((t) => t.id === state.selectedId);
    if (selectedTarget) {
      approachTarget(selectedTarget);
    }
  }
});

window.addEventListener('keyup', (e) => {
  heldFlightKeys.delete(e.code);
});

window.addEventListener('blur', () => {
  stopFlightLoop();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopFlightLoop();
    exitFlightPointerLock();
  }
});

window.addEventListener('pagehide', () => {
  issPoller.stop();
  stopFlightLoop();
});

window.addEventListener('resize', () => {
  renderer.resize();
});

// Block accidental or malicious file drop onto the window
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

const MAX_STAR_RECORDS = 15_000;
const MAX_CONSTELLATIONS = 200;
const MAX_COASTLINE_POLYLINES = 1000;
const MAX_COASTLINE_COORDS = 10_000;

function sanitizeStars(raw: unknown): StarRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: StarRecord[] = [];
  for (const item of raw) {
    if (valid.length >= MAX_STAR_RECORDS) break;
    if (!Array.isArray(item) || item.length < 4) continue;
    const ra = Number(item[0]);
    const dec = Number(item[1]);
    const mag = Number(item[2]);
    const bv = Number(item[3]);
    if (
      !Number.isFinite(ra) ||
      ra < 0 ||
      ra >= 24 ||
      !Number.isFinite(dec) ||
      dec < -90 ||
      dec > 90 ||
      !Number.isFinite(mag) ||
      !Number.isFinite(bv)
    ) {
      continue;
    }
    const name = sanitizeLabel(item[4], 64);
    valid.push(name ? [ra, dec, mag, bv, name] : [ra, dec, mag, bv]);
  }
  return valid;
}

function sanitizeConstellations(raw: unknown): Constellation[] {
  if (!Array.isArray(raw)) return [];
  const valid: Constellation[] = [];
  for (const entry of raw) {
    if (valid.length >= MAX_CONSTELLATIONS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const id = sanitizeLabel(rec.id, 16);
    const name = sanitizeLabel(rec.name, 64);
    const rawLines = Array.isArray(rec.lines) ? rec.lines : [];
    const lines: [number, number, number, number][] = [];
    for (const seg of rawLines) {
      if (!Array.isArray(seg) || seg.length < 4) continue;
      const ra1 = Number(seg[0]);
      const dec1 = Number(seg[1]);
      const ra2 = Number(seg[2]);
      const dec2 = Number(seg[3]);
      if (
        Number.isFinite(ra1) &&
        Number.isFinite(dec1) &&
        Number.isFinite(ra2) &&
        Number.isFinite(dec2)
      ) {
        lines.push([ra1, dec1, ra2, dec2]);
      }
    }
    if (id && name && lines.length > 0) {
      valid.push({ id, name, lines });
    }
  }
  return valid;
}

function sanitizeCoastlines(raw: unknown): number[][] {
  if (!Array.isArray(raw)) return [];
  const valid: number[][] = [];
  for (const poly of raw) {
    if (valid.length >= MAX_COASTLINE_POLYLINES) break;
    if (!Array.isArray(poly) || poly.length < 4) continue;
    const flat: number[] = [];
    const limit = Math.min(poly.length - (poly.length % 2), MAX_COASTLINE_COORDS);
    for (let i = 0; i < limit; i += 2) {
      const lon = Number(poly[i]);
      const lat = Number(poly[i + 1]);
      if (
        !Number.isFinite(lon) ||
        lon < -180 ||
        lon > 180 ||
        !Number.isFinite(lat) ||
        lat < -90 ||
        lat > 90
      ) {
        continue;
      }
      flat.push(lon, lat);
    }
    if (flat.length >= 4) {
      valid.push(flat);
    }
  }
  return valid;
}

async function loadStaticData(): Promise<void> {
  try {
    const [starsRes, constRes, coastRes, asteroidsFeed] = await Promise.all([
      fetch('./data/stars.json'),
      fetch('./data/constellations.json'),
      fetch('./data/coastlines.json'),
      fetchAsteroidsFeed('./data/asteroids.json'),
    ]);

    if (starsRes.ok) {
      state.stars = sanitizeStars(await starsRes.json());
    }
    if (constRes.ok) {
      state.constellations = sanitizeConstellations(await constRes.json());
    }
    if (coastRes.ok) {
      state.coastlines = sanitizeCoastlines(await coastRes.json());
    }
    state.asteroids = asteroidsFeed;
  } catch (err) {
    console.warn('Falha ao carregar dados estáticos:', err);
  }
  renderer.requestRender();
  syncHud();
}

function init(): void {
  applyTheme(state.theme);
  renderer.resize();
  syncHud();

  void loadStaticData();
  issPoller.start();
  registerAppServiceWorker();

  window.setInterval(() => {
    if (state.isLive && !document.hidden) {
      hud.updateClockOnly(getEffectiveDate(), state.isLive);
    }
  }, 1000);

  window.setInterval(() => {
    if (state.isLive && !document.hidden) {
      renderer.requestRender();
    }
  }, REALTIME_REFRESH_MS);
}

init();
