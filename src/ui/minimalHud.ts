/**
 * Minimal dark translucent HUD with zero overlaps across 360px..4K.
 * Built strictly with DOM createElement + textContent (zero innerHTML, zero inline style).
 */

import type { CameraControlMode, FlightSpeedGear, ViewMode } from '../core/cameraRig';
import type { CelestialKind } from '../core/celestialRegistry';
import type { VisualPreset } from '../core/preferences';
import type { ScalePlane } from '../core/universeScale';
import { formatDistance } from '../core/universeScale';

export interface AtlasEntry {
  id: string;
  name: string;
  kind: CelestialKind;
  subtitle?: string;
}

export interface HudSnapshot {
  scalePlane: ScalePlane;
  focusId: string;
  focusName: string;
  altitudeKm: number;
  velocityKms?: number | null;
  cameraMode: CameraControlMode;
  viewMode: ViewMode;
  flightGear: FlightSpeedGear;
  nearBoundary: boolean;
  simDate: Date;
  timeScaleLabel: string;
  paused: boolean;
  issStatus: string;
  satCount: number;
  satSource: 'live' | 'bundled' | 'idle';
  showSatellites: boolean;
  showOrbits: boolean;
  neoCount: number;
  visualPreset: VisualPreset;
  asciiIntensity: number;
}

export interface HudCallbacks {
  onSelectTarget: (targetId: string) => void;
  onTogglePause: () => void;
  onStepSpeed: (direction: -1 | 1) => void;
  onJumpLive: () => void;
  onCycleViewMode: () => void;
  onCycleFlightGear: () => void;
  onToggleSatellites: () => void;
  onToggleOrbits: () => void;
  onResetCamera: () => void;
  onToggleHud: () => void;
  onCyclePreset: () => void;
  onAsciiIntensityChange: (value: number) => void;
}

type AtlasTabId = 'solar' | 'moons-dwarfs' | 'exoplanets-stars' | 'deep-space';

const ATLAS_TABS: ReadonlyArray<{ id: AtlasTabId; label: string }> = [
  { id: 'solar', label: 'Solar' },
  { id: 'moons-dwarfs', label: 'Moons & Dwarfs' },
  { id: 'exoplanets-stars', label: 'Stars & Exo' },
  { id: 'deep-space', label: 'Deep Space & NEOs' },
];

const QUICK_TARGETS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'earth', label: 'Earth' },
  { id: 'mars', label: 'Mars' },
  { id: 'saturn', label: 'Saturn' },
  { id: 'sgr-a', label: 'Sgr A*' },
];

const PRESET_LABELS: Record<VisualPreset, string> = {
  'dark-ascii-rpg': 'ASCII RPG',
  'tactical-radar': 'Tactical',
  'subtle-glyphs': 'Subtle',
};

const VIEW_LABELS: Record<ViewMode, string> = {
  orbit: 'Orbit',
  horizon: 'Horizon',
  free: 'Free',
};

const GEAR_LABELS: Record<FlightSpeedGear, string> = {
  precision: '0.25×',
  cruise: '1×',
  warp: '4×',
};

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

function formatUtcShort(d: Date): string {
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function tabForKind(kind: CelestialKind): AtlasTabId {
  if (kind === 'planet') return 'solar';
  if (kind === 'moon' || kind === 'dwarf') return 'moons-dwarfs';
  if (kind === 'exoplanet' || kind === 'star') return 'exoplanets-stars';
  return 'deep-space';
}

export class MinimalHud {
  private readonly root: HTMLElement;
  private readonly shell: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private readonly planeBadge: HTMLElement;
  private readonly targetLabel: HTMLElement;
  private readonly altLabel: HTMLElement;
  private readonly modeBadge: HTMLElement;
  private readonly rimBadge: HTMLElement;
  private readonly clockLabel: HTMLElement;
  private readonly speedLabel: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly targetButtons = new Map<string, HTMLButtonElement>();
  private readonly atlasBtn: HTMLButtonElement;
  private readonly atlasPanel: HTMLElement;
  private readonly atlasSearch: HTMLInputElement;
  private readonly atlasList: HTMLElement;
  private readonly atlasTabButtons = new Map<AtlasTabId, HTMLButtonElement>();
  private readonly helpBtn: HTMLButtonElement;
  private readonly helpPopover: HTMLElement;
  private readonly viewBtn: HTMLButtonElement;
  private readonly gearBtn: HTMLButtonElement;
  private readonly satsBtn: HTMLButtonElement;
  private readonly orbitsBtn: HTMLButtonElement;
  private readonly presetBtn: HTMLButtonElement;
  private readonly asciiSlider: HTMLInputElement;
  private readonly asciiValueLabel: HTMLElement;
  private readonly statusChip: HTMLElement;
  private readonly hiddenHint: HTMLButtonElement;

  private hidden = false;
  private atlasOpen = false;
  private helpOpen = false;
  private activeTab: AtlasTabId = 'solar';
  private searchQuery = '';
  private atlasEntries: AtlasEntry[] = [];
  private currentFocusId = 'earth';

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.root.textContent = '';

    this.shell = el('div', 'hud-shell');

    // Top-left non-overlapping vertical stack (status pill + telemetry/help sub-bar)
    const topLeftStack = el('div', 'hud-top-left-stack');

    const topLeft = el('div', 'hud-pill');
    this.planeBadge = el('span', 'hud-plane', 'PLANET');
    this.targetLabel = el('span', 'hud-target', 'Earth');
    this.altLabel = el('span', 'hud-metric', '—');
    this.modeBadge = el('span', 'hud-tag', 'ORBIT');
    this.rimBadge = el('span', 'hud-rim-badge', 'GALACTIC RIM');
    this.rimBadge.hidden = true;
    topLeft.append(this.planeBadge, this.targetLabel, this.altLabel, this.modeBadge, this.rimBadge);

    const subBar = el('div', 'hud-subbar');
    this.statusChip = el('span', 'hud-status', 'SAT 0 · NEO 0');
    this.helpBtn = el('button', 'hud-help-toggle', '?');
    this.helpBtn.title = 'Controls help';
    this.helpBtn.ariaLabel = 'Controls help';
    this.helpBtn.addEventListener('click', () => {
      this.helpOpen = !this.helpOpen;
      this.helpPopover.hidden = !this.helpOpen;
      this.helpBtn.classList.toggle('active', this.helpOpen);
    });
    subBar.append(this.statusChip, this.helpBtn);

    this.helpPopover = el('div', 'hud-help-popover');
    this.helpPopover.hidden = true;
    const helpLines = [
      'Drag — Orbit / free look',
      'Shift / Right-drag — Horizon tilt',
      'Wheel — Zoom across scales',
      'WASD + Q/E — Free flight (Shift boost)',
      '1 / 2 / 3 — Speed gear (0.25× / 1× / 4×)',
      'L — Orbit / Horizon / Free mode',
      'Space — Pause · [ / ] — Time rate',
      'Click sat — Orbit ring · Dbl-click — Fly',
      'R — Reset to Earth · H — Toggle HUD',
    ];
    for (const line of helpLines) {
      this.helpPopover.append(el('div', 'hud-help-line', line));
    }

    topLeftStack.append(topLeft, subBar, this.helpPopover);

    // Top-right Cosmic Clock pill
    const topRight = el('div', 'hud-pill hud-top-right');
    this.clockLabel = el('span', 'hud-clock', '—');
    const slowerBtn = el('button', 'hud-btn', '−');
    slowerBtn.title = 'Slower ([)';
    slowerBtn.addEventListener('click', () => callbacks.onStepSpeed(-1));

    this.pauseBtn = el('button', 'hud-btn', '⏸');
    this.pauseBtn.title = 'Pause / Resume (Space)';
    this.pauseBtn.addEventListener('click', () => callbacks.onTogglePause());

    const fasterBtn = el('button', 'hud-btn', '+');
    fasterBtn.title = 'Faster (])';
    fasterBtn.addEventListener('click', () => callbacks.onStepSpeed(1));

    this.speedLabel = el('span', 'hud-speed', '1× Live');
    const liveBtn = el('button', 'hud-btn hud-btn-accent', 'LIVE');
    liveBtn.title = 'Jump to live time';
    liveBtn.addEventListener('click', () => callbacks.onJumpLive());

    topRight.append(this.clockLabel, slowerBtn, this.pauseBtn, fasterBtn, this.speedLabel, liveBtn);

    // Collapsible floating Atlas drawer above bottom dock
    this.atlasPanel = el('div', 'hud-atlas-panel');
    this.atlasPanel.hidden = true;

    const atlasHeader = el('div', 'hud-atlas-header');
    for (const tab of ATLAS_TABS) {
      const btn = el('button', 'hud-btn hud-atlas-tab', tab.label);
      btn.classList.toggle('active', tab.id === this.activeTab);
      btn.addEventListener('click', () => {
        this.activeTab = tab.id;
        for (const [id, b] of this.atlasTabButtons) {
          b.classList.toggle('active', id === this.activeTab);
        }
        this.renderAtlasList();
      });
      this.atlasTabButtons.set(tab.id, btn);
      atlasHeader.append(btn);
    }

    this.atlasSearch = document.createElement('input');
    this.atlasSearch.type = 'search';
    this.atlasSearch.placeholder = 'Filter 75+ destinations…';
    this.atlasSearch.className = 'hud-atlas-search';
    this.atlasSearch.ariaLabel = 'Filter Atlas destinations';
    this.atlasSearch.addEventListener('input', () => {
      this.searchQuery = this.atlasSearch.value.trim().toLowerCase();
      this.renderAtlasList();
    });
    atlasHeader.append(this.atlasSearch);

    this.atlasList = el('div', 'hud-atlas-list');
    this.atlasPanel.append(atlasHeader, this.atlasList);

    // Bottom-center quick-jump & controls dock (zero collision with top-left stack)
    const bottomDock = el('div', 'hud-pill hud-bottom-dock');

    this.atlasBtn = el('button', 'hud-btn hud-btn-accent', 'Atlas');
    this.atlasBtn.title = 'Browse all mapped worlds';
    this.atlasBtn.addEventListener('click', () => {
      this.atlasOpen = !this.atlasOpen;
      this.atlasPanel.hidden = !this.atlasOpen;
      this.atlasBtn.classList.toggle('active', this.atlasOpen);
      if (this.atlasOpen) this.renderAtlasList();
    });
    bottomDock.append(this.atlasBtn);

    for (const target of QUICK_TARGETS) {
      const btn = el('button', 'hud-btn', target.label);
      btn.addEventListener('click', () => callbacks.onSelectTarget(target.id));
      this.targetButtons.set(target.id, btn);
      bottomDock.append(btn);
    }

    const sep = el('span', 'hud-sep');
    bottomDock.append(sep);

    this.viewBtn = el('button', 'hud-btn', 'Orbit');
    this.viewBtn.title = 'Cycle View Mode: Orbit / Horizon / Free (L)';
    this.viewBtn.addEventListener('click', () => callbacks.onCycleViewMode());

    this.gearBtn = el('button', 'hud-btn', '1×');
    this.gearBtn.title = 'Flight Speed Gear (1 / 2 / 3)';
    this.gearBtn.addEventListener('click', () => callbacks.onCycleFlightGear());

    this.satsBtn = el('button', 'hud-btn active', 'Sats');
    this.satsBtn.title = 'Toggle live orbital traffic';
    this.satsBtn.addEventListener('click', () => callbacks.onToggleSatellites());

    this.orbitsBtn = el('button', 'hud-btn active', 'Orbits');
    this.orbitsBtn.title = 'Toggle orbital guide lines';
    this.orbitsBtn.addEventListener('click', () => callbacks.onToggleOrbits());

    const sep2 = el('span', 'hud-sep');

    this.presetBtn = el('button', 'hud-btn hud-btn-preset', 'ASCII RPG');
    this.presetBtn.title = 'Cycle visual preset';
    this.presetBtn.addEventListener('click', () => callbacks.onCyclePreset());

    const asciiWrap = el('label', 'hud-slider-wrap');
    const asciiTag = el('span', 'hud-slider-tag', 'ASCII');
    this.asciiSlider = document.createElement('input');
    this.asciiSlider.type = 'range';
    this.asciiSlider.min = '0';
    this.asciiSlider.max = '100';
    this.asciiSlider.step = '1';
    this.asciiSlider.value = '72';
    this.asciiSlider.className = 'hud-slider';
    this.asciiSlider.ariaLabel = 'ASCII intensity';
    this.asciiSlider.addEventListener('input', () => {
      const pct = Number(this.asciiSlider.value);
      this.asciiValueLabel.textContent = `${pct}%`;
      callbacks.onAsciiIntensityChange(pct / 100);
    });
    this.asciiValueLabel = el('span', 'hud-slider-val', '72%');
    asciiWrap.append(asciiTag, this.asciiSlider, this.asciiValueLabel);

    const resetBtn = el('button', 'hud-btn', 'Reset');
    resetBtn.title = 'Reset camera to Earth (R)';
    resetBtn.addEventListener('click', () => callbacks.onResetCamera());

    const hideBtn = el('button', 'hud-btn', 'Hide');
    hideBtn.title = 'Hide HUD (H)';
    hideBtn.addEventListener('click', () => callbacks.onToggleHud());

    bottomDock.append(
      this.viewBtn,
      this.gearBtn,
      this.satsBtn,
      this.orbitsBtn,
      sep2,
      this.presetBtn,
      asciiWrap,
      resetBtn,
      hideBtn,
    );

    this.hiddenHint = el('button', 'hud-restore-btn', 'HUD (H)');
    this.hiddenHint.hidden = true;
    this.hiddenHint.addEventListener('click', () => callbacks.onToggleHud());

    this.shell.append(topLeftStack, topRight, this.atlasPanel, bottomDock);
    this.root.append(this.shell, this.hiddenHint);
  }

  public setAtlasEntries(entries: AtlasEntry[]): void {
    this.atlasEntries = entries;
    if (this.atlasOpen) this.renderAtlasList();
  }

  public update(snapshot: HudSnapshot): void {
    this.currentFocusId = snapshot.focusId;
    this.planeBadge.textContent = snapshot.scalePlane.toUpperCase();
    this.targetLabel.textContent = snapshot.focusName;
    if (
      snapshot.velocityKms !== undefined &&
      snapshot.velocityKms !== null &&
      Number.isFinite(snapshot.velocityKms)
    ) {
      this.altLabel.textContent = `${formatDistance(snapshot.altitudeKm)} · ${snapshot.velocityKms.toFixed(2)} km/s`;
    } else {
      this.altLabel.textContent = formatDistance(snapshot.altitudeKm);
    }
    this.modeBadge.textContent = VIEW_LABELS[snapshot.viewMode].toUpperCase();
    this.rimBadge.hidden = !snapshot.nearBoundary;

    this.viewBtn.textContent = VIEW_LABELS[snapshot.viewMode];
    this.gearBtn.textContent = GEAR_LABELS[snapshot.flightGear];
    this.satsBtn.classList.toggle('active', snapshot.showSatellites);
    this.orbitsBtn.classList.toggle('active', snapshot.showOrbits);

    this.clockLabel.textContent = formatUtcShort(snapshot.simDate);
    this.speedLabel.textContent = snapshot.paused ? 'PAUSED' : snapshot.timeScaleLabel;
    this.pauseBtn.textContent = snapshot.paused ? '▶' : '⏸';

    for (const [id, btn] of this.targetButtons) {
      btn.classList.toggle('active', id === snapshot.focusId);
    }

    const satTag =
      snapshot.satCount > 0 ? `${snapshot.satCount} ${snapshot.satSource}` : snapshot.issStatus;
    this.statusChip.textContent = `SAT ${satTag} · NEO ${snapshot.neoCount}`;
    this.presetBtn.textContent = PRESET_LABELS[snapshot.visualPreset];
    const pct = Math.round(snapshot.asciiIntensity * 100);
    if (document.activeElement !== this.asciiSlider) {
      this.asciiSlider.value = String(pct);
    }
    this.asciiValueLabel.textContent = `${pct}%`;
  }

  public setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.shell.hidden = hidden;
    this.hiddenHint.hidden = !hidden;
  }

  public isHidden(): boolean {
    return this.hidden;
  }

  public showWebGLFallback(): void {
    this.root.textContent = '';
    const fallback = el('div', 'hud-fallback');
    fallback.append(
      el('h1', undefined, 'Sky Radar'),
      el(
        'p',
        undefined,
        'WebGL is unavailable in this browser context. Please enable hardware acceleration to view the 3D observatory.',
      ),
    );
    this.root.append(fallback);
  }

  private renderAtlasList(): void {
    this.atlasList.textContent = '';
    const q = this.searchQuery;
    const filtered = q
      ? this.atlasEntries.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            (item.subtitle?.toLowerCase().includes(q) ?? false) ||
            item.kind.toLowerCase().includes(q),
        )
      : this.atlasEntries.filter((item) => tabForKind(item.kind) === this.activeTab);
    if (filtered.length === 0) {
      this.atlasList.append(el('span', 'hud-atlas-empty', 'No matching worlds in the Atlas.'));
      return;
    }

    for (const entry of filtered) {
      const btn = el('button', 'hud-atlas-item');
      btn.classList.toggle('active', entry.id === this.currentFocusId);
      const name = el('span', 'hud-atlas-name', entry.name);
      const kind = el('span', 'hud-atlas-kind', entry.subtitle ?? entry.kind.toUpperCase());
      btn.append(name, kind);
      btn.addEventListener('click', () => {
        this.callbacks.onSelectTarget(entry.id);
        this.atlasOpen = false;
        this.atlasPanel.hidden = true;
        this.atlasBtn.classList.remove('active');
      });
      this.atlasList.append(btn);
    }
  }
}
