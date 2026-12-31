/**
 * Sky Radar — Final Phase entry point.
 * Wires pure-core universe kinematics, 4-profile granular graphics/performance controls,
 * Floating-Origin WebGL engine with live pass kill-switches, `three.quarks` VFX layer,
 * live NOAA SWPC space weather (auroras + solar flare modulation), procedural spatial
 * Web Audio soundscape, 4-Tab Options drawer (`O`), `Ctrl+K` Spotlight Search (with 10
 * Earth landmarks), Cinema Mode (`H`), Postcard PNG capture, Cosmic Tours, and shareable
 * `#target=...` / `?lite=1` URL restore.
 */

import './style.css';
import { SpaceAudioEngine } from './audio/spaceAudio';
import { CameraRig, type FlightInput } from './core/cameraRig';
import {
  CelestialRegistry,
  CosmicClock,
  GALACTIC_CENTER_WORLD_POS,
} from './core/celestialRegistry';
import { COSMIC_TOURS, SURFACE_LANDMARKS, findSurfaceLandmark } from './core/cosmicTours';
import { latLonToSphereUnitVec } from './core/earthTiles';
import { EARTH_AXIAL_TILT_RAD, getEarthRotationYRad } from './core/orbitalPropagation';
import {
  VISUAL_PRESET_PATCHES,
  applyQualityPreset,
  loadPreferences,
  savePreferences,
  type AppPreferences,
  type QualityProfile,
  type VisualPreset,
} from './core/preferences';
import { FALLBACK_SPACE_WEATHER, type SpaceWeatherState } from './core/spaceWeather';
import { OBSERVABLE_UNIVERSE_RADIUS_KM, computeScaleWeights } from './core/universeScale';
import { decodeViewHash, encodeViewHash, hasLiteQueryParam } from './core/viewLink';
import {
  EarthDetailLayer,
  GalaxyLayer,
  OrbitalTrafficLayer,
  SolarLayer,
  VfxLayer,
} from './renderer/layers';
import { UniverseEngine } from './renderer/universeEngine';
import { fetchSatelliteCatalog } from './services/satelliteFeed';
import { fetchAsteroidsFeed, IssPoller, type IssFeedState } from './services/spaceFeeds';
import { SpaceWeatherPoller } from './services/spaceWeatherFeed';
import { MinimalHud, type AtlasEntry } from './ui/minimalHud';
import type { SpotlightItem } from './ui/spotlightSearch';

const PRESET_ORDER: readonly VisualPreset[] = ['dark-ascii-rpg', 'tactical-radar', 'subtle-glyphs'];

const canvas = document.getElementById('sky-canvas') as HTMLCanvasElement | null;
const hudRoot = document.getElementById('hud-root');

if (!canvas || !hudRoot) {
  throw new Error('Missing #sky-canvas or #hud-root mount elements.');
}

// Load persisted preferences and apply emergency `?lite=1` Safe Mode override if present
let prefs: AppPreferences = loadPreferences();
const liteBoot = hasLiteQueryParam(window.location.search);
if (liteBoot) {
  prefs = applyQualityPreset(prefs, 'lite');
}

// Check shareable `#target=...` view link override
const initialViewLink = decodeViewHash(window.location.hash);
if (initialViewLink?.visualPreset) {
  prefs.visualPreset = initialViewLink.visualPreset;
}
if (initialViewLink?.asciiIntensity !== undefined) {
  prefs.asciiIntensity = initialViewLink.asciiIntensity;
}

const clock = new CosmicClock();
if (initialViewLink?.timeScaleId) {
  clock.setPresetById(initialViewLink.timeScaleId);
}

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
cameraRig.setPreferences({
  sensitivity: prefs.camera.sensitivity,
  zoomSensitivity: prefs.camera.zoomSensitivity,
  damping: prefs.camera.damping,
  invertY: prefs.camera.invertY,
  autoTilt: prefs.camera.autoTilt,
});
cameraRig.snapToFocus(
  'earth',
  initialEarth.worldPos,
  initialEarth.def.radiusKm * initialEarth.def.defaultAltitudeFactor,
  initialEarth.def.radiusKm,
);

const spaceAudio = new SpaceAudioEngine();
spaceAudio.setPreferences(prefs.audio);

let issState: IssFeedState = {
  status: 'idle',
  data: null,
  lastUpdatedMs: null,
  errorMessage: null,
};
let spaceWeather: SpaceWeatherState = FALLBACK_SPACE_WEATHER;
let neoCount = 0;

// Active Cosmic Tour autopilot state (cleanly paused on any drag/key input)
let activeTour: {
  id: string;
  stopIdx: number;
  stopElapsedSec: number;
  label: string;
} | null = null;

let engineRef: UniverseEngine | null = null;
let galaxyLayerRef: GalaxyLayer | null = null;
let solarLayerRef: SolarLayer | null = null;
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

function buildSpotlightItems(): SpotlightItem[] {
  const bodies: SpotlightItem[] = registry.getAllBodies().map((st) => ({
    id: st.def.id,
    name: st.def.name,
    category: st.def.kind.toUpperCase(),
    subtitle:
      st.def.hostDistanceLy !== undefined
        ? `${st.def.hostDistanceLy} ly`
        : st.def.parentId
          ? st.def.parentId.toUpperCase()
          : 'SOLAR / CORE',
    kind: 'body',
  }));

  const landmarks: SpotlightItem[] = SURFACE_LANDMARKS.map((lm) => ({
    id: lm.id,
    name: lm.name,
    category: lm.category,
    subtitle: `${lm.region} · ${lm.altitudeKm} km`,
    kind: 'landmark',
  }));

  const satIds = orbitalLayerRef ? ['iss', 'sat-hubble', 'sat-tiangong'] : [];
  const sats: SpotlightItem[] = [];
  for (const id of satIds) {
    const st = orbitalLayerRef?.getSatelliteState(id);
    if (st) {
      sats.push({
        id: st.id,
        name: st.name,
        category: 'SATELLITE',
        subtitle: `${Math.round(st.altitudeKm)} km LEO`,
        kind: 'satellite',
      });
    }
  }

  return [...landmarks, ...bodies, ...sats];
}

function resolveTarget(id: string): {
  worldPos: { x: number; y: number; z: number };
  radiusKm: number;
  name: string;
  kind: string;
  defaultAltFactor: number;
  isSatellite: boolean;
} | null {
  if (id === 'iss') {
    const issBody = registry.getBody('iss');
    if (issBody) {
      return {
        worldPos: issBody.worldPos,
        radiusKm: 16,
        name: issBody.def.name,
        kind: 'spacecraft',
        defaultAltFactor: 2.9,
        isSatellite: true,
      };
    }
  }
  const satPos = orbitalLayerRef?.getSatelliteWorldPos(id);
  const satState = orbitalLayerRef?.getSatelliteState(id);
  if (satPos && satState) {
    return {
      worldPos: satPos,
      radiusKm: 0.12,
      name: satState.name,
      kind: 'spacecraft',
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
    kind: body.def.kind,
    defaultAltFactor: body.def.defaultAltitudeFactor,
    isSatellite: body.def.kind === 'spacecraft',
  };
}

function surfaceLandmarkWorldDir(
  bodyId: 'earth' | 'mars' | 'moon',
  latDeg: number,
  lonDeg: number,
  date: Date,
  axialTiltDeg: number,
  rotPeriodHours: number,
): { x: number; y: number; z: number } {
  const local = latLonToSphereUnitVec(latDeg, lonDeg);
  const rotY =
    bodyId === 'earth'
      ? getEarthRotationYRad(date)
      : rotPeriodHours !== 0
        ? (((date.getTime() / 3_600_000) / rotPeriodHours) * Math.PI * 2) % (Math.PI * 2)
        : 0;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const rx = local.x * cosY + local.z * sinY;
  const ry = local.y;
  const rz = -local.x * sinY + local.z * cosY;
  const tiltRad = bodyId === 'earth' ? EARTH_AXIAL_TILT_RAD : (axialTiltDeg * Math.PI) / 180;
  const cosZ = Math.cos(tiltRad);
  const sinZ = Math.sin(tiltRad);
  return {
    x: rx * cosZ - ry * sinZ,
    y: rx * sinZ + ry * cosZ,
    z: rz,
  };
}

function flyToSurfaceLandmark(landmarkId: string, durationSec = 2.0, altOverrideKm?: number): void {
  const lm = findSurfaceLandmark(landmarkId);
  if (!lm) return;
  const body = registry.getBody(lm.bodyId);
  if (!body) return;
  const outDir = surfaceLandmarkWorldDir(
    lm.bodyId,
    lm.latDeg,
    lm.lonDeg,
    clock.getDate(),
    body.def.axialTiltDeg,
    body.def.rotationPeriodHours,
  );
  cameraRig.flyToDirection(
    lm.bodyId,
    body.worldPos,
    outDir,
    altOverrideKm ?? lm.altitudeKm,
    body.def.radiusKm,
    durationSec,
  );
  spaceAudio.playLockChime(body.def.kind, body.def.id);
}

function flyToBody(id: string, userInitiated = true): void {
  if (userInitiated && activeTour) {
    stopTour('Tour paused');
  }
  const target = resolveTarget(id);
  if (!target) return;
  const bodyDef = registry.getBody(id)?.def;
  const isGalaxy =
    bodyDef?.deepSkyKind === 'galaxy' ||
    target.name.includes('Galaxy') ||
    id === 'lmc' ||
    id === 'smc';
  spaceAudio.playLockChime(isGalaxy ? 'galaxy' : target.kind, id);
  if (id === 'iss') {
    // Frame our detailed procedural 3D ISS clearly above Earth's glowing horizon
    orbitalLayerRef?.setSelectedSatellite('iss');
    cameraRig.flyTo('iss', target.worldPos, 46, 16, 1.45);
    return;
  }
  if (target.isSatellite) {
    orbitalLayerRef?.setSelectedSatellite(id);
    cameraRig.flyTo(id, target.worldPos, 180, target.radiusKm, 1.4);
    return;
  }
  const altKm =
    id === 'sgr-a' || id === 'cygnus-x1'
      ? target.radiusKm * 20
      : isGalaxy
        ? target.radiusKm * 2.25
        : target.kind === 'comet'
          ? target.radiusKm * 10.5
          : target.name.includes('Nebula')
            ? target.radiusKm * 0.65
            : Math.max(target.radiusKm * target.defaultAltFactor, 18);
  cameraRig.flyTo(id, target.worldPos, altKm, target.radiusKm, 1.55);
}

function startTour(tourId: string): void {
  const tour = COSMIC_TOURS.find((t) => t.id === tourId);
  if (!tour || tour.stops.length === 0) return;
  hud.setOptionsOpen(false);
  activeTour = {
    id: tour.id,
    stopIdx: 0,
    stopElapsedSec: 0,
    label: tour.stops[0].label,
  };
  launchTourStop(tour.stops[0]);
  hud.showToast(`Tour: ${tour.name}`);
}

function stopTour(reason?: string): void {
  if (!activeTour) return;
  activeTour = null;
  if (reason) hud.showToast(reason);
}

function launchTourStop(stop: (typeof COSMIC_TOURS)[number]['stops'][number]): void {
  if (stop.landmarkId) {
    flyToSurfaceLandmark(stop.landmarkId, stop.flySec, stop.altitudeKm);
    return;
  }
  const target = resolveTarget(stop.targetId);
  if (!target) return;
  const altKm =
    stop.altitudeKm ?? Math.max(18, target.radiusKm * (stop.altitudeFactor ?? target.defaultAltFactor));
  cameraRig.flyTo(stop.targetId, target.worldPos, altKm, target.radiusKm, stop.flySec);
}

function applyAllPreferences(): void {
  engineRef?.setGraphicsPreferences(prefs);
  solarLayerRef?.setLayers(prefs.layers);
  galaxyLayerRef?.setLayers(prefs.layers);
  orbitalLayerRef?.setLayers(prefs.layers);
  cameraRig.setPreferences({
    sensitivity: prefs.camera.sensitivity,
    zoomSensitivity: prefs.camera.zoomSensitivity,
    damping: prefs.camera.damping,
    invertY: prefs.camera.invertY,
    autoTilt: prefs.camera.autoTilt,
  });
  spaceAudio.setPreferences(prefs.audio);
  savePreferences(prefs);
}

function applyQuality(quality: QualityProfile): void {
  prefs = applyQualityPreset(prefs, quality);
  applyAllPreferences();
  hud.showToast(`Profile: ${quality.toUpperCase()}`);
}

function capturePostcard(): void {
  if (!engineRef) return;
  const dataUrl = engineRef.capturePostcardDataUrl();
  if (!dataUrl) {
    hud.showToast('Postcard capture failed');
    return;
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `sky-radar-${cameraRig.getFocusId()}-${Date.now()}.png`;
  link.click();
  hud.showToast('Postcard PNG saved');
}

function copyViewLink(): void {
  const pose = cameraRig.getPose();
  const hash = encodeViewHash({
    targetId: pose.focusId,
    altitudeKm: pose.altitudeKm,
    yawRad: pose.yawRad,
    pitchRad: pose.pitchRad,
    visualPreset: prefs.visualPreset,
    asciiIntensity: prefs.asciiIntensity,
    timeScaleId: clock.getPreset().id,
  });
  const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
  window.history.replaceState(null, '', hash);
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(url).then(
      () => hud.showToast('View link copied to clipboard'),
      () => hud.showToast('View URL updated in address bar'),
    );
  } else {
    hud.showToast('View URL updated in address bar');
  }
}

const hud = new MinimalHud(hudRoot, {
  onSelectTarget: (id) => flyToBody(id, true),
  onSelectSpotlightItem: (item) => {
    stopTour();
    if (item.kind === 'landmark') {
      flyToSurfaceLandmark(item.id, 1.9);
    } else {
      flyToBody(item.id, true);
    }
  },
  onTogglePause: () => {
    spaceAudio.playSelectClick();
    clock.togglePause();
  },
  onStepSpeed: (dir) => {
    spaceAudio.playSelectClick();
    clock.stepPreset(dir);
  },
  onJumpLive: () => {
    spaceAudio.playSelectClick();
    clock.jumpToNow();
  },
  onCycleViewMode: () => {
    spaceAudio.playSelectClick();
    cameraRig.cycleViewMode();
  },
  onCycleFlightGear: () => {
    spaceAudio.playSelectClick();
    cameraRig.cycleFlightGear();
  },
  onToggleSatellites: () => {
    spaceAudio.playSelectClick();
    prefs.layers.satellites = !prefs.layers.satellites;
    applyAllPreferences();
  },
  onToggleOrbits: () => {
    spaceAudio.playSelectClick();
    prefs.layers.orbits = !prefs.layers.orbits;
    applyAllPreferences();
  },
  onToggleAudio: () => {
    prefs.audio.enabled = !prefs.audio.enabled;
    applyAllPreferences();
    if (prefs.audio.enabled) spaceAudio.playLockChime();
    hud.showToast(prefs.audio.enabled ? 'Spatial audio ON' : 'Spatial audio muted');
  },
  onResetCamera: () => flyToBody('earth', true),
  onToggleHud: () => hud.setHidden(!hud.isHidden()),
  onCyclePreset: () => {
    spaceAudio.playSelectClick();
    const idx = PRESET_ORDER.indexOf(prefs.visualPreset);
    const next = PRESET_ORDER[(idx + 1) % PRESET_ORDER.length];
    prefs.visualPreset = next;
    prefs.asciiIntensity = VISUAL_PRESET_PATCHES[next].asciiIntensity;
    applyAllPreferences();
  },
  onAsciiIntensityChange: (value) => {
    prefs.asciiIntensity = Math.max(0, Math.min(1, value));
    applyAllPreferences();
  },
  onApplyQualityPreset: applyQuality,
  onPatchPreferences: (mutator) => {
    mutator(prefs);
    applyAllPreferences();
  },
  onApplyVisualPreset: (preset) => {
    prefs.visualPreset = preset;
    prefs.asciiIntensity = VISUAL_PRESET_PATCHES[preset].asciiIntensity;
    applyAllPreferences();
  },
  onStartTour: startTour,
  onStopTour: () => stopTour('Tour stopped'),
  onCapturePostcard: capturePostcard,
  onCopyViewLink: copyViewLink,
});

if (!UniverseEngine.isWebGLAvailable()) {
  hud.showWebGLFallback();
  throw new Error('WebGL unavailable.');
}

const engine = new UniverseEngine(canvas, prefs.maxDpr, {
  quality: prefs.quality,
  bloomStrength: prefs.bloomStrength,
  bloomEnabled: prefs.bloomEnabled,
  visualPreset: prefs.visualPreset,
  asciiIntensity: prefs.asciiIntensity,
  asciiCellScale: prefs.asciiCellScale,
  renderScale: prefs.renderScale,
});
engineRef = engine;

const galaxyLayer = new GalaxyLayer(registry, prefs.quality, prefs.layers, prefs.asciiIntensity);
const solarLayer = new SolarLayer(registry, prefs.visualPreset, prefs.asciiIntensity, prefs.layers);
const earthDetailLayer = new EarthDetailLayer(
  registry,
  prefs.visualPreset,
  prefs.asciiIntensity,
  prefs.layers,
);
const orbitalLayer = new OrbitalTrafficLayer(registry, prefs.layers);
const vfxLayer = new VfxLayer(registry, prefs.vfxEnabled);

galaxyLayerRef = galaxyLayer;
solarLayerRef = solarLayer;
orbitalLayerRef = orbitalLayer;

engine.addLayer(galaxyLayer);
engine.addLayer(solarLayer);
engine.addLayer(earthDetailLayer);
engine.addLayer(orbitalLayer);
engine.addLayer(vfxLayer);

// Push full granular prefs immediately on boot (e.g. `?lite=1` takes effect on frame 1)
engine.setGraphicsPreferences(prefs);

// Restore shareable `#target=...` view link if valid
if (initialViewLink?.targetId) {
  const target = resolveTarget(initialViewLink.targetId);
  if (target) {
    const alt =
      initialViewLink.altitudeKm ?? Math.max(target.radiusKm * target.defaultAltFactor, 18);
    cameraRig.snapToOrbitAngles(
      initialViewLink.targetId,
      target.worldPos,
      alt,
      target.radiusKm,
      initialViewLink.yawRad ?? 0.65,
      initialViewLink.pitchRad ?? 0.35,
    );
  }
}

if (liteBoot) {
  hud.showToast('Lite Safe Mode active (?lite=1)', 3200);
}

hud.setAtlasEntries(buildAtlasEntries());
hud.setSpotlightItems(buildSpotlightItems());

void fetchAsteroidsFeed().then((feed) => {
  neoCount = feed.count;
  registry.setAsteroids(feed.items);
  registry.update(clock.getDate(), issState.data);
  hud.setAtlasEntries(buildAtlasEntries());
  hud.setSpotlightItems(buildSpotlightItems());
});
void fetchSatelliteCatalog().then((feed) => {
  if (feed.count > 0) {
    solarLayer.setExternalSatellitesActive(true);
  }
  orbitalLayer.setCatalog(feed.records, feed.source === 'celestrak-live' ? 'live' : 'bundled');
  if (orbitalLayer.hasSatellite('iss')) {
    orbitalLayer.setSelectedSatellite('iss');
  }
  hud.setSpotlightItems(buildSpotlightItems());
});

const issPoller = new IssPoller((next) => {
  issState = next;
});
issPoller.start();

const spaceWeatherPoller = new SpaceWeatherPoller((next) => {
  spaceWeather = next;
  engine.setSpaceWeather(next);
});
spaceWeatherPoller.start();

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
  spaceAudio.unlockFromGesture();
  stopTour();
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
      spaceAudio.playSelectClick();
    }
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    spaceAudio.unlockFromGesture();
    stopTour();
    cameraRig.zoomWheel(e.deltaY);
  },
  { passive: false },
);

canvas.addEventListener('dblclick', (e) => {
  const hit = engine.pickAtClient(e.clientX, e.clientY, cameraRig.getPose().position);
  if (hit) {
    flyToBody(hit.id, true);
  }
});

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();

  // Ctrl+K / Cmd+K always opens Spotlight Search
  if ((e.ctrlKey || e.metaKey) && key === 'k') {
    e.preventDefault();
    hud.setHidden(false);
    hud.setSpotlightOpen(!hud.isSpotlightOpen());
    return;
  }

  if (key === 'escape') {
    if (hud.isSpotlightOpen()) {
      hud.setSpotlightOpen(false);
      return;
    }
    if (hud.isOptionsOpen()) {
      hud.setOptionsOpen(false);
      return;
    }
    if (hud.isHidden()) {
      hud.setHidden(false);
      return;
    }
  }

  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === '/') {
    e.preventDefault();
    hud.setHidden(false);
    hud.setSpotlightOpen(true);
    return;
  }

  spaceAudio.unlockFromGesture();
  pressedKeys.add(key);

  if (key === 'w' || key === 'a' || key === 's' || key === 'd' || key === 'q' || key === 'e') {
    stopTour();
  }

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
  } else if (key === 'o') {
    hud.setHidden(false);
    hud.setOptionsOpen(!hud.isOptionsOpen());
  } else if (key === 'm') {
    prefs.audio.enabled = !prefs.audio.enabled;
    applyAllPreferences();
    if (prefs.audio.enabled) spaceAudio.playLockChime();
    hud.showToast(prefs.audio.enabled ? 'Spatial audio ON' : 'Spatial audio muted');
  } else if (key === 'r') {
    flyToBody('earth', true);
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
let prevCamPos = { ...cameraRig.getPose().position };

function tick(nowMs: number): void {
  const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  clock.advance(dtSec);
  const simDate = clock.getDate();
  registry.update(simDate, issState.data);

  // Advance hands-free Cosmic Tour autopilot when active
  if (activeTour) {
    const tour = COSMIC_TOURS.find((t) => t.id === activeTour!.id);
    if (tour && !cameraRig.getPose().isFlyingTo) {
      activeTour.stopElapsedSec += dtSec;
      const stop = tour.stops[activeTour.stopIdx];
      if (stop && activeTour.stopElapsedSec >= stop.holdSec) {
        activeTour.stopIdx = (activeTour.stopIdx + 1) % tour.stops.length;
        activeTour.stopElapsedSec = 0;
        const nextStop = tour.stops[activeTour.stopIdx];
        activeTour.label = nextStop.label;
        launchTourStop(nextStop);
      }
    }
  }

  const focusId = cameraRig.getFocusId();
  const resolvedFocus = resolveTarget(focusId) ?? resolveTarget('earth')!;
  const pose = cameraRig.step(dtSec, resolvedFocus.worldPos, resolvedFocus.radiusKm, readFlightInput());
  const cameraSpeedKms =
    Math.hypot(
      pose.position.x - prevCamPos.x,
      pose.position.y - prevCamPos.y,
      pose.position.z - prevCamPos.z,
    ) / dtSec;
  prevCamPos = { ...pose.position };

  const helioDist = Math.hypot(pose.position.x, pose.position.y, pose.position.z);
  const scaleWeights = computeScaleWeights(pose.altitudeKm, helioDist);
  const elapsedSec = (nowMs - startMs) / 1000;

  engine.renderFrame({
    cameraPose: pose,
    scaleWeights,
    simDate,
    dtSec,
    elapsedSec,
    cameraSpeedKms,
  });

  spaceAudio.update(
    {
      scaleWeights,
      focusId,
      focusKind: resolvedFocus.kind,
      altitudeKm: pose.altitudeKm,
      isFlyingTo: pose.isFlyingTo,
      cameraSpeedKms,
    },
    elapsedSec,
  );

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
      prefs,
      perf: engine.getPerfStats(),
      spaceWeather,
      activeTourLabel: activeTour?.label ?? null,
    });
  }

  rafId = requestAnimationFrame(tick);
}

rafId = requestAnimationFrame(tick);

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafId);
  issPoller.stop();
  spaceWeatherPoller.stop();
  spaceAudio.dispose();
  engine.dispose();
});
