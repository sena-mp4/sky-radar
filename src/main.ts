import './style.css';
import {
  findClosestTarget,
  getHorizonScale,
  HitTarget,
  Viewport,
} from './astronomy/projection';
import {
  computeSatelliteLookAngles,
  SatelliteLookAngles,
} from './astronomy/satelliteMath';
import {
  Constellation,
  ObserverLocation,
  StarRecord,
} from './astronomy/skyMath';
import {
  DEFAULT_LOCATION,
  MAX_ZOOM,
  MIN_ZOOM,
  REALTIME_REFRESH_MS,
} from './config/constants';
import {
  isGeolocationSupported,
  registerAppServiceWorker,
  requestDevicePosition,
} from './platform/device';
import { IssRenderSample, SkyCanvasRenderer } from './renderer/canvasRenderer';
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
const hudRoot = document.getElementById('hud-root') as HTMLElement;

interface AppState {
  stars: StarRecord[];
  constellations: Constellation[];
  asteroids: AsteroidsFeed;
  issFeed: IssFeedState;
  location: ObserverLocation;
  geoStatus: string | null;
  isLive: boolean;
  baseDateMs: number;
  sliderHours: number;
  showConstellations: boolean;
  showLabels: boolean;
  selectedId: string | null;
  activeDrawer: ActiveDrawer;
  targets: HitTarget[];
  viewport: Viewport;
}

const DEFAULT_PAN_Y = -0.04;

const state: AppState = {
  stars: [],
  constellations: [],
  asteroids: { updatedAt: null, source: 'fallback', count: 0, items: [] },
  issFeed: { status: 'idle', data: null, lastUpdatedMs: null, errorMessage: null },
  location: { ...DEFAULT_LOCATION },
  geoStatus: null,
  isLive: true,
  baseDateMs: Date.now(),
  sliderHours: 0,
  showConstellations: true,
  showLabels: true,
  selectedId: null,
  activeDrawer: 'none',
  targets: [],
  viewport: {
    width: window.innerWidth,
    height: window.innerHeight,
    zoom: 1,
    panX: 0,
    panY: DEFAULT_PAN_Y,
    rotationDeg: 0,
  },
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

const renderer = new SkyCanvasRenderer(
  canvas,
  () => ({
    date: getEffectiveDate(),
    location: state.location,
    stars: state.stars,
    constellations: state.constellations,
    showConstellations: state.showConstellations,
    showLabels: state.showLabels,
    selectedId: state.selectedId,
    viewport: state.viewport,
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
    state.viewport.zoom = 1;
    state.viewport.panX = 0;
    state.viewport.panY = DEFAULT_PAN_Y;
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
  renderer.requestRender();
  syncHud();
}

// Multi-touch pan & pinch-zoom + mouse click hit-testing
const activePointers = new Map<number, { x: number; y: number }>();
let dragMoved = false;
let lastCenter: { x: number; y: number } | null = null;
let lastPinchDist: number | null = null;

function getPointersSummary(): { center: { x: number; y: number }; dist: number | null } {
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
    const scale = getHorizonScale(state.viewport);
    if (scale > 0) {
      state.viewport.panX = Math.max(-1.2, Math.min(1.2, state.viewport.panX + dx / scale));
      state.viewport.panY = Math.max(-1.2, Math.min(1.2, state.viewport.panY + dy / scale));
    }
  }

  if (summary.dist !== null && lastPinchDist !== null && lastPinchDist > 10) {
    dragMoved = true;
    const zoomFactor = summary.dist / lastPinchDist;
    state.viewport.zoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, state.viewport.zoom * zoomFactor),
    );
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
    const hit = findClosestTarget(e.clientX, e.clientY, state.targets, 24);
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
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    state.viewport.zoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, state.viewport.zoom * factor),
    );
    renderer.requestRender();
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === 'Escape') {
    if (state.activeDrawer !== 'none' || state.selectedId !== null) {
      state.activeDrawer = 'none';
      state.selectedId = null;
      renderer.requestRender();
      syncHud();
    }
  } else if (e.key.toLowerCase() === 'r') {
    state.viewport.zoom = 1;
    state.viewport.panX = 0;
    state.viewport.panY = DEFAULT_PAN_Y;
    renderer.requestRender();
  } else if (e.key.toLowerCase() === 'c') {
    state.showConstellations = !state.showConstellations;
    renderer.requestRender();
    syncHud();
  } else if (e.key.toLowerCase() === 'l') {
    state.showLabels = !state.showLabels;
    renderer.requestRender();
    syncHud();
  }
});

window.addEventListener('resize', () => {
  const { width, height } = renderer.resize();
  state.viewport.width = width;
  state.viewport.height = height;
});

// Block accidental or malicious file drop onto the window
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

const MAX_STAR_RECORDS = 15_000;
const MAX_CONSTELLATIONS = 200;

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

async function loadStaticData(): Promise<void> {
  try {
    const [starsRes, constRes, asteroidsFeed] = await Promise.all([
      fetch('./data/stars.json'),
      fetch('./data/constellations.json'),
      fetchAsteroidsFeed('./data/asteroids.json'),
    ]);

    if (starsRes.ok) {
      state.stars = sanitizeStars(await starsRes.json());
    }
    if (constRes.ok) {
      state.constellations = sanitizeConstellations(await constRes.json());
    }
    state.asteroids = asteroidsFeed;
  } catch (err) {
    console.warn('Falha ao carregar dados estáticos:', err);
  }
  renderer.requestRender();
  syncHud();
}

function init(): void {
  const { width, height } = renderer.resize();
  state.viewport.width = width;
  state.viewport.height = height;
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
