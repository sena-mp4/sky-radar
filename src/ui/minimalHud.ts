/**
 * Minimal dark translucent HUD occupying <10% of the viewport.
 * Built strictly with DOM createElement + textContent (zero innerHTML).
 */

import type { CameraControlMode } from '../core/cameraRig';
import type { VisualPreset } from '../core/preferences';
import type { ScalePlane } from '../core/universeScale';
import { formatDistance } from '../core/universeScale';

export interface HudSnapshot {
  scalePlane: ScalePlane;
  focusId: string;
  focusName: string;
  altitudeKm: number;
  cameraMode: CameraControlMode;
  simDate: Date;
  timeScaleLabel: string;
  paused: boolean;
  issStatus: string;
  neoCount: number;
  visualPreset: VisualPreset;
  asciiIntensity: number;
}

export interface HudCallbacks {
  onSelectTarget: (targetId: string) => void;
  onTogglePause: () => void;
  onStepSpeed: (direction: -1 | 1) => void;
  onJumpLive: () => void;
  onToggleCameraMode: () => void;
  onResetCamera: () => void;
  onToggleHud: () => void;
  onCyclePreset: () => void;
  onAsciiIntensityChange: (value: number) => void;
}

const QUICK_TARGETS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'sgr-a', label: 'Sgr A*' },
  { id: 'orion-nebula', label: 'Orion' },
  { id: 'sun', label: 'Sun' },
  { id: 'earth', label: 'Earth' },
  { id: 'mars', label: 'Mars' },
  { id: 'jupiter', label: 'Jupiter' },
  { id: 'saturn', label: 'Saturn' },
];

const PRESET_LABELS: Record<VisualPreset, string> = {
  'dark-ascii-rpg': 'ASCII RPG',
  'tactical-radar': 'Tactical',
  'subtle-glyphs': 'Subtle',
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

export class MinimalHud {
  private readonly root: HTMLElement;
  private readonly shell: HTMLElement;
  private readonly planeBadge: HTMLElement;
  private readonly targetLabel: HTMLElement;
  private readonly altLabel: HTMLElement;
  private readonly modeBadge: HTMLElement;
  private readonly clockLabel: HTMLElement;
  private readonly speedLabel: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly targetButtons = new Map<string, HTMLButtonElement>();
  private readonly modeBtn: HTMLButtonElement;
  private readonly presetBtn: HTMLButtonElement;
  private readonly asciiSlider: HTMLInputElement;
  private readonly asciiValueLabel: HTMLElement;
  private readonly statusChip: HTMLElement;
  private readonly hiddenHint: HTMLButtonElement;

  private hidden = false;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.root.textContent = '';

    this.shell = el('div', 'hud-shell');

    // Top-left telemetry pill
    const topLeft = el('div', 'hud-pill hud-top-left');
    this.planeBadge = el('span', 'hud-plane', 'PLANET');
    this.targetLabel = el('span', 'hud-target', 'Earth');
    this.altLabel = el('span', 'hud-metric', '—');
    this.modeBadge = el('span', 'hud-tag', 'ORBIT');
    topLeft.append(this.planeBadge, this.targetLabel, this.altLabel, this.modeBadge);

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

    // Bottom-center quick-jump & controls dock
    const bottomDock = el('div', 'hud-pill hud-bottom-dock');
    for (const target of QUICK_TARGETS) {
      const btn = el('button', 'hud-btn', target.label);
      btn.addEventListener('click', () => callbacks.onSelectTarget(target.id));
      this.targetButtons.set(target.id, btn);
      bottomDock.append(btn);
    }

    const sep = el('span', 'hud-sep');
    bottomDock.append(sep);

    this.modeBtn = el('button', 'hud-btn', 'Orbit (L)');
    this.modeBtn.title = 'Toggle Orbit / Free Flight (L)';
    this.modeBtn.addEventListener('click', () => callbacks.onToggleCameraMode());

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

    const resetBtn = el('button', 'hud-btn', 'Reset (R)');
    resetBtn.title = 'Reset camera to Earth (R)';
    resetBtn.addEventListener('click', () => callbacks.onResetCamera());

    const hideBtn = el('button', 'hud-btn', 'Hide (H)');
    hideBtn.title = 'Hide HUD (H)';
    hideBtn.addEventListener('click', () => callbacks.onToggleHud());

    bottomDock.append(this.modeBtn, sep2, this.presetBtn, asciiWrap, resetBtn, hideBtn);

    // Subtle bottom-left micro-status & control hint
    const bottomLeft = el('div', 'hud-micro-hint');
    this.statusChip = el('span', 'hud-status', 'ISS idle · NEO 0');
    const hint = el(
      'span',
      'hud-hint-text',
      'Drag orbit · Shift/Right-drag tilt · Wheel zoom · Dbl-click fly · WASD+QE free',
    );
    bottomLeft.append(this.statusChip, hint);

    // Restore pill shown when HUD is hidden
    this.hiddenHint = el('button', 'hud-restore-btn', 'HUD (H)');
    this.hiddenHint.hidden = true;
    this.hiddenHint.addEventListener('click', () => callbacks.onToggleHud());

    this.shell.append(topLeft, topRight, bottomDock, bottomLeft);
    this.root.append(this.shell, this.hiddenHint);
  }

  public update(snapshot: HudSnapshot): void {
    this.planeBadge.textContent = snapshot.scalePlane.toUpperCase();
    this.targetLabel.textContent = snapshot.focusName;
    this.altLabel.textContent = formatDistance(snapshot.altitudeKm);
    this.modeBadge.textContent = snapshot.cameraMode === 'free' ? 'FREE' : 'ORBIT';
    this.modeBtn.textContent = snapshot.cameraMode === 'free' ? 'Free (L)' : 'Orbit (L)';

    this.clockLabel.textContent = formatUtcShort(snapshot.simDate);
    this.speedLabel.textContent = snapshot.paused ? 'PAUSED' : snapshot.timeScaleLabel;
    this.pauseBtn.textContent = snapshot.paused ? '▶' : '⏸';

    for (const [id, btn] of this.targetButtons) {
      btn.classList.toggle('active', id === snapshot.focusId);
    }

    this.statusChip.textContent = `ISS ${snapshot.issStatus} · NEO ${snapshot.neoCount}`;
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
      el('p', undefined, 'WebGL is unavailable in this browser context. Please enable hardware acceleration to view the 3D observatory.'),
    );
    this.root.append(fallback);
  }
}
