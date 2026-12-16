import {
  AsteroidRealtimePosition,
  formatLightTime,
} from '../astronomy/asteroidMath';
import { FlightCameraState } from '../astronomy/flightMath';
import { CameraMode } from '../astronomy/globeMath';
import { HitTarget } from '../astronomy/projection';
import { SatelliteLookAngles } from '../astronomy/satelliteMath';
import { azimuthToCardinal, ObserverLocation } from '../astronomy/skyMath';
import { PRESET_CITIES } from '../config/constants';
import { OrbitCameraState, SurfaceCameraState } from '../renderer/globeRenderer';
import { AsteroidsFeed, IssFeedState } from '../services/spaceFeeds';

export type ActiveDrawer = 'none' | 'location' | 'iss' | 'asteroids';

export interface HudCallbacks {
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleConstellations: () => void;
  onToggleGrid: () => void;
  onToggleLabels: () => void;
  onToggleAsteroidsLayer: () => void;
  onToggleSpaceFx: () => void;
  onToggleCockpit: () => void;
  onToggleTheme: () => void;
  onToggleFreeFlight: () => void;
  onThrustHold: (forwardDir: number) => void;
  onApproachTarget: (target: HitTarget) => void;
  onFocusAsteroid: (asteroidId: string) => void;
  onInspectFromSurface: (target: HitTarget) => void;
  onSlewOrbitToTarget: (target: HitTarget) => void;
  onResetView: () => void;
  onTimeOffsetHours: (hoursDelta: number) => void;
  onSetSliderHours: (hoursFromBase: number) => void;
  onResetNow: () => void;
  onSelectLocation: (loc: ObserverLocation) => void;
  onRequestGeolocation: () => void;
  onRefreshIss: () => void;
  onCloseInfo: () => void;
  onToggleDrawer: (drawer: Exclude<ActiveDrawer, 'none'>) => void;
  onCloseDrawer: () => void;
}

export interface HudState {
  date: Date;
  isLive: boolean;
  sliderHours: number;
  location: ObserverLocation;
  geoStatus: string | null;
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
  theme: 'dark' | 'light';
  selectedTarget: HitTarget | null;
  activeDrawer: ActiveDrawer;
  issFeed: IssFeedState;
  issLook: SatelliteLookAngles | null;
  asteroids: AsteroidsFeed;
  asteroidPositions: AsteroidRealtimePosition[];
}

const ICONS = {
  radar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5" stroke-opacity="0.6"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><rect x="15.5" y="6.5" width="2.5" height="2.5" fill="currentColor" stroke="none"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.2" ry="9"/><path d="M3.5 9.5h17M3.5 14.5h17"/></svg>`,
  horizon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M2 17h20"/><path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M12 4v3"/><rect x="10.8" y="8" width="2.4" height="2.4" fill="currentColor" stroke="none"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M12 21l-5.5-7a6.5 6.5 0 1 1 11 0L12 21Z"/><circle cx="12" cy="10" r="2"/></svg>`,
  constellations: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><circle cx="6" cy="7" r="1.4" fill="currentColor"/><circle cx="17" cy="6" r="1.4" fill="currentColor"/><circle cx="13" cy="13" r="1.4" fill="currentColor"/><circle cx="7" cy="18" r="1.4" fill="currentColor"/><circle cx="18" cy="17" r="1.4" fill="currentColor"/><path d="M6 7l11-1-4 7-6 5m6-5 5 4"/></svg>`,
  grid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true"><rect x="3" y="3" width="18" height="18"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M4 7V4h16v3M12 4v16M8.5 20h7"/></svg>`,
  iss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M3 12h18M7 6v12M17 6v12M4.5 8.5v7M19.5 8.5v7"/><rect x="10" y="10" width="4" height="4" fill="currentColor" stroke="none"/></svg>`,
  asteroid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M14.5 4.5 19 9l-2 7-7 3.5-5-4.5 2-7.5 7.5-3Z"/><circle cx="10.5" cy="10.5" r="1.2"/><circle cx="14.2" cy="14" r="0.9"/></svg>`,
  fx: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/><circle cx="12" cy="12" r="2"/></svg>`,
  cockpit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M3 18L7 5h10l4 13H3Z"/><path d="M9 5l-2 13M15 5l2 13"/></svg>`,
  theme: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>`,
  center: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4"/><circle cx="12" cy="12" r="2.5"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.4L4 8m0-4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16m0 4v-4h-4"/></svg>`,
  reticle: `<svg class="reticle-svg" viewBox="0 0 80 80" width="80" height="80" fill="none" aria-hidden="true">
    <path class="reticle-brackets" d="M14 24V14H24M56 14H66V24M66 56V66H56M24 66H14V56" stroke-width="1.6"/>
    <circle class="reticle-ring" cx="40" cy="40" r="21" stroke-width="1.1" stroke-dasharray="11 7"/>
    <path class="reticle-ticks" d="M40 9V16M40 64V71M9 40H16M64 40H71" stroke-width="1.3"/>
    <path class="reticle-lead" d="M55 25L64 16H78" stroke-width="1"/>
  </svg>`,
};

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function createMetricTile(label: string, value: string, span2 = false): HTMLElement {
  const tile = createEl('div', span2 ? 'metric-tile span-2' : 'metric-tile');
  tile.append(createEl('span', 'metric-label', label), createEl('strong', 'metric-value', value));
  return tile;
}

function formatCoordLat(lat: number): string {
  const hemi = lat >= 0 ? 'N' : 'S';
  return `${Math.abs(lat).toFixed(2)}°${hemi}`;
}

function formatCoordLon(lon: number): string {
  const hemi = lon >= 0 ? 'L' : 'O';
  return `${Math.abs(lon).toFixed(2)}°${hemi}`;
}

function formatDeltaOffset(date: Date, isLive: boolean): string {
  if (isLive) return 'T+00:00';
  const diffMin = Math.round((date.getTime() - Date.now()) / 60_000);
  const sign = diffMin >= 0 ? '+' : '-';
  const abs = Math.abs(diffMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `T${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatPitchLadder(): string {
  const ticks = [60, 45, 30, 15, 0, -15, -30, -45, -60];
  return ticks
    .map(
      (deg) =>
        `<div class="pitch-tick ${deg === 0 ? 'major' : ''}"><span>${deg > 0 ? `+${deg}` : deg}</span><i></i></div>`,
    )
    .join('');
}

export class SkyHud {
  private root: HTMLElement;
  private callbacks: HudCallbacks;

  private elSpaceFxLayer!: HTMLElement;
  private elTransitionBanner!: HTMLElement;
  private elSpacecraftHud!: HTMLElement;
  private elSurfaceCockpitHud!: HTMLElement;
  private elFlightBoresight!: HTMLElement;
  private elFlightHint!: HTMLElement;
  private elFlightToggleBtn!: HTMLButtonElement;
  private elThrustFwdBtn!: HTMLButtonElement;
  private elThrustRevBtn!: HTMLButtonElement;
  private elBusTrk!: HTMLElement;

  private elElPointer!: HTMLElement;
  private elGaugeElVal!: HTMLElement;
  private elGaugeZoomVal!: HTMLElement;
  private elGaugeSkyVal!: HTMLElement;
  private elSurfaceTrk!: HTMLElement;

  private elReticle!: HTMLElement;
  private elReticleName!: HTMLElement;
  private elReticleMeta!: HTMLElement;

  private elLocationBtn!: HTMLButtonElement;
  private elLocationLabel!: HTMLElement;
  private elLocationCoords!: HTMLElement;
  private elTopClock!: HTMLElement;
  private elTopDate!: HTMLElement;
  private elTopLiveLed!: HTMLElement;

  private elTapeMode!: HTMLElement;
  private elTapeCell1!: HTMLElement;
  private elTapeCell2!: HTMLElement;
  private elTapeStatus!: HTMLElement;

  private elModeOrbitBtn!: HTMLButtonElement;
  private elModeSurfaceBtn!: HTMLButtonElement;
  private elConstBtn!: HTMLButtonElement;
  private elGridBtn!: HTMLButtonElement;
  private elLabelsBtn!: HTMLButtonElement;
  private elAstBtn!: HTMLButtonElement;
  private elAstBadge!: HTMLElement;
  private elIssBtn!: HTMLButtonElement;
  private elIssDot!: HTMLElement;
  private elFxBtn!: HTMLButtonElement;
  private elCockpitBtn!: HTMLButtonElement;
  private elThemeBtn!: HTMLButtonElement;
  private elThemeLabel!: HTMLElement;

  private elLocationDrawer!: HTMLElement;
  private elGeoStatus!: HTMLElement;
  private elIssDrawer!: HTMLElement;
  private elIssContent!: HTMLElement;
  private elAsteroidsDrawer!: HTMLElement;
  private elAsteroidsContent!: HTMLElement;
  private elInfoCard!: HTMLElement;

  private elTimeDisplay!: HTMLElement;
  private elTimeOffset!: HTMLElement;
  private elLiveBadge!: HTMLElement;
  private elLiveBadgeText!: HTMLElement;
  private elSlider!: HTMLInputElement;

  private lastAstSignature = '';
  private astLiveNodes = new Map<string, { distEl: HTMLElement; altEl: HTMLElement }>();
  private lastCameraMode: CameraMode = 'orbit';
  private transitionTimer: number | null = null;

  private fxEnabled = true;
  private meteorTimer: number | null = null;
  private supernovaTimer: number | null = null;
  private reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
    this.startSpaceFxLoop();
  }

  private buildDom(): void {
    const pitchMarkup = formatPitchLadder();
    this.root.innerHTML = `
      <div class="space-fx-layer" id="space-fx-layer" aria-hidden="true"></div>

      <div class="cockpit-transition hidden" id="cockpit-transition" aria-hidden="true"></div>

      <div class="spacecraft-hud" id="spacecraft-hud" aria-hidden="true">
        <div class="cockpit-corner tl"></div>
        <div class="cockpit-corner tr"></div>
        <div class="flight-boresight hidden" id="flight-boresight">
          <svg viewBox="0 0 64 64" width="64" height="64" fill="none" aria-hidden="true">
            <path d="M22 32H10M54 32H42M32 22V14M32 50V42" stroke="currentColor" stroke-width="1.2"/>
            <path d="M26 26L32 30L38 26" stroke="#E85A24" stroke-width="1.3"/>
            <circle cx="32" cy="32" r="1.5" fill="#1FC8D4"/>
          </svg>
        </div>
        <div class="cockpit-corner bl">
          <span class="bus-readout" id="flight-hint">WASD VOAR · Q/E ALT · SHIFT BOOST · R ÓRBITA</span>
        </div>
        <div class="cockpit-corner br flight-controls-bar">
          <button type="button" class="cockpit-mini-btn" id="btn-thrust-fwd" title="Impulsionar para frente (W)">▲ IMPULSO</button>
          <button type="button" class="cockpit-mini-btn" id="btn-thrust-rev" title="Impulsionar para trás (S)">▼ RÉ</button>
          <button type="button" class="cockpit-mini-btn" id="btn-toggle-flight" title="Alternar Voo Livre WASD / Órbita Fixa">VOO LIVRE</button>
          <span class="bus-readout" id="bus-trk">TRK: STANDBY</span>
        </div>
        <div class="pitch-ladder left">${pitchMarkup}</div>
        <div class="pitch-ladder right">${pitchMarkup}</div>
      </div>

      <div class="surface-cockpit-hud hidden" id="surface-cockpit-hud" aria-hidden="true">
        <svg class="canopy-top-svg" viewBox="0 0 1440 160" preserveAspectRatio="none" aria-hidden="true">
          <polygon class="canopy-plate" points="0,0 290,0 135,140 0,140" stroke-width="1.5"/>
          <line class="canopy-accent-cyan" x1="275" y1="0" x2="122" y2="140" stroke-width="1"/>
          <polygon class="canopy-plate" points="1440,0 1150,0 1305,140 1440,140" stroke-width="1.5"/>
          <line class="canopy-accent-cyan" x1="1165" y1="0" x2="1318" y2="140" stroke-width="1"/>
        </svg>

        <svg class="canopy-bottom-svg" viewBox="0 0 1440 150" preserveAspectRatio="none" aria-hidden="true">
          <polygon class="canopy-plate" points="0,150 0,38 220,104 385,150" stroke-width="1.5"/>
          <line class="canopy-accent-orange" x1="14" y1="54" x2="215" y2="112" stroke-width="1.5"/>
          <polygon class="canopy-plate" points="1440,150 1440,38 1220,104 1055,150" stroke-width="1.5"/>
          <line class="canopy-accent-cyan" x1="1426" y1="54" x2="1225" y2="112" stroke-width="1.5"/>
        </svg>

        <div class="cockpit-gauge left">
          <span class="gauge-title">ELEV</span>
          <div class="el-scale">
            <span class="el-mark">+90°</span>
            <span class="el-mark">+45°</span>
            <span class="el-mark">00°</span>
            <div class="el-pointer" id="surface-el-pointer"></div>
          </div>
          <span class="gauge-value" id="gauge-el-val">+26°</span>
        </div>

        <div class="cockpit-gauge right">
          <span class="gauge-title">ÓPTICA</span>
          <span class="gauge-value" id="gauge-zoom-val">1.0×</span>
          <span class="gauge-sub" id="gauge-sky-val">NOITE</span>
        </div>

        <div class="cockpit-wing left">
          <span class="bus-readout">LANDER-01 // COCKPIT SUPERFÍCIE · ESTAB: ATIVA</span>
        </div>
        <div class="cockpit-wing right">
          <span class="bus-readout" id="surface-trk">ALVO: VARREDURA</span>
        </div>
      </div>

      <div class="target-reticle hidden" id="target-reticle" aria-hidden="true">
        ${ICONS.reticle}
        <div class="reticle-tag">
          <span class="reticle-name" id="reticle-name">TARGET</span>
          <span class="reticle-meta" id="reticle-meta">ALT -- / AZ --</span>
        </div>
      </div>

      <header class="hud-top">
        <div class="hud-panel hud-brand-cluster">
          <div class="arc-stripe" aria-hidden="true">
            <span class="arc-c"></span><span class="arc-a"></span><span class="arc-o"></span>
          </div>
          <div class="brand-header-row">
            <div class="brand-id">
              <span class="brand-mark">${ICONS.radar}</span>
              <span class="brand-name">SKY RADAR</span>
              <span class="sys-code">SYS-03</span>
            </div>
            <div class="header-clock-box">
              <span class="status-led" id="top-live-led"></span>
              <time class="top-clock" id="top-clock">--:--:--</time>
              <span class="top-date" id="top-date">--/--</span>
            </div>
          </div>
          <button type="button" class="location-trigger" id="btn-location" aria-label="Selecionar localização">
            <span class="btn-icon">${ICONS.pin}</span>
            <span class="location-text" id="location-label">Teresina, PI</span>
            <span class="location-coords" id="location-coords">05.09°S / 42.80°O</span>
          </button>
        </div>

        <div class="hud-panel flight-tape" aria-label="Telemetria de atitude da câmera">
          <span class="tape-mode" id="tape-mode">ORB-DECK</span>
          <span class="tape-sep" aria-hidden="true"></span>
          <span class="tape-cell" id="tape-cell-1">SUB 05.09°S 42.80°O</span>
          <span class="tape-sep" aria-hidden="true"></span>
          <span class="tape-cell" id="tape-cell-2">ALT 12.100 KM</span>
          <span class="tape-sep" aria-hidden="true"></span>
          <span class="tape-status" id="tape-status">TRK: STBY</span>
        </div>

        <div class="hud-top-right">
          <div class="hud-panel mode-switcher" role="group" aria-label="Modo de visualização">
            <button type="button" class="mode-btn" id="btn-mode-orbit" aria-label="Modo Órbita" title="Modo Órbita — Nave Espacial 3D WASD (V)">
              <span class="btn-icon">${ICONS.globe}</span>
              <span class="mode-label">ÓRBITA</span>
            </button>
            <button type="button" class="mode-btn" id="btn-mode-surface" aria-label="Modo Superfície" title="Modo Superfície — Cockpit & Céu 360° (V)">
              <span class="btn-icon">${ICONS.horizon}</span>
              <span class="mode-label">SUPERFÍCIE</span>
            </button>
          </div>

          <nav class="hud-panel tac-toolbar" aria-label="Ferramentas do céu">
            <button type="button" class="tac-btn" id="btn-constellations" aria-label="Alternar constelações" title="Constelações (C)">
              <span class="btn-icon">${ICONS.constellations}</span>
              <span class="btn-label">CONSTEL.</span>
            </button>
            <button type="button" class="tac-btn" id="btn-grid" aria-label="Alternar grade de coordenadas" title="Grade (G)">
              <span class="btn-icon">${ICONS.grid}</span>
              <span class="btn-label">GRADE</span>
            </button>
            <button type="button" class="tac-btn" id="btn-labels" aria-label="Alternar nomes" title="Nomes (L)">
              <span class="btn-icon">${ICONS.tag}</span>
              <span class="btn-label">NOMES</span>
            </button>
            <button type="button" class="tac-btn" id="btn-asteroids" aria-label="Painel de asteroides reais" title="Asteroides reais NASA/JPL (N para camada 3D)">
              <span class="btn-icon">${ICONS.asteroid}</span>
              <span class="btn-label">NEOS</span>
              <span class="count-chip" id="ast-badge">0</span>
            </button>
            <button type="button" class="tac-btn" id="btn-iss" aria-label="Painel da Estação Espacial" title="ISS ao vivo">
              <span class="btn-icon">${ICONS.iss}</span>
              <span class="btn-label">ISS</span>
              <span class="status-dot" id="iss-dot"></span>
            </button>
            <button type="button" class="tac-btn" id="btn-fx" aria-label="Alternar efeitos espaciais" title="Estrelas cadentes & supernovas (X)">
              <span class="btn-icon">${ICONS.fx}</span>
              <span class="btn-label">FX</span>
            </button>
            <button type="button" class="tac-btn hidden" id="btn-cockpit" aria-label="Alternar cabine da nave" title="Cabine da nave (H)">
              <span class="btn-icon">${ICONS.cockpit}</span>
              <span class="btn-label">CABINE</span>
            </button>
            <button type="button" class="tac-btn" id="btn-theme" aria-label="Alternar tema claro e escuro" title="Alternar tema Claro/Escuro (T)">
              <span class="btn-icon">${ICONS.theme}</span>
              <span class="btn-label" id="theme-label">CLARO</span>
            </button>
            <button type="button" class="tac-btn icon-only" id="btn-reset-view" aria-label="Centralizar visualização" title="Centralizar / Órbita padrão (R)">
              <span class="btn-icon">${ICONS.center}</span>
            </button>
          </nav>
        </div>
      </header>

      <section class="hud-panel drawer-panel hidden" id="drawer-location" aria-label="Local do Observador">
        <div class="arc-stripe" aria-hidden="true">
          <span class="arc-c"></span><span class="arc-a"></span><span class="arc-o"></span>
        </div>
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">NAV-POS // OBSERVADOR</span>
            <h2 class="sheet-title">LOCALIZAÇÃO</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
        </div>
        <button type="button" class="action-btn accent full-width" id="btn-geolocate">
          <span class="btn-icon">${ICONS.pin}</span>
          <span>USAR MINHA LOCALIZAÇÃO (LOCAL)</span>
        </button>
        <p class="privacy-note">Processada estritamente em memória local, sem envio a servidores.</p>
        <p class="geo-status hidden" id="geo-status"></p>
        <div class="preset-grid" id="preset-grid"></div>
        <form class="manual-coords" id="manual-coords-form">
          <label class="field-box">
            <span>LAT</span>
            <input type="number" step="0.01" min="-90" max="90" id="input-lat" required />
          </label>
          <label class="field-box">
            <span>LON</span>
            <input type="number" step="0.01" min="-180" max="180" id="input-lon" required />
          </label>
          <button type="submit" class="action-btn">APLICAR</button>
        </form>
      </section>

      <section class="hud-panel drawer-panel hidden" id="drawer-iss" aria-label="Telemetria da Estação Espacial">
        <div class="arc-stripe" aria-hidden="true">
          <span class="arc-c"></span><span class="arc-a"></span><span class="arc-o"></span>
        </div>
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">LEO-TRK // AO VIVO</span>
            <h2 class="sheet-title">ESTAÇÃO ESPACIAL (ISS)</h2>
          </div>
          <div class="sheet-header-actions">
            <button type="button" class="icon-close" id="btn-refresh-iss" aria-label="Atualizar telemetria ISS" title="Atualizar agora">${ICONS.refresh}</button>
            <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
          </div>
        </div>
        <div id="iss-content"></div>
      </section>

      <section class="hud-panel drawer-panel drawer-tall hidden" id="drawer-asteroids" aria-label="Asteroides Próximos da Terra">
        <div class="arc-stripe" aria-hidden="true">
          <span class="arc-c"></span><span class="arc-a"></span><span class="arc-o"></span>
        </div>
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">NASA / JPL CNEOS · TEMPO REAL</span>
            <h2 class="sheet-title">ASTEROIDES REAIS (NEOS)</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
        </div>
        <div class="asteroids-body" id="asteroids-content"></div>
      </section>

      <aside class="hud-panel info-card hidden" id="info-card" aria-label="Ficha técnica do astro"></aside>

      <footer class="hud-bottom">
        <div class="hud-panel time-dock">
          <div class="arc-stripe" aria-hidden="true">
            <span class="arc-c"></span><span class="arc-a"></span><span class="arc-o"></span>
          </div>
          <div class="time-row-top">
            <div class="time-status">
              <span class="live-badge" id="live-badge">
                <span class="live-pulse"></span>
                <span id="live-badge-text">AO VIVO</span>
              </span>
              <span class="time-offset-chip" id="time-offset">T+00:00</span>
              <time class="time-display" id="time-display"></time>
            </div>
            <button type="button" class="action-btn small primary" id="btn-now">AGORA</button>
          </div>
          <div class="time-row-controls">
            <button type="button" class="step-btn" data-delta="-24">-1D</button>
            <button type="button" class="step-btn" data-delta="-1">-1H</button>
            <div class="graduated-slider-wrap">
              <input type="range" id="time-slider" min="-12" max="12" step="0.25" value="0" aria-label="Ajustar horas" />
              <div class="slider-ruler" aria-hidden="true">
                <span class="tick major"><i>-12H</i></span>
                <span class="tick"></span>
                <span class="tick major"><i>-6H</i></span>
                <span class="tick"></span>
                <span class="tick major center"><i>0H</i></span>
                <span class="tick"></span>
                <span class="tick major"><i>+6H</i></span>
                <span class="tick"></span>
                <span class="tick major"><i>+12H</i></span>
              </div>
            </div>
            <button type="button" class="step-btn" data-delta="1">+1H</button>
            <button type="button" class="step-btn" data-delta="24">+1D</button>
          </div>
        </div>
        <p class="credits-line">
          Three.js (MIT) · astronomy-engine (MIT) · Catálogo estelar (CC BY-SA 4.0) · Natural Earth (domínio público) · NASA/JPL CNEOS (projeto independente) · Localização 100% local
        </p>
      </footer>
    `;

    this.elSpaceFxLayer = this.root.querySelector('#space-fx-layer')!;
    this.elTransitionBanner = this.root.querySelector('#cockpit-transition')!;
    this.elSpacecraftHud = this.root.querySelector('#spacecraft-hud')!;
    this.elSurfaceCockpitHud = this.root.querySelector('#surface-cockpit-hud')!;
    this.elFlightBoresight = this.root.querySelector('#flight-boresight')!;
    this.elFlightHint = this.root.querySelector('#flight-hint')!;
    this.elFlightToggleBtn = this.root.querySelector('#btn-toggle-flight')!;
    this.elThrustFwdBtn = this.root.querySelector('#btn-thrust-fwd')!;
    this.elThrustRevBtn = this.root.querySelector('#btn-thrust-rev')!;
    this.elBusTrk = this.root.querySelector('#bus-trk')!;

    this.elElPointer = this.root.querySelector('#surface-el-pointer')!;
    this.elGaugeElVal = this.root.querySelector('#gauge-el-val')!;
    this.elGaugeZoomVal = this.root.querySelector('#gauge-zoom-val')!;
    this.elGaugeSkyVal = this.root.querySelector('#gauge-sky-val')!;
    this.elSurfaceTrk = this.root.querySelector('#surface-trk')!;

    this.elReticle = this.root.querySelector('#target-reticle')!;
    this.elReticleName = this.root.querySelector('#reticle-name')!;
    this.elReticleMeta = this.root.querySelector('#reticle-meta')!;

    this.elLocationBtn = this.root.querySelector('#btn-location')!;
    this.elLocationLabel = this.root.querySelector('#location-label')!;
    this.elLocationCoords = this.root.querySelector('#location-coords')!;
    this.elTopClock = this.root.querySelector('#top-clock')!;
    this.elTopDate = this.root.querySelector('#top-date')!;
    this.elTopLiveLed = this.root.querySelector('#top-live-led')!;

    this.elTapeMode = this.root.querySelector('#tape-mode')!;
    this.elTapeCell1 = this.root.querySelector('#tape-cell-1')!;
    this.elTapeCell2 = this.root.querySelector('#tape-cell-2')!;
    this.elTapeStatus = this.root.querySelector('#tape-status')!;

    this.elModeOrbitBtn = this.root.querySelector('#btn-mode-orbit')!;
    this.elModeSurfaceBtn = this.root.querySelector('#btn-mode-surface')!;
    this.elConstBtn = this.root.querySelector('#btn-constellations')!;
    this.elGridBtn = this.root.querySelector('#btn-grid')!;
    this.elLabelsBtn = this.root.querySelector('#btn-labels')!;
    this.elAstBtn = this.root.querySelector('#btn-asteroids')!;
    this.elAstBadge = this.root.querySelector('#ast-badge')!;
    this.elIssBtn = this.root.querySelector('#btn-iss')!;
    this.elIssDot = this.root.querySelector('#iss-dot')!;
    this.elFxBtn = this.root.querySelector('#btn-fx')!;
    this.elCockpitBtn = this.root.querySelector('#btn-cockpit')!;
    this.elThemeBtn = this.root.querySelector('#btn-theme')!;
    this.elThemeLabel = this.root.querySelector('#theme-label')!;

    this.elLocationDrawer = this.root.querySelector('#drawer-location')!;
    this.elGeoStatus = this.root.querySelector('#geo-status')!;
    this.elIssDrawer = this.root.querySelector('#drawer-iss')!;
    this.elIssContent = this.root.querySelector('#iss-content')!;
    this.elAsteroidsDrawer = this.root.querySelector('#drawer-asteroids')!;
    this.elAsteroidsContent = this.root.querySelector('#asteroids-content')!;
    this.elInfoCard = this.root.querySelector('#info-card')!;

    this.elTimeDisplay = this.root.querySelector('#time-display')!;
    this.elTimeOffset = this.root.querySelector('#time-offset')!;
    this.elLiveBadge = this.root.querySelector('#live-badge')!;
    this.elLiveBadgeText = this.root.querySelector('#live-badge-text')!;
    this.elSlider = this.root.querySelector('#time-slider')!;

    this.elLocationBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('location'));
    this.elIssBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('iss'));
    this.elAstBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('asteroids'));

    this.elModeOrbitBtn.addEventListener('click', () => this.callbacks.onSetCameraMode('orbit'));
    this.elModeSurfaceBtn.addEventListener('click', () => this.callbacks.onSetCameraMode('surface'));
    this.elConstBtn.addEventListener('click', () => this.callbacks.onToggleConstellations());
    this.elGridBtn.addEventListener('click', () => this.callbacks.onToggleGrid());
    this.elLabelsBtn.addEventListener('click', () => this.callbacks.onToggleLabels());
    this.elFxBtn.addEventListener('click', () => this.callbacks.onToggleSpaceFx());
    this.elCockpitBtn.addEventListener('click', () => this.callbacks.onToggleCockpit());
    this.elThemeBtn.addEventListener('click', () => this.callbacks.onToggleTheme());
    this.elFlightToggleBtn.addEventListener('click', () => this.callbacks.onToggleFreeFlight());

    const bindThrustHold = (btn: HTMLButtonElement, dir: number): void => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.callbacks.onThrustHold(dir);
      });
      const release = () => this.callbacks.onThrustHold(0);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };
    bindThrustHold(this.elThrustFwdBtn, 1);
    bindThrustHold(this.elThrustRevBtn, -1);

    this.root.querySelector('#btn-reset-view')!.addEventListener('click', () => this.callbacks.onResetView());
    this.root.querySelector('#btn-now')!.addEventListener('click', () => this.callbacks.onResetNow());
    this.root.querySelector('#btn-geolocate')!.addEventListener('click', () => this.callbacks.onRequestGeolocation());
    this.root.querySelector('#btn-refresh-iss')!.addEventListener('click', () => this.callbacks.onRefreshIss());

    this.root.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onCloseDrawer());
    });

    this.elSlider.addEventListener('input', () => {
      this.callbacks.onSetSliderHours(Number(this.elSlider.value));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.delta || '0');
        this.callbacks.onTimeOffsetHours(delta);
      });
    });

    const presetGrid = this.root.querySelector('#preset-grid')!;
    for (const city of PRESET_CITIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'city-chip';
      btn.textContent = city.name;
      btn.addEventListener('click', () => {
        this.callbacks.onSelectLocation({ ...city });
        this.callbacks.onCloseDrawer();
      });
      presetGrid.appendChild(btn);
    }

    const form = this.root.querySelector<HTMLFormElement>('#manual-coords-form')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const lat = Number((this.root.querySelector('#input-lat') as HTMLInputElement).value);
      const lon = Number((this.root.querySelector('#input-lon') as HTMLInputElement).value);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        this.callbacks.onSelectLocation({
          name: `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
          lat: Math.max(-90, Math.min(90, lat)),
          lon: Math.max(-180, Math.min(180, lon)),
          elevation: 0,
        });
        this.callbacks.onCloseDrawer();
      }
    });
  }

  private startSpaceFxLoop(): void {
    if (this.reducedMotion) return;

    const scheduleMeteor = (delayMs: number): void => {
      if (this.meteorTimer !== null) window.clearTimeout(this.meteorTimer);
      this.meteorTimer = window.setTimeout(() => {
        if (this.fxEnabled && !document.hidden) {
          this.spawnShootingStar();
        }
        scheduleMeteor(4200 + Math.random() * 3800);
      }, delayMs);
    };

    const scheduleSupernova = (delayMs: number): void => {
      if (this.supernovaTimer !== null) window.clearTimeout(this.supernovaTimer);
      this.supernovaTimer = window.setTimeout(() => {
        if (this.fxEnabled && !document.hidden) {
          this.spawnSupernova();
        }
        scheduleSupernova(13_000 + Math.random() * 9000);
      }, delayMs);
    };

    scheduleMeteor(1800);
    scheduleSupernova(3200);
  }

  private spawnShootingStar(): void {
    const meteor = createEl('div', 'fx-meteor');
    const fromRight = Math.random() > 0.5;
    const startX = fromRight ? 58 + Math.random() * 32 : 8 + Math.random() * 32;
    const startY = 8 + Math.random() * 36;
    const angle = fromRight ? 132 + Math.random() * 24 : 24 + Math.random() * 24;
    const dist = 160 + Math.random() * 140;

    meteor.style.left = `${startX.toFixed(1)}%`;
    meteor.style.top = `${startY.toFixed(1)}%`;
    meteor.style.setProperty('--fx-angle', `${angle.toFixed(1)}deg`);
    meteor.style.setProperty('--fx-dist', `${Math.round(dist)}px`);

    const remove = () => meteor.remove();
    meteor.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 1600);
    this.elSpaceFxLayer.appendChild(meteor);
  }

  private spawnSupernova(): void {
    const nova = createEl('div', 'fx-supernova');
    // Place away from center globe silhouette
    const leftSide = Math.random() > 0.5;
    const xPct = leftSide ? 8 + Math.random() * 18 : 74 + Math.random() * 18;
    const yPct = 16 + Math.random() * 62;
    nova.style.left = `${xPct.toFixed(1)}%`;
    nova.style.top = `${yPct.toFixed(1)}%`;
    nova.innerHTML = `<svg viewBox="0 0 64 64" width="64" height="64" fill="none" aria-hidden="true">
      <circle class="nova-ring" cx="32" cy="32" r="22" stroke="#1FC8D4" stroke-width="1.2"/>
      <path d="M32 6V58M6 32H58" stroke="#EAE6DC" stroke-width="1.2"/>
      <path d="M22 22L42 42M42 22L22 42" stroke="#E8B024" stroke-width="1"/>
      <circle cx="32" cy="32" r="3" fill="#EAE6DC"/>
    </svg>`;

    const remove = () => nova.remove();
    nova.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 3600);
    this.elSpaceFxLayer.appendChild(nova);
  }

  private triggerModeTransition(nextMode: CameraMode): void {
    if (this.reducedMotion) return;
    this.elTransitionBanner.textContent =
      nextMode === 'surface'
        ? 'REENTRADA ATMO // COCKPIT DE SUPERFÍCIE ONLINE'
        : 'ASCENSÃO ORBITAL // MODO NAVE ESPACIAL ATIVO';
    this.elTransitionBanner.classList.remove('hidden', 'active');
    void this.elTransitionBanner.offsetWidth;
    this.elTransitionBanner.classList.add('active');

    if (this.transitionTimer !== null) {
      window.clearTimeout(this.transitionTimer);
    }
    this.transitionTimer = window.setTimeout(() => {
      this.elTransitionBanner.classList.add('hidden');
      this.elTransitionBanner.classList.remove('active');
    }, 820);
  }

  /** Lightweight 1s DOM clock refresh without triggering 3D WebGL renders. */
  public updateClockOnly(date: Date, isLive: boolean): void {
    this.elTopClock.textContent = date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    this.elTopDate.textContent = date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    });
    this.elTopLiveLed.classList.toggle('live', isLive);

    this.elTimeDisplay.textContent = date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    this.elTimeOffset.textContent = formatDeltaOffset(date, isLive);
    this.elLiveBadge.classList.toggle('live', isLive);
    this.elLiveBadgeText.textContent = isLive ? 'AO VIVO' : 'SIMULAÇÃO';
  }

  public update(state: HudState): void {
    if (state.cameraMode !== this.lastCameraMode) {
      this.lastCameraMode = state.cameraMode;
      this.triggerModeTransition(state.cameraMode);
    }

    this.fxEnabled = state.showSpaceFx;
    this.elSpaceFxLayer.classList.toggle('hidden', !state.showSpaceFx);
    if (!state.showSpaceFx) {
      this.elSpaceFxLayer.replaceChildren();
    }

    this.elLocationLabel.textContent = state.location.name;
    this.elLocationCoords.textContent = `${formatCoordLat(state.location.lat)} / ${formatCoordLon(state.location.lon)}`;

    const isOrbit = state.cameraMode === 'orbit';
    const isFreeFlight = isOrbit && state.flightCamera.freeFlight;

    this.elSpacecraftHud.classList.toggle('hidden', !isOrbit);
    this.elSurfaceCockpitHud.classList.toggle('hidden', isOrbit || !state.showCockpit);
    this.elFlightBoresight.classList.toggle('hidden', !isFreeFlight);
    this.elFlightToggleBtn.classList.toggle('active', isFreeFlight);
    this.elFlightToggleBtn.textContent = isFreeFlight ? 'ÓRBITA FIXA' : 'VOO LIVRE';
    this.elFlightHint.textContent = isFreeFlight
      ? 'VOO LIVRE ATIVO · WASD VOAR · MOUSE MIRAR · Q/E ALT · SHIFT BOOST · ESC SOLTAR MOUSE'
      : 'WASD VOAR · Q/E ALT · SHIFT BOOST · ARRASTE GIRAR · R ÓRBITA';

    this.elModeOrbitBtn.classList.toggle('active', isOrbit);
    this.elModeOrbitBtn.setAttribute('aria-pressed', String(isOrbit));
    this.elModeSurfaceBtn.classList.toggle('active', !isOrbit);
    this.elModeSurfaceBtn.setAttribute('aria-pressed', String(!isOrbit));

    this.elConstBtn.classList.toggle('active', state.showConstellations);
    this.elConstBtn.setAttribute('aria-pressed', String(state.showConstellations));
    this.elGridBtn.classList.toggle('active', state.showGrid);
    this.elGridBtn.setAttribute('aria-pressed', String(state.showGrid));
    this.elLabelsBtn.classList.toggle('active', state.showLabels);
    this.elLabelsBtn.setAttribute('aria-pressed', String(state.showLabels));
    this.elFxBtn.classList.toggle('active', state.showSpaceFx);
    this.elFxBtn.setAttribute('aria-pressed', String(state.showSpaceFx));

    this.elCockpitBtn.classList.toggle('hidden', isOrbit && !isFreeFlight);
    this.elCockpitBtn.classList.toggle('active', state.showCockpit);
    this.elCockpitBtn.setAttribute('aria-pressed', String(state.showCockpit));

    const isLight = state.theme === 'light';
    this.elThemeBtn.classList.toggle('active', isLight);
    this.elThemeBtn.setAttribute('aria-pressed', String(isLight));
    this.elThemeLabel.textContent = isLight ? 'ESCURO' : 'CLARO';

    this.elLocationBtn.classList.toggle('active', state.activeDrawer === 'location');
    this.elIssBtn.classList.toggle('active', state.activeDrawer === 'iss');
    this.elAstBtn.classList.toggle('active', state.activeDrawer === 'asteroids');

    this.elLocationDrawer.classList.toggle('hidden', state.activeDrawer !== 'location');
    this.elIssDrawer.classList.toggle('hidden', state.activeDrawer !== 'iss');
    this.elAsteroidsDrawer.classList.toggle('hidden', state.activeDrawer !== 'asteroids');

    this.elIssDot.dataset.status = state.issFeed.status;
    this.elAstBadge.textContent = String(state.asteroids.count);

    // Update top flight/attitude tape
    if (isOrbit) {
      if (isFreeFlight) {
        const p = state.flightCamera.pos;
        const distFromCenter = Math.hypot(p.x, p.y, p.z);
        const altKm = Math.max(200, Math.round(((distFromCenter - 10) / 10) * 6371));
        const velUnits = Math.hypot(
          state.flightCamera.vel.x,
          state.flightCamera.vel.y,
          state.flightCamera.vel.z,
        );
        this.elTapeMode.textContent = 'VOO LIVRE';
        this.elTapeCell1.textContent = `VEL ${(velUnits * 12).toFixed(0)} KM/S`;
        this.elTapeCell2.textContent = `ALT ${altKm.toLocaleString('pt-BR')} KM`;
      } else {
        const approxAltKm = Math.max(
          350,
          Math.round(((state.orbitCamera.distance - 10) / 10) * 6371),
        );
        this.elTapeMode.textContent = 'ORB-DECK';
        this.elTapeCell1.textContent = `SUB ${formatCoordLat(state.orbitCamera.latDeg)} ${formatCoordLon(state.orbitCamera.lonDeg)}`;
        this.elTapeCell2.textContent = `ALT ${approxAltKm.toLocaleString('pt-BR')} KM`;
      }
    } else {
      const az = Math.round(state.surfaceCamera.azimuthDeg);
      const alt = Math.round(state.surfaceCamera.altitudeDeg);
      const fov = Math.round(state.surfaceCamera.fovDeg);
      this.elTapeMode.textContent = 'LANDER-01';
      this.elTapeCell1.textContent = `HDG ${String(az).padStart(3, '0')}° ${azimuthToCardinal(az)}`;
      this.elTapeCell2.textContent = `EL ${alt}° · FOV ${fov}°`;

      // Update Surface Cockpit live gauges
      const elNorm = Math.max(0, Math.min(1, (90 - state.surfaceCamera.altitudeDeg) / 100));
      this.elElPointer.style.top = `${Math.round(elNorm * 100)}%`;
      this.elGaugeElVal.textContent = `${alt >= 0 ? '+' : ''}${alt}°`;
      const zoomFactor = 65 / Math.max(20, state.surfaceCamera.fovDeg);
      this.elGaugeZoomVal.textContent = `${zoomFactor.toFixed(1)}×`;
      this.elGaugeSkyVal.textContent =
        state.sunAltitudeDeg > 5
          ? 'DIURNO'
          : state.sunAltitudeDeg > -6
            ? 'CREPÚSCULO'
            : 'NOITE';
    }

    const locked = state.selectedTarget !== null;
    this.elTapeStatus.textContent = locked ? 'TRK: LOCKED' : 'TRK: STBY';
    this.elTapeStatus.classList.toggle('locked', locked);
    const shortTargetName = locked
      ? state.selectedTarget!.name.replace(/\s*\(exemplo offline\)\s*/i, '').toUpperCase().slice(0, 18)
      : '';
    this.elBusTrk.textContent = locked ? `TRK: ${shortTargetName}` : 'TRK: STANDBY';
    this.elBusTrk.classList.toggle('locked', locked);
    this.elSurfaceTrk.textContent = locked ? `ALVO: ${shortTargetName}` : 'ALVO: VARREDURA';
    this.elSurfaceTrk.classList.toggle('locked', locked);

    const inputLat = this.root.querySelector('#input-lat') as HTMLInputElement;
    const inputLon = this.root.querySelector('#input-lon') as HTMLInputElement;
    if (document.activeElement !== inputLat && document.activeElement !== inputLon) {
      inputLat.value = state.location.lat.toFixed(2);
      inputLon.value = state.location.lon.toFixed(2);
    }

    this.elGeoStatus.textContent = state.geoStatus || '';
    this.elGeoStatus.classList.toggle('hidden', !state.geoStatus);

    this.updateClockOnly(state.date, state.isLive);
    this.elSlider.value = String(state.sliderHours);

    this.renderReticle(state.selectedTarget);
    this.renderIssDrawer(state.issFeed, state.issLook);
    this.renderAsteroidsDrawer(state.asteroids, state.asteroidPositions, state.showAsteroids);
    this.renderInfoCard(state.selectedTarget, state.cameraMode);
  }

  private renderReticle(target: HitTarget | null): void {
    if (!target) {
      this.elReticle.classList.add('hidden');
      return;
    }

    this.elReticle.classList.remove('hidden');
    this.elReticle.dataset.kind = target.kind;
    this.elReticle.dataset.hazardous = target.hazardous ? 'true' : 'false';
    this.elReticle.style.transform = `translate3d(${Math.round(target.x)}px, ${Math.round(target.y)}px, 0)`;

    const flipLeft =
      typeof window !== 'undefined' && target.x > window.innerWidth - 220;
    this.elReticle.classList.toggle('flip-left', flipLeft);

    const shortName = target.name
      .replace(/\s*\(exemplo offline\)\s*/i, '')
      .toUpperCase();
    this.elReticleName.textContent = `TRK // ${shortName}`;
    this.elReticleMeta.textContent = `ALT ${target.altitude.toFixed(1)}° · AZ ${target.azimuth.toFixed(0)}° ${azimuthToCardinal(target.azimuth)}`;
  }

  private renderIssDrawer(feed: IssFeedState, look: SatelliteLookAngles | null): void {
    const statusLabel =
      feed.status === 'live'
        ? 'Conectado (wheretheiss.at)'
        : feed.status === 'offline'
          ? 'Modo offline'
          : feed.status === 'error'
            ? 'Conexão instável'
            : 'Consultando órbita...';

    const container = this.elIssContent;
    container.replaceChildren();

    if (!feed.data) {
      const empty = createEl('div', 'empty-state');
      empty.append(
        createEl('p', undefined, feed.errorMessage || statusLabel),
        createEl('p', 'muted-text', 'A telemetria é consultada de forma educada a cada 15 segundos.'),
      );
      container.appendChild(empty);
      return;
    }

    const d = feed.data;
    const updatedStr = feed.lastUpdatedMs
      ? new Date(feed.lastUpdatedMs).toLocaleTimeString('pt-BR')
      : '--:--:--';
    const visibleText = look?.visibleAboveHorizon
      ? 'ACIMA DO HORIZONTE (VISÍVEL NO RADAR)'
      : 'ABAIXO DO HORIZONTE (DIREÇÃO NA BORDA)';

    const statusRow = createEl('div', 'iss-status-row');
    statusRow.appendChild(
      createEl(
        'span',
        `chip ${look?.visibleAboveHorizon ? 'badge-emerald' : 'badge-muted'}`,
        visibleText,
      ),
    );
    container.appendChild(statusRow);

    if (feed.errorMessage) {
      container.appendChild(createEl('p', 'warn-inline', feed.errorMessage));
    }

    const grid = createEl('div', 'metric-grid');
    grid.append(
      createMetricTile('ALTITUDE ORBITAL', `${d.altitudeKm.toFixed(1)} km`),
      createMetricTile('VELOCIDADE', `${Math.round(d.velocityKmh).toLocaleString('pt-BR')} km/h`),
      createMetricTile('COORD. SUB-SAT.', `${d.latitude.toFixed(2)}°, ${d.longitude.toFixed(2)}°`),
      createMetricTile(
        'DISTÂNCIA LOCAL',
        `${look ? Math.round(look.slantRangeKm).toLocaleString('pt-BR') : '--'} km`,
      ),
      createMetricTile('ELEVAÇÃO', `${look ? look.altitude.toFixed(1) : '--'}°`),
      createMetricTile(
        'AZIMUTE',
        look ? `${look.azimuth.toFixed(0)}° (${azimuthToCardinal(look.azimuth)})` : '--',
      ),
    );
    container.appendChild(grid);

    const footer = createEl('div', 'sheet-footer-note');
    footer.append(
      createEl('span', undefined, statusLabel),
      createEl('span', undefined, `Atualizado às ${updatedStr}`),
    );
    container.appendChild(footer);
  }

  private renderAsteroidsDrawer(
    feed: AsteroidsFeed,
    positions: AsteroidRealtimePosition[],
    showAsteroids: boolean,
  ): void {
    const posMap = new Map<string, AsteroidRealtimePosition>();
    for (const p of positions) {
      posMap.set(p.item.id, p);
    }

    const signature = `${feed.source}:${feed.updatedAt ?? ''}:${feed.count}:${showAsteroids ? 1 : 0}`;
    if (signature === this.lastAstSignature) {
      for (const [id, nodes] of this.astLiveNodes) {
        const pos = posMap.get(id);
        if (!pos) continue;
        nodes.distEl.textContent = `${Math.round(pos.currentDistanceKm).toLocaleString('pt-BR')} km`;
        nodes.altEl.textContent = `${pos.altitude.toFixed(0)}° ${azimuthToCardinal(pos.azimuth)}`;
      }
      return;
    }

    this.lastAstSignature = signature;
    this.astLiveNodes.clear();

    const container = this.elAsteroidsContent;
    container.replaceChildren();

    const toggleBtn = createEl(
      'button',
      `action-btn full-width ${showAsteroids ? 'accent' : ''}`,
      showAsteroids
        ? 'CAMADA 3D DE ASTEROIDES: ATIVA (N)'
        : 'CAMADA 3D DE ASTEROIDES: OCULTA (N)',
    );
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', () => this.callbacks.onToggleAsteroidsLayer());
    container.appendChild(toggleBtn);

    if (feed.items.length === 0) {
      const empty = createEl('div', 'empty-state');
      empty.append(
        createEl('p', undefined, 'Nenhum asteroide carregado no catálogo.'),
        createEl(
          'p',
          'muted-text',
          'Execute npm run refresh-asteroids para atualizar via NASA/JPL CNEOS.',
        ),
      );
      container.appendChild(empty);
      return;
    }

    const hazardousCount = feed.items.filter((i) => i.hazardous).length;
    const dateTag = feed.updatedAt
      ? ` · ${new Date(feed.updatedAt).toLocaleDateString('pt-BR')}`
      : '';
    const sourceText =
      feed.source === 'jpl-cad'
        ? `NASA/JPL CNEOS · Dados reais${dateTag} · Órbita cinemática em tempo real`
        : feed.source === 'nasa-neows'
          ? `NASA NeoWs · Dados reais${dateTag} · Órbita cinemática em tempo real`
          : 'Catálogo local · Simulação cinemática em tempo real';

    const summary = createEl('div', 'neo-summary');
    summary.append(
      createMetricTile('MONITORADOS', String(feed.count)),
      createMetricTile('PERIGOSOS (PHA)', String(hazardousCount)),
    );
    container.appendChild(summary);
    container.appendChild(createEl('p', 'muted-text neo-source', sourceText));

    const list = createEl('div', 'neo-list');
    for (const item of feed.items) {
      const live = posMap.get(item.id);
      const card = createEl('button', 'neo-item');
      card.type = 'button';
      card.setAttribute('aria-label', `Rastrear asteroide ${item.name} em tempo real`);
      card.addEventListener('click', () => this.callbacks.onFocusAsteroid(item.id));

      const head = createEl('div', 'neo-head');
      head.appendChild(createEl('strong', 'neo-name', item.name));
      head.appendChild(
        createEl(
          'span',
          item.hazardous ? 'chip badge-orange' : 'chip badge-amber',
          item.hazardous ? 'PHA' : 'NEO',
        ),
      );
      card.appendChild(head);

      const sub = createEl(
        'div',
        'neo-sub',
        `Aproximação: ${item.closeApproachDate} · Mín: ${item.missDistanceLunar.toFixed(2)} LD`,
      );
      card.appendChild(sub);

      const metrics = createEl('div', 'neo-metrics');
      const line1 = createEl('span');
      const liveDistEl = createEl(
        'strong',
        undefined,
        live
          ? `${Math.round(live.currentDistanceKm).toLocaleString('pt-BR')} km`
          : `${Math.round(item.missDistanceKm).toLocaleString('pt-BR')} km`,
      );
      const liveAltEl = createEl(
        'strong',
        undefined,
        live ? `${live.altitude.toFixed(0)}° ${azimuthToCardinal(live.azimuth)}` : '--',
      );
      line1.append('Dist. atual: ', liveDistEl, ' · Céu: ', liveAltEl);

      const line2 = createEl('span');
      line2.append(
        'Diâmetro: ',
        createEl('strong', undefined, `${Math.round(item.diameterMinM)}–${Math.round(item.diameterMaxM)} m`),
        ' · Vel: ',
        createEl('strong', undefined, `${Math.round(item.velocityKmh).toLocaleString('pt-BR')} km/h`),
      );
      metrics.append(line1, line2);
      card.appendChild(metrics);
      card.appendChild(createEl('span', 'neo-track-cta', '[TRAVAR MIRA & APROXIMAR NAVE]'));

      this.astLiveNodes.set(item.id, { distEl: liveDistEl, altEl: liveAltEl });
      list.appendChild(card);
    }

    container.appendChild(list);
  }

  private renderInfoCard(target: HitTarget | null, cameraMode: CameraMode): void {
    if (!target) {
      this.elInfoCard.classList.add('hidden');
      this.elInfoCard.replaceChildren();
      return;
    }

    const isOrbit = cameraMode === 'orbit';
    const kindLabel =
      target.kind === 'iss'
        ? 'ESTAÇÃO ORBITAL'
        : target.kind === 'asteroid'
          ? 'ASTEROIDE REAL (JPL)'
          : target.kind === 'deepsky'
            ? 'OBJETO PROFUNDO'
            : target.kind === 'moon'
              ? 'SATÉLITE NATURAL'
              : target.kind === 'planet'
                ? 'PLANETA'
                : target.id === 'body:Sun'
                  ? 'ESTRELA CENTRAL (SOL)'
                  : 'ESTRELA';

    const eyebrowText = isOrbit
      ? `NAV-COMP // ALVO TRAVADO · ${kindLabel}`
      : `OBS-SPEC // ${kindLabel}`;

    const stripe = createEl('div', 'arc-stripe');
    stripe.setAttribute('aria-hidden', 'true');
    stripe.append(
      createEl('span', 'arc-c'),
      createEl('span', 'arc-a'),
      createEl('span', 'arc-o'),
    );

    const header = createEl('div', 'sheet-header');
    const titleWrap = createEl('div');
    titleWrap.append(
      createEl('span', 'sheet-eyebrow', eyebrowText),
      createEl('h2', 'sheet-title', target.name),
    );
    const closeBtn = createEl('button', 'icon-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar ficha');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => this.callbacks.onCloseInfo());
    header.append(titleWrap, closeBtn);

    const statusStrip = createEl('div', 'target-status-row');
    const visibleLocal = target.altitude >= 0;
    statusStrip.appendChild(
      createEl(
        'span',
        `chip ${visibleLocal ? 'badge-emerald' : 'badge-muted'}`,
        visibleLocal ? 'ACIMA DO HORIZONTE LOCAL' : 'ABAIXO DO HORIZONTE LOCAL',
      ),
    );
    if (target.kind === 'asteroid') {
      statusStrip.appendChild(
        createEl(
          'span',
          `chip ${target.hazardous ? 'badge-orange' : 'badge-amber'}`,
          target.hazardous ? 'PHA · PERIGOSO' : 'NEO · NOMINAL',
        ),
      );
    }

    const grid = createEl('div', 'metric-grid');
    grid.append(
      createMetricTile('ALTITUDE', `${target.altitude.toFixed(1)}°`),
      createMetricTile('AZIMUTE', `${target.azimuth.toFixed(1)}° (${azimuthToCardinal(target.azimuth)})`),
    );

    if (target.kind === 'iss') {
      if (target.distanceKm !== undefined) {
        grid.appendChild(
          createMetricTile('DISTÂNCIA', `${Math.round(target.distanceKm).toLocaleString('pt-BR')} km`),
        );
      }
      if (target.velocityKmh !== undefined) {
        grid.appendChild(
          createMetricTile('VELOCIDADE', `${Math.round(target.velocityKmh).toLocaleString('pt-BR')} km/h`),
        );
      }
      if (target.orbitalAltKm !== undefined) {
        grid.appendChild(
          createMetricTile('ALT. ORBITAL', `${target.orbitalAltKm.toFixed(1)} km`),
        );
      }
      if (target.distanceKm !== undefined && isOrbit) {
        grid.appendChild(createMetricTile('SINAL LUZ', formatLightTime(target.distanceKm)));
      }
    } else if (target.kind === 'asteroid') {
      if (target.distanceKm !== undefined) {
        grid.appendChild(
          createMetricTile('DIST. ATUAL', `${Math.round(target.distanceKm).toLocaleString('pt-BR')} km`),
        );
        grid.appendChild(
          createMetricTile('TEMPO-LUZ', formatLightTime(target.distanceKm)),
        );
      }
      if (target.velocityKmh !== undefined) {
        grid.appendChild(
          createMetricTile('VELOCIDADE', `${Math.round(target.velocityKmh).toLocaleString('pt-BR')} km/h`),
        );
      }
      if (target.diameterMinM !== undefined && target.diameterMaxM !== undefined) {
        grid.appendChild(
          createMetricTile('DIÂMETRO EST.', `${Math.round(target.diameterMinM)}–${Math.round(target.diameterMaxM)} m`),
        );
      }
      if (target.missDistanceLunar !== undefined) {
        grid.appendChild(
          createMetricTile('MÍN. APROX.', `${target.missDistanceLunar.toFixed(2)} LD`),
        );
      }
      if (target.hoursFromClosestApproach !== undefined) {
        const dt = target.hoursFromClosestApproach;
        const sign = dt >= 0 ? '+' : '-';
        grid.appendChild(
          createMetricTile('ΔT APROX.', `T${sign}${Math.abs(dt).toFixed(1)}h`),
        );
      }
    } else if (target.kind === 'deepsky') {
      if (target.category) {
        grid.appendChild(createMetricTile('CATEGORIA', target.category, true));
      }
      if (target.distanceLy !== undefined) {
        grid.appendChild(
          createMetricTile('DISTÂNCIA', `${target.distanceLy.toLocaleString('pt-BR')} al`),
        );
      }
      grid.appendChild(createMetricTile('MAGNITUDE', target.magnitude.toFixed(2)));
    } else {
      grid.appendChild(createMetricTile('MAGNITUDE', target.magnitude.toFixed(2)));
      if (target.distanceKm !== undefined) {
        grid.appendChild(
          createMetricTile('DISTÂNCIA', `${Math.round(target.distanceKm).toLocaleString('pt-BR')} km`),
        );
        if (isOrbit) {
          grid.appendChild(createMetricTile('TEMPO-LUZ', formatLightTime(target.distanceKm)));
        }
      } else if (target.distanceAu !== undefined) {
        grid.appendChild(createMetricTile('DISTÂNCIA', `${target.distanceAu.toFixed(3)} UA`));
        if (isOrbit) {
          grid.appendChild(
            createMetricTile('TEMPO-LUZ', formatLightTime(target.distanceAu * 149_597_870.7)),
          );
        }
      }
      if (target.phaseName) {
        grid.appendChild(
          createMetricTile(
            'FASE LUNAR',
            `${target.phaseName} (${Math.round((target.phaseFraction ?? 0) * 100)}%)`,
            true,
          ),
        );
      }
    }

    const children: HTMLElement[] = [stripe, header, statusStrip, grid];

    if (target.description) {
      children.push(createEl('p', 'muted-text', target.description));
    } else if (target.simulatedTrack) {
      children.push(
        createEl(
          'p',
          'muted-text',
          'Efeméride real de aproximação NASA/JPL CNEOS com propagação orbital em tempo real.',
        ),
      );
    }

    if (isOrbit) {
      const actions = createEl('div', 'nav-actions');
      if (target.worldPos) {
        const approachBtn = createEl('button', 'action-btn small primary', 'APROXIMAR NAVE (F)');
        approachBtn.type = 'button';
        approachBtn.addEventListener('click', () => this.callbacks.onApproachTarget(target));
        actions.appendChild(approachBtn);
      }

      const surfaceBtn = createEl(
        'button',
        `action-btn small ${visibleLocal ? 'accent' : ''}`,
        visibleLocal ? 'VER NA SUPERFÍCIE' : 'ABAIXO DO HORIZONTE',
      );
      surfaceBtn.type = 'button';
      surfaceBtn.disabled = !visibleLocal;
      surfaceBtn.addEventListener('click', () => this.callbacks.onInspectFromSurface(target));
      actions.appendChild(surfaceBtn);

      if (
        (target.subLatDeg !== undefined && target.subLonDeg !== undefined) ||
        target.kind === 'iss'
      ) {
        const alignBtn = createEl('button', 'action-btn small', 'ALINHAR ÓRBITA');
        alignBtn.type = 'button';
        alignBtn.addEventListener('click', () => this.callbacks.onSlewOrbitToTarget(target));
        actions.appendChild(alignBtn);
      }
      children.push(actions);
    }

    this.elInfoCard.replaceChildren(...children);
    this.elInfoCard.classList.remove('hidden');
  }
}
