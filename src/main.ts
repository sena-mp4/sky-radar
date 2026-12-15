import './style.css';
import {
  CameraMode,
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
  surfaceCamera: SurfaceCameraState;
  showConstellations: boolean;
  showLabels: boolean;
  selectedId: string | null;
  activeDrawer: ActiveDrawer;
  targets: HitTarget[];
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
  surfaceCamera: {
    azimuthDeg: 0,
    altitudeDeg: DEFAULT_SURFACE_ALT,
    fovDeg: DEFAULT_SURFACE_FOV,
  },
  showConstellations: true,
  showLabels: true,
  selectedId: null,
  activeDrawer: 'none',
  targets: [],
};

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
  if (state.cameraMode === 'orbit') {
    state.orbitCamera.latDeg = clamp(state.location.lat, -82, 82);
    state.orbitCamera.lonDeg = normalizeLongitudeDeg(state.location.lon);
    state.orbitCamera.distance = DEFAULT_ORBIT_DISTANCE;
  } else {
    state.surfaceCamera.azimuthDeg = 0;
    state.surfaceCamera.altitudeDeg = DEFAULT_SURFACE_ALT;
    state.surfaceCamera.fovDeg = DEFAULT_SURFACE_FOV;
  }
}

function setCameraMode(mode: CameraMode): void {
  if (state.cameraMode === mode) return;
  state.cameraMode = mode;
  state.selectedId = null;
  renderer.requestRender();
  syncHud();
}

const renderer = new SkyGlobeRenderer(
  canvas,
  overlayCanvas,
  () => ({
    date: getEffectiveDate(),
    location: state.location,
    stars: state.stars,
    constellations: state.constellations,
    coastlines: state.coastlines,
    showConstellations: state.showConstellations,
    showLabels: state.showLabels,
    selectedId: state.selectedId,
    cameraMode: state.cameraMode,
    orbitCamera: state.orbitCamera,
    surfaceCamera: state.surfaceCamera,
    iss: getIssRenderSample(),
  }),
  (targets) => {
    state.targets = targets;
    syncHud();
  },
);

const issPoller = new IssPoller((nextFeed) => {
  state.issFeed = nextFeed;
  renderer.requestRender();
  syncHud();
}, ISS_POLL_INTERVAL_MS);

const hud = new SkyHud(hudRoot, {
  onSetCameraMode: (mode) => {
    setCameraMode(mode);
  },
  onToggleConstellations: () => {
    state.showConstellations = !state.showConstellations;
    renderer.requestRender();
    syncHud();
  },
  onToggleLabels: () => {
    state.showLabels = !state.showLabels;
    renderer.requestRender();
    syncHud();
  },
  onResetView: () => {
    resetActiveCamera();
    renderer.requestRender();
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
    syncHud();
  },
  onCloseDrawer: () => {
    state.activeDrawer = 'none';
    syncHud();
  },
});

function syncHud(): void {
  const selectedTarget =
    state.targets.find((t) => t.id === state.selectedId) ?? null;
  hud.update({
    date: getEffectiveDate(),
    isLive: state.isLive,
    sliderHours: state.sliderHours,
    location: state.location,
    geoStatus: state.geoStatus,
    cameraMode: state.cameraMode,
    showConstellations: state.showConstellations,
    showLabels: state.showLabels,
    selectedTarget,
    activeDrawer: state.activeDrawer,
    issFeed: state.issFeed,
    issLook: getCurrentIssLook(),
    asteroids: state.asteroids,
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
  renderer.requestRender();
  syncHud();
}

// Multi-touch drag & pinch-zoom + click hit-testing (dirty-flag rendered)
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

canvas.addEventListener('pointerdown', (e) => {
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
      const sens = 0.22 * (state.orbitCamera.distance / DEFAULT_ORBIT_DISTANCE);
      state.orbitCamera.lonDeg = normalizeLongitudeDeg(
        state.orbitCamera.lonDeg - dx * sens,
      );
      state.orbitCamera.latDeg = clamp(
        state.orbitCamera.latDeg + dy * sens,
        -82,
        82,
      );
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
    if (state.cameraMode === 'orbit') {
      state.orbitCamera.distance = clamp(
        state.orbitCamera.distance / zoomFactor,
        MIN_ORBIT_DISTANCE,
        MAX_ORBIT_DISTANCE,
      );
    } else {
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
      const factor = e.deltaY < 0 ? 0.9 : 1.11;
      state.orbitCamera.distance = clamp(
        state.orbitCamera.distance * factor,
        MIN_ORBIT_DISTANCE,
        MAX_ORBIT_DISTANCE,
      );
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

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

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
  } else if (key === 'c') {
    state.showConstellations = !state.showConstellations;
    renderer.requestRender();
    syncHud();
  } else if (key === 'l') {
    state.showLabels = !state.showLabels;
    renderer.requestRender();
    syncHud();
  }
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
  renderer.resize();
  syncHud();

  void loadStaticData();
  issPoller.start();
  registerAppServiceWorker();

  window.setInterval(() => {
    if (state.isLive) {
      renderer.requestRender();
    }
  }, REALTIME_REFRESH_MS);
}

init();
