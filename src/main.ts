/**
 * Sky Radar — Universal 100% ASCII Engine entry point.
 * Wires pure-core universe kinematics with elastic galactic rim boundary, Floating-Origin
 * WebGL engine with selective HDR Bloom, unified ASCII solar/dwarf/moon/exoplanet/star/Sculta GLB
 * layer, EOxCloudless + Terrarium 3D-relief Earth atmospheric dive, live satellite.js traffic,
 * 4-arm Milky Way + volumetric ASCII nebulae, and zero-overlap HUD + Atlas drawer.
 */

import './style.css';
import { CameraRig, type FlightInput } from './core/cameraRig';
import {
  CelestialRegistry,
  CosmicClock,
  GALACTIC_CENTER_WORLD_POS,
} from './core/celestialRegistry';
import { loadPreferences, savePreferences, type VisualPreset } from './core/preferences';
import { OBSERVABLE_UNIVERSE_RADIUS_KM, computeScaleWeights } from './core/universeScale';
import {
  EarthDetailLayer,
  GalaxyLayer,
  OrbitalTrafficLayer,
  SolarLayer,
} from './renderer/layers';
import { UniverseEngine } from './renderer/universeEngine';
import { fetchSatelliteCatalog } from './services/satelliteFeed';
import { fetchAsteroidsFeed, IssPoller, type IssFeedState } from './services/spaceFeeds';
import { MinimalHud, type AtlasEntry } from './ui/minimalHud';

const PRESET_ORDER: readonly VisualPreset[] = ['dark-ascii-rpg', 'tactical-radar', 'subtle-glyphs'];

const canvas = document.getElementById('sky-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');

if (!canvas || !hudRoot) {
  throw new Error('Missing #sky-canvas or #hud-root mount elements.');
}

const prefs = loadPreferences();
const clock = new CosmicClock();
const registry = new CelestialRegistry();
const initialEarth = registry.getBody('earth')!;
const cameraRig = new CameraRig({
  focusId: 'earth',
  focusRadiusKm: initialEarth.def.radiusKm,
  initialDistanceKm: initialEarth.def.radiusKm * 3.8,
  sensitivity: prefs.camera.sensitivity,
  invertY: prefs.camera.invertY,
  autoTilt: prefs.camera.autoTilt,
  boundaryCenter: GALACTIC_CENTER_WORLD_POS,
  boundaryRadiusKm: OBSERVABLE_UNIVERSE_RADIUS_KM,
});
cameraRig.snapToFocus(
  'earth',
  initialEarth.worldPos,
  initialEarth.def.radiusKm * initialEarth.def.defaultAltitudeFactor,
  initialEarth.def.radiusKm,
);

let issState: IssFeedState = {
  status: 'idle',
  data: null,
  lastUpdatedMs: null,
  errorMessage: null,
};
let neoCount = 0;

let engineRef: UniverseEngine | null = null;
let galaxyLayerRef: GalaxyLayer | null = null;
let solarLayerRef: SolarLayer | null = null;
let earthDetailLayerRef: EarthDetailLayer | null = null;
let orbitalLayerRef: OrbitalTrafficLayer | null = null;

function buildAtlasEntries(): AtlasEntry[] {
  return registry.getAllBodies().map((st) => ({
    id: st.def.id,
    name: st.def.name,
    kind: st.def.kind,
    subtitle:
      st.def.hostDistanceLy !== undefined
        ? `${st.def.hostDistanceLy} ly · ${st.def.kind.toUpperCase()}`
        : st.def.kind === 'asteroid' && st.meta?.hazardous
          ? 'HAZARDOUS NEO'
          : st.def.parentId
            ? `${st.def.kind.toUpperCase()} · ${st.def.parentId.toUpperCase()}`
            : st.def.kind.toUpperCase(),
  }));
}

function resolveTarget(id: string): {
  worldPos: { x: number; y: number; z: number };
  radiusKm: number;
  name: string;
  defaultAltFactor: number;
  isSatellite: boolean;
} | null {
  const satPos = orbitalLayerRef?.getSatelliteWorldPos(id);
  const satState = orbitalLayerRef?.getSatelliteState(id);
  if (satPos && satState) {
    return {
      worldPos: satPos,
      radiusKm: 0.12,
      name: satState.name,
      defaultAltFactor: 1_800,
      isSatellite: true,
    };
  }
  const body = registry.getBody(id);
  if (!body) return null;
  return {
    worldPos: body.worldPos,
    radiusKm: body.def.radiusKm,
    name: body.def.name,
    defaultAltFactor: body.def.defaultAltitudeFactor,
    isSatellite: body.def.kind === 'spacecraft',
  };
}

function flyToBody(id: string): void {
  const target = resolveTarget(id);
  if (!target) return;
  if (target.isSatellite) {
    orbitalLayerRef?.setSelectedSatellite(id);
    cameraRig.flyTo(id, target.worldPos, 240, target.radiusKm, 1.4);
    return;
  }
  const altKm =
    id === 'sgr-a' || id === 'cygnus-x1'
      ? target.radiusKm * 20
      : id === 'andromeda-m31'
        ? target.radiusKm * 2.2
        : target.name.includes('Nebula')
          ? target.radiusKm * 0.65
          : Math.max(target.radiusKm * target.defaultAltFactor, 18);
  cameraRig.flyTo(id, target.worldPos, altKm, target.radiusKm, 1.5);
}

function applyVisualPreferences(): void {
  engineRef?.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  galaxyLayerRef?.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  solarLayerRef?.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  earthDetailLayerRef?.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  savePreferences(prefs);
}

function applyLayerPreferences(): void {
  galaxyLayerRef?.setLayers(prefs.layers);
  solarLayerRef?.setLayers(prefs.layers);
  orbitalLayerRef?.setLayers(prefs.layers);
  savePreferences(prefs);
}

const hud = new MinimalHud(hudRoot, {
  onSelectTarget: flyToBody,
  onTogglePause: () => clock.togglePause(),
  onStepSpeed: (dir) => clock.stepPreset(dir),
  onJumpLive: () => clock.jumpToNow(),
  onCycleViewMode: () => cameraRig.cycleViewMode(),
  onCycleFlightGear: () => cameraRig.cycleFlightGear(),
  onToggleSatellites: () => {
    prefs.layers.satellites = !prefs.layers.satellites;
    applyLayerPreferences();
  },
  onToggleOrbits: () => {
    prefs.layers.orbits = !prefs.layers.orbits;
    applyLayerPreferences();
  },
  onResetCamera: () => flyToBody('earth'),
  onToggleHud: () => hud.setHidden(!hud.isHidden()),
  onCyclePreset: () => {
    const idx = PRESET_ORDER.indexOf(prefs.visualPreset);
    prefs.visualPreset = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
    applyVisualPreferences();
  },
  onAsciiIntensityChange: (value) => {
    prefs.asciiIntensity = Math.max(0, Math.min(1, value));
    applyVisualPreferences();
  },
});

if (!UniverseEngine.isWebGLAvailable()) {
  hud.showWebGLFallback();
  throw new Error('WebGL unavailable.');
}

const maxDpr = prefs.quality === 'ultra' ? 2.0 : prefs.quality === 'high' ? 1.5 : 1.25;
const engine = new UniverseEngine(canvas, maxDpr, {
  quality: prefs.quality,
  bloomStrength: prefs.bloomStrength,
  visualPreset: prefs.visualPreset,
  asciiIntensity: prefs.asciiIntensity,
});
engineRef = engine;
const galaxyLayer = new GalaxyLayer(
  registry,
  prefs.quality,
  prefs.layers,
  prefs.asciiIntensity,
);
const solarLayer = new SolarLayer(
  registry,
  prefs.visualPreset,
  prefs.asciiIntensity,
  prefs.layers,
);
const earthDetailLayer = new EarthDetailLayer(
  registry,
  prefs.visualPreset,
  prefs.asciiIntensity,
  prefs.layers,
);
const orbitalLayer = new OrbitalTrafficLayer(registry, prefs.layers);

galaxyLayerRef = galaxyLayer;
solarLayerRef = solarLayer;
earthDetailLayerRef = earthDetailLayer;
orbitalLayerRef = orbitalLayer;

engine.addLayer(galaxyLayer);
engine.addLayer(solarLayer);
engine.addLayer(earthDetailLayer);
engine.addLayer(orbitalLayer);

hud.setAtlasEntries(buildAtlasEntries());

void fetchAsteroidsFeed().then((feed) => {
  neoCount = feed.count;
  registry.setAsteroids(feed.items);
  registry.update(clock.getDate(), issState.data);
  hud.setAtlasEntries(buildAtlasEntries());
});
void fetchSatelliteCatalog().then((feed) => {
  if (feed.count > 0) {
    solarLayer.setExternalSatellitesActive(true);
  }
  orbitalLayer.setCatalog(
    feed.records,
    feed.source === 'celestrak-live' ? 'live' : 'bundled',
  );
  if (orbitalLayer.hasSatellite('iss')) {
    orbitalLayer.setSelectedSatellite('iss');
  }
});
const issPoller = new IssPoller((next) => {
  issState = next;
});
issPoller.start();

// Input state (orbit drag, right/Shift tilt, wheel zoom, click sat select, dbl-click fly, WASD+QE)
const pressedKeys = new Set<string>();
let activePointerId: number | null = null;
let downX = 0;
let downY = 0;
let lastX = 0;
let lastY = 0;
let tiltMode = false;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  activePointerId = e.pointerId;
  downX = e.clientX;
  downY = e.clientY;
  lastX = e.clientX;
  lastY = e.clientY;
  tiltMode = e.button === 2 || e.shiftKey;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (activePointerId !== e.pointerId) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (tiltMode) {
    cameraRig.tiltDrag(dy);
  } else {
    cameraRig.orbitDrag(dx, dy);
  }
});

const endPointer = (e: PointerEvent): void => {
  if (activePointerId !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
  activePointerId = null;
  tiltMode = false;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
  if (moved < 5) {
    const hit = engine.pickAtClient(e.clientX, e.clientY, cameraRig.getPose().position);
    if (hit && orbitalLayer.hasSatellite(hit.id)) {
      orbitalLayer.setSelectedSatellite(hit.id);
    }
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cameraRig.zoomWheel(e.deltaY);
  },
  { passive: false },
);

canvas.addEventListener('dblclick', (e) => {
  const hit = engine.pickAtClient(e.clientX, e.clientY, cameraRig.getPose().position);
  if (hit) {
    flyToBody(hit.id);
  }
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  const key = e.key.toLowerCase();
  pressedKeys.add(key);

  if (key === ' ') {
    e.preventDefault();
    clock.togglePause();
  } else if (key === '[') {
    clock.stepPreset(-1);
  } else if (key === ']') {
    clock.stepPreset(1);
  } else if (key === 'l') {
    cameraRig.cycleViewMode();
  } else if (key === '1') {
    cameraRig.setFlightGear('precision');
  } else if (key === '2') {
    cameraRig.setFlightGear('cruise');
  } else if (key === '3') {
    cameraRig.setFlightGear('warp');
  } else if (key === 'h') {
    hud.setHidden(!hud.isHidden());
  } else if (key === 'r') {
    flyToBody('earth');
  }
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.key.toLowerCase());
});

window.addEventListener('blur', () => pressedKeys.clear());

function readFlightInput(): FlightInput {
  return {
    forward: (pressedKeys.has('w') ? 1 : 0) - (pressedKeys.has('s') ? 1 : 0),
    right: (pressedKeys.has('d') ? 1 : 0) - (pressedKeys.has('a') ? 1 : 0),
    up: (pressedKeys.has('e') ? 1 : 0) - (pressedKeys.has('q') ? 1 : 0),
    boost: pressedKeys.has('shift'),
  };
}

let rafId = 0;
let lastFrameMs = performance.now();
const startMs = lastFrameMs;
let lastHudUpdateMs = 0;

function tick(nowMs: number): void {
  const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  clock.advance(dtSec);
  const simDate = clock.getDate();
  registry.update(simDate, issState.data);

  const focusId = cameraRig.getFocusId();
  const resolvedFocus = resolveTarget(focusId) ?? resolveTarget('earth')!;
  const pose = cameraRig.step(dtSec, resolvedFocus.worldPos, resolvedFocus.radiusKm, readFlightInput());
  const helioDist = Math.hypot(pose.position.x, pose.position.y, pose.position.z);
  const scaleWeights = computeScaleWeights(pose.altitudeKm, helioDist);

  engine.renderFrame({
    cameraPose: pose,
    scaleWeights,
    simDate,
    dtSec,
    elapsedSec: (nowMs - startMs) / 1000,
  });

  if (nowMs - lastHudUpdateMs >= 80) {
    lastHudUpdateMs = nowMs;
    const selectedSatId = orbitalLayer.getSelectedSatelliteId();
    const focusedSat = orbitalLayer.getSatelliteState(focusId);
    const activeSat =
      focusedSat ??
      (selectedSatId && focusId === 'earth' ? orbitalLayer.getSatelliteState(selectedSatId) : undefined);

    hud.update({
      scalePlane: scaleWeights.dominant,
      focusId,
      focusName: focusedSat ? focusedSat.name : resolvedFocus.name,
      altitudeKm: focusedSat ? focusedSat.altitudeKm : pose.altitudeKm,
      velocityKms: activeSat && focusedSat ? activeSat.velocityKms : null,
      cameraMode: pose.mode,
      viewMode: pose.viewMode,
      flightGear: pose.flightGear,
      nearBoundary: pose.nearBoundary,
      simDate,
      timeScaleLabel: clock.getPreset().label,
      paused: clock.isPaused(),
      issStatus: issState.status,
      satCount: orbitalLayer.getSatelliteCount(),
      satSource: orbitalLayer.getSourceLabel(),
      showSatellites: prefs.layers.satellites,
      showOrbits: prefs.layers.orbits,
      neoCount,
      visualPreset: prefs.visualPreset,
      asciiIntensity: prefs.asciiIntensity,
    });
  }

  rafId = requestAnimationFrame(tick);
}

rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  issPoller.stop();
  engine.dispose();
});
