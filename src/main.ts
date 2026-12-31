/**
 * Sky Radar — Slice 2 entry point.
 * Wires pure-core universe kinematics, Floating-Origin WebGL engine with selective
 * HDR Bloom, 3-track ASCII solar layer, differentially rotating galaxy + volumetric
 * nebulae layer, NASA asteroids + live ISS feeds, and minimal dark HUD.
 */

import './style.css';
import { CameraRig, type FlightInput } from './core/cameraRig';
import { CelestialRegistry, CosmicClock } from './core/celestialRegistry';
import { loadPreferences, savePreferences, type VisualPreset } from './core/preferences';
import { computeScaleWeights } from './core/universeScale';
import { GalaxyLayer, SolarLayer } from './renderer/layers';
import { UniverseEngine } from './renderer/universeEngine';
import { fetchAsteroidsFeed, IssPoller, type IssFeedState } from './services/spaceFeeds';
import { MinimalHud } from './ui/minimalHud';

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

function flyToBody(id: string): void {
  const target = registry.getBody(id);
  if (!target) return;
  const altKm =
    id === 'sgr-a'
      ? 6.5e9
      : id === 'orion-nebula' || target.def.kind === 'nebula'
        ? target.def.radiusKm * 0.52
        : Math.max(target.def.radiusKm * target.def.defaultAltitudeFactor, 12);
  cameraRig.flyTo(id, target.worldPos, altKm, target.def.radiusKm, 1.5);
}

let solarLayerRef: SolarLayer | null = null;

function applyVisualPreferences(): void {
  solarLayerRef?.setVisualPreferences(prefs.visualPreset, prefs.asciiIntensity);
  savePreferences(prefs);
}

const hud = new MinimalHud(hudRoot, {
  onSelectTarget: flyToBody,
  onTogglePause: () => clock.togglePause(),
  onStepSpeed: (dir) => clock.stepPreset(dir),
  onJumpLive: () => clock.jumpToNow(),
  onToggleCameraMode: () => cameraRig.toggleMode(),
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
});
const galaxyLayer = new GalaxyLayer(registry, prefs.quality, prefs.layers);
const solarLayer = new SolarLayer(registry, prefs.visualPreset, prefs.asciiIntensity, prefs.layers);
solarLayerRef = solarLayer;
engine.addLayer(galaxyLayer);
engine.addLayer(solarLayer);

// Load NASA NEOs catalog & start polite ISS polling
void fetchAsteroidsFeed().then((feed) => {
  neoCount = feed.count;
  registry.setAsteroids(feed.items);
});
const issPoller = new IssPoller((next) => {
  issState = next;
});
issPoller.start();

// Input state (orbit drag, right/Shift tilt, wheel zoom, dbl-click pick, WASD free flight)
const pressedKeys = new Set<string>();
let activePointerId: number | null = null;
let lastX = 0;
let lastY = 0;
let tiltMode = false;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  activePointerId = e.pointerId;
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
  activePointerId = null;
  tiltMode = false;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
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
    cameraRig.toggleMode();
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

  const focus = registry.getBody(cameraRig.getFocusId()) ?? registry.getBody('earth')!;
  const pose = cameraRig.step(dtSec, focus.worldPos, focus.def.radiusKm, readFlightInput());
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
    hud.update({
      scalePlane: scaleWeights.dominant,
      focusId: focus.def.id,
      focusName: focus.def.name,
      altitudeKm: pose.altitudeKm,
      cameraMode: pose.mode,
      simDate,
      timeScaleLabel: clock.getPreset().label,
      paused: clock.isPaused(),
      issStatus: issState.status,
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
