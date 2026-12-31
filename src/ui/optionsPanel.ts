/**
 * 4-Tab Observatory Options Drawer (`O` key / `Options` button).
 * Strictly DOM createElement + textContent (zero innerHTML, zero inline style=).
 */

import { COSMIC_TOURS } from '../core/cosmicTours';
import type {
  AppPreferences,
  BlackHoleStepPreset,
  MaxDprPreset,
  QualityProfile,
  VisualPreset,
} from '../core/preferences';
import type { SpaceWeatherState } from '../core/spaceWeather';

export type OptionsTabId = 'graphics' | 'visual' | 'universe' | 'audio';

export interface OptionsPanelCallbacks {
  onApplyQualityPreset: (quality: QualityProfile) => void;
  onPatchPreferences: (mutator: (prefs: AppPreferences) => void) => void;
  onApplyVisualPreset: (preset: VisualPreset) => void;
  onStartTour: (tourId: string) => void;
  onStopTour: () => void;
  onCapturePostcard: () => void;
  onCopyViewLink: () => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: ReadonlyArray<{ id: QualityProfile; label: string; hint: string }> = [
  { id: 'ultra', label: 'Ultra', hint: 'Cinema maxed' },
  { id: 'high', label: 'High', hint: 'Balanced HDR' },
  { id: 'balanced', label: 'Balanced', hint: 'Smooth mid-GPU' },
  { id: 'lite', label: 'Lite', hint: 'Safe Mode' },
];

const BH_STEP_OPTIONS: readonly BlackHoleStepPreset[] = [16, 28, 48, 76];
const DPR_OPTIONS: readonly MaxDprPreset[] = [1.0, 1.5, 2.0];

const VISUAL_PRESETS: ReadonlyArray<{ id: VisualPreset; label: string }> = [
  { id: 'dark-ascii-rpg', label: 'ASCII RPG' },
  { id: 'tactical-radar', label: 'Tactical' },
  { id: 'subtle-glyphs', label: 'Subtle' },
];

const SHORTCUTS: readonly string[] = [
  'Ctrl+K / / — Spotlight Search (worlds, NEOs, sats, Earth)',
  'O — Toggle 4-Tab Options drawer',
  'M — Mute / Unmute spatial audio',
  'H — Cinema mode (hide all HUD)',
  'Drag — Orbit / look · Shift/Right-drag — Horizon tilt',
  'Wheel — Adaptive zoom · WASD+QE — Free flight (Shift boost)',
  '1 / 2 / 3 — Speed gear · L — Orbit / Horizon / Free',
  'Space — Pause · [ / ] — Time rate · R — Reset to Earth',
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

interface ToggleBinding {
  input: HTMLInputElement;
  read: (p: AppPreferences) => boolean;
}

interface SliderBinding {
  input: HTMLInputElement;
  valLabel: HTMLElement;
  read: (p: AppPreferences) => number;
  format: (v: number) => string;
}

export class OptionsPanel {
  public readonly element: HTMLElement;
  private readonly callbacks: OptionsPanelCallbacks;
  private readonly tabButtons = new Map<OptionsTabId, HTMLButtonElement>();
  private readonly tabPanes = new Map<OptionsTabId, HTMLElement>();
  private readonly qualityButtons = new Map<QualityProfile, HTMLButtonElement>();
  private readonly bhButtons = new Map<BlackHoleStepPreset, HTMLButtonElement>();
  private readonly dprButtons = new Map<MaxDprPreset, HTMLButtonElement>();
  private readonly presetButtons = new Map<VisualPreset, HTMLButtonElement>();
  private readonly toggles: ToggleBinding[] = [];
  private readonly sliders: SliderBinding[] = [];
  private readonly perfReadout: HTMLElement;
  private readonly weatherBadge: HTMLElement;
  private readonly tourStopBtn: HTMLButtonElement;
  private readonly tourStatusLabel: HTMLElement;

  private open = false;

  constructor(callbacks: OptionsPanelCallbacks) {
    this.callbacks = callbacks;
    this.element = el('div', 'opt-drawer');
    this.element.hidden = true;
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-label', 'Sky Radar Options');

    const header = el('div', 'opt-header');
    const title = el('span', 'opt-title', 'OBSERVATORY OPTIONS');
    const closeBtn = el('button', 'hud-btn', '×');
    closeBtn.title = 'Close Options (O / Esc)';
    closeBtn.setAttribute('aria-label', 'Close Options');
    closeBtn.addEventListener('click', () => callbacks.onClose());
    header.append(title, closeBtn);

    const tabsBar = el('div', 'opt-tabs');
    const tabSpecs: ReadonlyArray<{ id: OptionsTabId; label: string }> = [
      { id: 'graphics', label: 'Graphics & Perf' },
      { id: 'visual', label: 'Visual & ASCII' },
      { id: 'universe', label: 'Universe & Cam' },
      { id: 'audio', label: 'Audio & Showcase' },
    ];
    for (const spec of tabSpecs) {
      const btn = el('button', 'hud-btn opt-tab-btn', spec.label);
      btn.addEventListener('click', () => this.selectTab(spec.id));
      this.tabButtons.set(spec.id, btn);
      tabsBar.append(btn);
    }

    const body = el('div', 'opt-body');

    // TAB 1: Graphics & Perf
    const gfxPane = el('div', 'opt-pane');
    this.perfReadout = el('span', 'opt-perf-badge', '— FPS · — ms');
    const perfHead = el('div', 'opt-section-head');
    perfHead.append(el('span', 'opt-section-label', 'PERFORMANCE PRESETS'), this.perfReadout);
    gfxPane.append(perfHead);

    const presetRow = el('div', 'opt-pill-row');
    for (const q of QUALITY_OPTIONS) {
      const btn = el('button', 'hud-btn opt-choice-btn', q.label);
      btn.title = q.hint;
      btn.addEventListener('click', () => callbacks.onApplyQualityPreset(q.id));
      this.qualityButtons.set(q.id, btn);
      presetRow.append(btn);
    }
    gfxPane.append(presetRow);

    gfxPane.append(
      this.makeToggle(
        'Show FPS & Frame-Time',
        (p) => p.showFps,
        (p, v) => {
          p.showFps = v;
        },
      ),
    );
    gfxPane.append(
      this.makeSlider(
        'Render Scale',
        0.5,
        1.0,
        0.05,
        (p) => p.renderScale,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => {
          p.renderScale = v;
        },
      ),
    );
    gfxPane.append(
      this.makePillGroup<MaxDprPreset>(
        'Max DPR',
        DPR_OPTIONS,
        (v) => `${v.toFixed(1)}×`,
        this.dprButtons,
        (p, v) => {
          p.maxDpr = v;
        },
      ),
    );
    gfxPane.append(
      this.makePillGroup<BlackHoleStepPreset>(
        'Black Hole Steps',
        BH_STEP_OPTIONS,
        (v) => String(v),
        this.bhButtons,
        (p, v) => {
          p.blackHoleSteps = v;
        },
      ),
    );
    gfxPane.append(
      this.makeSlider(
        'Milky Way Density',
        0.15,
        1.0,
        0.05,
        (p) => p.milkyWayDensity,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => {
          p.milkyWayDensity = v;
        },
      ),
    );

    gfxPane.append(el('div', 'opt-section-label opt-section-gap', 'GPU KILL-SWITCHES'));
    const switchGrid = el('div', 'opt-toggle-grid');
    switchGrid.append(
      this.makeToggle('HDR Bloom', (p) => p.bloomEnabled, (p, v) => { p.bloomEnabled = v; }),
      this.makeToggle('Volumetric Nebulae', (p) => p.nebulaeEnabled, (p, v) => { p.nebulaeEnabled = v; }),
      this.makeToggle('Star Diffraction Flares', (p) => p.starFlaresEnabled, (p, v) => { p.starFlaresEnabled = v; }),
      this.makeToggle('Earth 3D Relief Tiles', (p) => p.earthTilesEnabled, (p, v) => { p.earthTilesEnabled = v; }),
      this.makeToggle('Atmosphere & Clouds', (p) => p.atmosphereEnabled, (p, v) => {
        p.atmosphereEnabled = v;
        p.layers.atmosphere = v;
      }),
      this.makeToggle('VFX Particles (Quarks)', (p) => p.vfxEnabled, (p, v) => { p.vfxEnabled = v; }),
      this.makeToggle('Auroras & Storms', (p) => p.aurorasEnabled, (p, v) => { p.aurorasEnabled = v; }),
      this.makeToggle('Smart View-Cone Culling', (p) => p.viewConeCulling, (p, v) => { p.viewConeCulling = v; }),
    );
    gfxPane.append(switchGrid);
    this.tabPanes.set('graphics', gfxPane);

    // TAB 2: Visual & ASCII
    const visPane = el('div', 'opt-pane');
    visPane.append(el('div', 'opt-section-label', 'VISUAL PRESET'));
    const visRow = el('div', 'opt-pill-row');
    for (const vp of VISUAL_PRESETS) {
      const btn = el('button', 'hud-btn opt-choice-btn', vp.label);
      btn.addEventListener('click', () => callbacks.onApplyVisualPreset(vp.id));
      this.presetButtons.set(vp.id, btn);
      visRow.append(btn);
    }
    visPane.append(visRow);
    visPane.append(
      this.makeSlider(
        'ASCII Intensity',
        0,
        1,
        0.01,
        (p) => p.asciiIntensity,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => { p.asciiIntensity = v; },
      ),
      this.makeSlider(
        'Glyph Cell Size',
        0.7,
        1.5,
        0.05,
        (p) => p.asciiCellScale,
        (v) => `${v.toFixed(2)}×`,
        (p, v) => { p.asciiCellScale = v; },
      ),
      this.makeSlider(
        'Bloom Strength',
        0,
        1.8,
        0.05,
        (p) => p.bloomStrength,
        (v) => v.toFixed(2),
        (p, v) => { p.bloomStrength = v; },
      ),
      this.makeSlider(
        'Star Brightness',
        0.5,
        1.8,
        0.05,
        (p) => p.starBrightness,
        (v) => `${v.toFixed(2)}×`,
        (p, v) => { p.starBrightness = v; },
      ),
    );
    this.tabPanes.set('visual', visPane);

    // TAB 3: Universe & Camera
    const uniPane = el('div', 'opt-pane');
    const wxHead = el('div', 'opt-section-head');
    this.weatherBadge = el('span', 'opt-weather-badge', 'NOAA Kp 2.3 (G0) · C1.2');
    wxHead.append(el('span', 'opt-section-label', 'UNIVERSE LAYERS'), this.weatherBadge);
    uniPane.append(wxHead);

    const layerGrid = el('div', 'opt-toggle-grid');
    layerGrid.append(
      this.makeToggle('Orbits', (p) => p.layers.orbits, (p, v) => { p.layers.orbits = v; }),
      this.makeToggle('Labels', (p) => p.layers.labels, (p, v) => { p.layers.labels = v; }),
      this.makeToggle('Satellites (CelesTrak)', (p) => p.layers.satellites, (p, v) => { p.layers.satellites = v; }),
      this.makeToggle('NASA NEOs', (p) => p.layers.asteroids, (p, v) => { p.layers.asteroids = v; }),
      this.makeToggle('Space Weather (NOAA)', (p) => p.spaceWeatherEnabled, (p, v) => { p.spaceWeatherEnabled = v; }),
    );
    uniPane.append(layerGrid);

    uniPane.append(el('div', 'opt-section-label opt-section-gap', 'CAMERA & CONTROLS'));
    uniPane.append(
      this.makeSlider(
        'Orbit Sensitivity',
        0.2,
        3.0,
        0.05,
        (p) => p.camera.sensitivity,
        (v) => `${v.toFixed(2)}×`,
        (p, v) => { p.camera.sensitivity = v; },
      ),
      this.makeSlider(
        'Zoom Sensitivity',
        0.2,
        3.0,
        0.05,
        (p) => p.camera.zoomSensitivity,
        (v) => `${v.toFixed(2)}×`,
        (p, v) => { p.camera.zoomSensitivity = v; },
      ),
      this.makeSlider(
        'Inertia Damping',
        0.25,
        2.0,
        0.05,
        (p) => p.camera.damping,
        (v) => `${v.toFixed(2)}×`,
        (p, v) => { p.camera.damping = v; },
      ),
    );
    const camToggleGrid = el('div', 'opt-toggle-grid');
    camToggleGrid.append(
      this.makeToggle('Invert Y', (p) => p.camera.invertY, (p, v) => { p.camera.invertY = v; }),
      this.makeToggle('Auto-Tilt on Dive', (p) => p.camera.autoTilt, (p, v) => { p.camera.autoTilt = v; }),
    );
    uniPane.append(camToggleGrid);

    uniPane.append(el('div', 'opt-section-label opt-section-gap', 'SHORTCUTS'));
    const scList = el('div', 'opt-shortcuts');
    for (const s of SHORTCUTS) {
      scList.append(el('div', 'opt-shortcut-line', s));
    }
    uniPane.append(scList);
    this.tabPanes.set('universe', uniPane);

    // TAB 4: Audio & Showcase
    const audPane = el('div', 'opt-pane');
    audPane.append(el('div', 'opt-section-label', 'SPATIAL WEB AUDIO'));
    audPane.append(
      this.makeToggle('Audio Enabled (M)', (p) => p.audio.enabled, (p, v) => { p.audio.enabled = v; }),
      this.makeSlider(
        'Ambient Space',
        0,
        1,
        0.01,
        (p) => p.audio.ambientVolume,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => { p.audio.ambientVolume = v; },
      ),
      this.makeSlider(
        'Celestial Signatures',
        0,
        1,
        0.01,
        (p) => p.audio.signatureVolume,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => { p.audio.signatureVolume = v; },
      ),
      this.makeSlider(
        'Radar UI',
        0,
        1,
        0.01,
        (p) => p.audio.uiVolume,
        (v) => `${Math.round(v * 100)}%`,
        (p, v) => { p.audio.uiVolume = v; },
      ),
    );

    const tourHead = el('div', 'opt-section-head opt-section-gap');
    this.tourStatusLabel = el('span', 'opt-status-note', 'Idle');
    tourHead.append(el('span', 'opt-section-label', 'COSMIC TOURS'), this.tourStatusLabel);
    audPane.append(tourHead);

    const tourCol = el('div', 'opt-tour-col');
    for (const tour of COSMIC_TOURS) {
      const btn = el('button', 'hud-btn opt-tour-btn', `▶ ${tour.name}`);
      btn.title = tour.description;
      btn.addEventListener('click', () => callbacks.onStartTour(tour.id));
      tourCol.append(btn);
    }
    this.tourStopBtn = el('button', 'hud-btn opt-tour-btn', '■ Stop Active Tour');
    this.tourStopBtn.hidden = true;
    this.tourStopBtn.addEventListener('click', () => callbacks.onStopTour());
    tourCol.append(this.tourStopBtn);
    audPane.append(tourCol);

    audPane.append(el('div', 'opt-section-label opt-section-gap', 'CAPTURE & SHARE'));
    const shareRow = el('div', 'opt-pill-row');
    const postcardBtn = el('button', 'hud-btn hud-btn-accent opt-choice-btn', 'Postcard PNG');
    postcardBtn.addEventListener('click', () => callbacks.onCapturePostcard());
    const copyLinkBtn = el('button', 'hud-btn hud-btn-accent opt-choice-btn', 'Copy View Link');
    copyLinkBtn.addEventListener('click', () => callbacks.onCopyViewLink());
    shareRow.append(postcardBtn, copyLinkBtn);
    audPane.append(shareRow);
    this.tabPanes.set('audio', audPane);

    for (const pane of this.tabPanes.values()) body.append(pane);
    this.element.append(header, tabsBar, body);
    this.selectTab('graphics');
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setOpen(open: boolean): void {
    this.open = open;
    this.element.hidden = !open;
  }

  public selectTab(tab: OptionsTabId): void {
    for (const [id, btn] of this.tabButtons) {
      btn.classList.toggle('active', id === tab);
    }
    for (const [id, pane] of this.tabPanes) {
      pane.hidden = id !== tab;
    }
  }

  public sync(
    prefs: AppPreferences,
    perf: { fps: number; frameMs: number; visibleCount?: number; culledCount?: number },
    weather: SpaceWeatherState,
    activeTourLabel: string | null,
  ): void {
    for (const [id, btn] of this.qualityButtons) {
      btn.classList.toggle('active', prefs.quality === id);
    }
    for (const [id, btn] of this.bhButtons) {
      btn.classList.toggle('active', prefs.blackHoleSteps === id);
    }
    for (const [id, btn] of this.dprButtons) {
      btn.classList.toggle('active', prefs.maxDpr === id);
    }
    for (const [id, btn] of this.presetButtons) {
      btn.classList.toggle('active', prefs.visualPreset === id);
    }
    for (const t of this.toggles) {
      t.input.checked = t.read(prefs);
    }
    for (const s of this.sliders) {
      const val = s.read(prefs);
      if (document.activeElement !== s.input) {
        s.input.value = String(val);
      }
      s.valLabel.textContent = s.format(val);
    }
    const visTotal = (perf.visibleCount ?? 0) + (perf.culledCount ?? 0);
    this.perfReadout.textContent =
      visTotal > 0
        ? `${perf.fps} FPS · ${perf.frameMs.toFixed(1)} ms · ${perf.visibleCount ?? 0}/${visTotal} vis`
        : `${perf.fps} FPS · ${perf.frameMs.toFixed(1)} ms`;
    const srcTag = weather.source === 'live' ? 'NOAA' : 'Fallback';
    this.weatherBadge.textContent = `${srcTag} Kp ${weather.kpIndex.toFixed(1)} (${weather.geomagneticScale}) · ${weather.flareClass}`;
    this.tourStopBtn.hidden = activeTourLabel === null;
    this.tourStatusLabel.textContent = activeTourLabel ?? 'Idle';
  }

  private makeToggle(
    label: string,
    read: (p: AppPreferences) => boolean,
    write: (p: AppPreferences, val: boolean) => void,
  ): HTMLElement {
    const wrap = el('label', 'opt-toggle');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'opt-checkbox';
    input.addEventListener('change', () => {
      this.callbacks.onPatchPreferences((p) => write(p, input.checked));
    });
    const text = el('span', 'opt-toggle-label', label);
    wrap.append(input, text);
    this.toggles.push({ input, read });
    return wrap;
  }

  private makeSlider(
    label: string,
    min: number,
    max: number,
    step: number,
    read: (p: AppPreferences) => number,
    format: (v: number) => string,
    write: (p: AppPreferences, val: number) => void,
  ): HTMLElement {
    const row = el('label', 'opt-slider-row');
    const tag = el('span', 'opt-slider-label', label);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.className = 'opt-slider';
    const valLabel = el('span', 'opt-slider-val', '—');
    input.addEventListener('input', () => {
      const v = Number(input.value);
      valLabel.textContent = format(v);
      this.callbacks.onPatchPreferences((p) => write(p, v));
    });
    row.append(tag, input, valLabel);
    this.sliders.push({ input, valLabel, read, format });
    return row;
  }

  private makePillGroup<T extends number>(
    label: string,
    values: readonly T[],
    format: (v: T) => string,
    map: Map<T, HTMLButtonElement>,
    write: (p: AppPreferences, v: T) => void,
  ): HTMLElement {
    const row = el('div', 'opt-pill-group');
    row.append(el('span', 'opt-slider-label', label));
    const pills = el('div', 'opt-pill-row');
    for (const v of values) {
      const btn = el('button', 'hud-btn opt-choice-btn', format(v));
      btn.addEventListener('click', () => {
        this.callbacks.onPatchPreferences((p) => write(p, v));
      });
      map.set(v, btn);
      pills.append(btn);
    }
    row.append(pills);
    return row;
  }
}
