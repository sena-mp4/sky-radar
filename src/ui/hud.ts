import {
  AsteroidRealtimePosition,
  formatLightTime,
} from '../astronomy/asteroidMath';
import { DEEP_SKY_OBJECTS } from '../astronomy/deepSkyCatalog';
import {
  computeBodyEphemeris,
  computeQuickJumpEvents,
  computeSkyTwilightSummary,
} from '../astronomy/ephemerisMath';
import { FlightCameraState } from '../astronomy/flightMath';
import { CameraMode } from '../astronomy/globeMath';
import { HitTarget } from '../astronomy/projection';
import { SatelliteLookAngles } from '../astronomy/satelliteMath';
import {
  azimuthToCardinal,
  getSolarSystemBodies,
  ObserverLocation,
  SolarSystemBodyInfo,
  StarRecord,
} from '../astronomy/skyMath';
import {
  PLANET_PHYSICAL_FACTS,
  PRESET_CITIES,
  SOLAR_BODY_META,
} from '../config/constants';
import {
  getGraphicsProfile,
  GRAPHICS_PROFILES,
  GraphicsTier,
} from '../config/graphicsQuality';
import type {
  OrbitCameraState,
  RenderTelemetry,
  SurfaceCameraState,
} from '../renderer/globeRenderer';
import { AsteroidsFeed, IssFeedState } from '../services/spaceFeeds';
import {
  HudTheme,
  RadarHit,
  renderIssGroundTrackSvg,
  renderMoonPhaseSvg,
  renderPolarSkyRadar,
  renderVisibilitySparklineSvg,
} from './radarCharts';

export type ActiveDrawer = 'none' | 'catalog' | 'radar' | 'time' | 'system';

export type CatalogCategory =
  | 'all'
  | 'planets'
  | 'neos'
  | 'deepsky'
  | 'stars'
  | 'craft';

export type NeoFilter = 'all' | 'pha' | 'visible';

export interface TimeWarpRate {
  label: string;
  /** Simulated seconds per real second */
  multiplier: number;
}

export const TIME_WARP_RATES: TimeWarpRate[] = [
  { label: '-1D/s', multiplier: -86_400 },
  { label: '-1H/s', multiplier: -3_600 },
  { label: '1×', multiplier: 1 },
  { label: '60×', multiplier: 60 },
  { label: '1H/s', multiplier: 3_600 },
  { label: '1D/s', multiplier: 86_400 },
  { label: '7D/s', multiplier: 604_800 },
];

export interface HudCallbacks {
  onSetCameraMode: (mode: CameraMode) => void;
  onSetQuality: (tier: GraphicsTier) => void;
  onSetTheme: (theme: HudTheme) => void;
  onToggleConstellations: () => void;
  onToggleGrid: () => void;
  onToggleLabels: () => void;
  onToggleAsteroidsLayer: () => void;
  onToggleSolarOrbits: () => void;
  onToggleSpaceFx: () => void;
  onToggleCockpit: () => void;
  onToggleFreeFlight: () => void;
  onToggleCompass: () => void;
  onThrustHold: (forwardDir: number) => void;
  onApproachTarget: (target: HitTarget) => void;
  onFocusSolarBody: (bodyId: string) => void;
  onFocusAsteroid: (asteroidId: string) => void;
  onSelectCatalogTarget: (id: string, kind: string) => void;
  onInspectFromSurface: (target: HitTarget) => void;
  onSlewOrbitToTarget: (target: HitTarget) => void;
  onResetView: () => void;
  onTogglePlayPause: () => void;
  onSetTimeWarpRate: (multiplier: number) => void;
  onTimeOffsetHours: (hoursDelta: number) => void;
  onSetSliderHours: (hoursFromBase: number) => void;
  onJumpToDate: (date: Date) => void;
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
  isPlaying: boolean;
  timeWarpRate: number;
  sliderHours: number;
  location: ObserverLocation;
  geoStatus: string | null;
  cameraMode: CameraMode;
  quality: GraphicsTier;
  theme: HudTheme;
  telemetry: RenderTelemetry;
  compassSupported: boolean;
  compassActive: boolean;
  orbitCamera: OrbitCameraState;
  flightCamera: FlightCameraState;
  surfaceCamera: SurfaceCameraState;
  sunAltitudeDeg: number;
  showConstellations: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showAsteroids: boolean;
  showSolarOrbits: boolean;
  showSpaceFx: boolean;
  showCockpit: boolean;
  selectedTarget: HitTarget | null;
  activeDrawer: ActiveDrawer;
  stars: StarRecord[];
  issFeed: IssFeedState;
  issLook: SatelliteLookAngles | null;
  asteroids: AsteroidsFeed;
  asteroidPositions: AsteroidRealtimePosition[];
}

const ICONS = {
  explore: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="10,10 16,8 14,14 8,16" fill="currentColor" stroke="none"/></svg>`,
  catalog: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>`,
  radar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5" stroke-opacity="0.65"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" stroke="none"/></svg>`,
  time: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>`,
  system: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9.5h17M3.5 14.5h17"/></svg>`,
  solar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-22 12 12)"/><circle cx="19" cy="9" r="1.5" fill="currentColor" stroke="none"/></svg>`,
  horizon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 17h20"/><path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M12 4v3"/></svg>`,
  flight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><polygon points="12,3 20,20 12,16 4,20"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  reticle: `<svg class="reticle-svg" viewBox="0 0 72 72" width="72" height="72" fill="none" aria-hidden="true"><path class="reticle-brackets" d="M12 22V12H22M50 12H60V22M60 50V60H50M22 60H12V50" stroke-width="1.6"/><circle class="reticle-ring" cx="36" cy="36" r="18" stroke-width="1.1" stroke-dasharray="10 6"/><path class="reticle-ticks" d="M36 8V14M36 58V64M8 36H14M58 36H64" stroke-width="1.2"/></svg>`,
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

function makeMetric(label: string, value: string, span2 = false): HTMLElement {
  const box = el('div', span2 ? 'metric-tile span-2' : 'metric-tile');
  box.append(el('span', 'metric-label', label), el('strong', 'metric-value', value));
  return box;
}

function makeIvoryMetric(label: string, value: string): HTMLElement {
  const box = el('div', 'ivory-metric');
  box.append(el('span', undefined, label), el('strong', undefined, value));
  return box;
}

function formatLat(lat: number): string {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
}

function formatLon(lon: number): string {
  return `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'L' : 'O'}`;
}

function formatClockTime(d: Date | null): string {
  if (!d) return '--:--';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function modeLabel(mode: CameraMode): string {
  if (mode === 'solar') return 'SOLAR';
  if (mode === 'surface') return 'SUPERFÍCIE';
  return 'ÓRBITA';
}

function qualityShort(tier: GraphicsTier): string {
  return getGraphicsProfile(tier).shortLabel;
}

export class SkyHud {
  private readonly root: HTMLElement;
  private readonly cb: HudCallbacks;

  private elLiveAnnouncer!: HTMLElement;
  private elSpaceFxLayer!: HTMLElement;
  private elTransitionBanner!: HTMLElement;
  private elSpacecraftHud!: HTMLElement;
  private elSurfaceCockpitHud!: HTMLElement;
  private elFlightBoresight!: HTMLElement;
  private elFlightMobileBar!: HTMLElement;
  private elCompassBadge!: HTMLElement;

  private elReticle!: HTMLElement;
  private elReticleName!: HTMLElement;
  private elReticleMeta!: HTMLElement;

  private elTopLed!: HTMLElement;
  private elTopClock!: HTMLElement;
  private elMobileModeBtn!: HTMLButtonElement;
  private elQualityPill!: HTMLButtonElement;
  private elTopSearchBtn!: HTMLButtonElement;

  private elModeOrbitBtn!: HTMLButtonElement;
  private elModeSolarBtn!: HTMLButtonElement;
  private elModeSurfaceBtn!: HTMLButtonElement;
  private elModeFlightBtn!: HTMLButtonElement;

  private elLeftRail!: HTMLElement;
  private elSkyStatusBody!: HTMLElement;
  private elVisiblePlanetsBody!: HTMLElement;

  private elDockTabs = new Map<ActiveDrawer, HTMLButtonElement>();
  private elCatalogDrawer!: HTMLElement;
  private elCatalogInput!: HTMLInputElement;
  private elCatalogFilters!: HTMLElement;
  private elCatalogList!: HTMLElement;

  private elRadarDrawer!: HTMLElement;
  private elRadarCanvas!: HTMLCanvasElement;
  private elRadarIssWrap!: HTMLElement;
  private elRadarIssMetrics!: HTMLElement;
  private elRadarNeoFilters!: HTMLElement;
  private elRadarNeoTable!: HTMLElement;
  private elRadarEphTable!: HTMLElement;

  private elTimeDrawer!: HTMLElement;
  private elTimeBadge!: HTMLElement;
  private elTimeDisplay!: HTMLElement;
  private elPlayBtn!: HTMLButtonElement;
  private elWarpPills!: HTMLElement;
  private elTimeSlider!: HTMLInputElement;
  private elDatetimeInput!: HTMLInputElement;
  private elJumpGrid!: HTMLElement;

  private elSystemDrawer!: HTMLElement;
  private elTierGrid!: HTMLElement;
  private elTierDesc!: HTMLElement;
  private elTelFps!: HTMLElement;
  private elTelDpr!: HTMLElement;
  private elTelDraws!: HTMLElement;
  private elTelTris!: HTMLElement;
  private elThemePills!: HTMLElement;
  private elToggleList!: HTMLElement;
  private elCompassBtn!: HTMLButtonElement;
  private elGeoStatus!: HTMLElement;
  private elInputLat!: HTMLInputElement;
  private elInputLon!: HTMLInputElement;

  private elInfoCard!: HTMLElement;

  private catalogQuery = '';
  private catalogCategory: CatalogCategory = 'all';
  private neoFilter: NeoFilter = 'all';
  private radarHits: RadarHit[] = [];

  private lastCameraMode: CameraMode = 'orbit';
  private lastState: HudState | null = null;
  private lastSlowRefreshMs = 0;
  private transitionTimer: number | null = null;
  private fxEnabled = true;
  private meteorTimer: number | null = null;
  private novaTimer: number | null = null;
  private reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.cb = callbacks;
    this.buildDom();
    this.startSpaceFxLoop();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="sr-only" id="hud-announcer" aria-live="polite" aria-atomic="true"></div>
      <div class="space-fx-layer" id="space-fx-layer" aria-hidden="true"></div>
      <div class="cockpit-transition hidden" id="cockpit-transition" aria-hidden="true"></div>

      <div class="spacecraft-hud" id="spacecraft-hud" aria-hidden="true">
        <div class="flight-boresight hidden" id="flight-boresight">
          <svg viewBox="0 0 56 56" width="56" height="56" fill="none">
            <path d="M18 28H8M48 28H38M28 18V8M28 48V38" stroke="currentColor" stroke-width="1.2"/>
            <circle cx="28" cy="28" r="2" fill="#00B4D8"/>
          </svg>
        </div>
        <div class="flight-mobile-bar hidden" id="flight-mobile-bar">
          <button type="button" class="cta-dark-btn" id="btn-thrust-fwd" aria-label="Impulso para frente">▲</button>
          <button type="button" class="cta-dark-btn" id="btn-thrust-rev" aria-label="Impulso para trás">▼</button>
          <button type="button" class="cta-dark-btn" id="btn-exit-flight">ÓRBITA FIXA</button>
        </div>
      </div>

      <div class="surface-cockpit-hud hidden" id="surface-cockpit-hud" aria-hidden="true">
        <svg class="canopy-top-svg" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <polygon class="canopy-plate" points="0,0 240,0 110,108 0,108" stroke-width="1.4"/>
          <line class="canopy-accent-cyan" x1="226" y1="0" x2="100" y2="108" stroke-width="1"/>
          <polygon class="canopy-plate" points="1440,0 1200,0 1330,108 1440,108" stroke-width="1.4"/>
          <line class="canopy-accent-cyan" x1="1214" y1="0" x2="1340" y2="108" stroke-width="1"/>
        </svg>
        <svg class="canopy-bottom-svg" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <polygon class="canopy-plate" points="0,120 0,24 190,82 320,120" stroke-width="1.4"/>
          <line class="canopy-accent-orange" x1="14" y1="36" x2="185" y2="90" stroke-width="1.5"/>
          <polygon class="canopy-plate" points="1440,120 1440,24 1250,82 1120,120" stroke-width="1.4"/>
          <line class="canopy-accent-cyan" x1="1426" y1="36" x2="1255" y2="90" stroke-width="1.5"/>
        </svg>
      </div>

      <div class="compass-active-badge hidden" id="compass-badge" aria-hidden="true">BÚSSOLA AR ATIVA</div>

      <div class="target-reticle hidden" id="target-reticle" aria-hidden="true">
        ${ICONS.reticle}
        <div class="reticle-tag">
          <span class="reticle-name" id="reticle-name">ALVO</span>
          <span class="reticle-meta" id="reticle-meta">--</span>
        </div>
      </div>

      <header class="hud-top">
        <div class="topbar-left">
          <div class="topbar-pill hud-glass">
            <span class="brand-mark-wrap">
              <span class="arc-mini-bars" aria-hidden="true">
                <span class="c"></span><span class="e"></span><span class="y"></span><span class="o"></span>
              </span>
              <span class="brand-title">SKY RADAR</span>
            </span>
            <span class="status-led" id="top-live-led"></span>
            <time class="top-clock" id="top-clock">--:--</time>
          </div>
          <button type="button" class="top-btn mobile-mode-chip hud-glass" id="btn-mobile-mode" aria-label="Alternar modo de câmera">ÓRBITA</button>
        </div>

        <nav class="desktop-mode-nav hud-glass" aria-label="Modo de visualização">
          <button type="button" class="mode-pill-btn" id="btn-mode-orbit" aria-pressed="true">${ICONS.globe}<span>ÓRBITA</span></button>
          <button type="button" class="mode-pill-btn" id="btn-mode-solar" aria-pressed="false">${ICONS.solar}<span>SOLAR</span></button>
          <button type="button" class="mode-pill-btn" id="btn-mode-surface" aria-pressed="false">${ICONS.horizon}<span>SUPERFÍCIE</span></button>
          <button type="button" class="mode-pill-btn" id="btn-mode-flight" aria-pressed="false">${ICONS.flight}<span>VOO LIVRE</span></button>
        </nav>

        <div class="topbar-right">
          <button type="button" class="top-btn hud-glass" id="btn-top-search" aria-label="Abrir busca no catálogo" title="Buscar (/)">${ICONS.catalog}</button>
          <button type="button" class="top-btn quality-pill hud-glass" id="btn-quality-pill" aria-label="Alternar qualidade gráfica" title="Qualidade gráfica (Q)">MED</button>
        </div>
      </header>

      <aside class="left-mission-rail" id="left-mission-rail" aria-label="Telemetria rápida da missão">
        <section class="ivory-dossier mission-card">
          <div class="arc-stripe" aria-hidden="true"><span class="arc-c"></span><span class="arc-e"></span><span class="arc-y"></span><span class="arc-o"></span></div>
          <div class="ivory-dossier-header">
            <div>
              <span class="ivory-eyebrow">TELEMETRIA // CÉU LOCAL</span>
              <h2 class="ivory-title">STATUS DA MISSÃO</h2>
            </div>
          </div>
          <div class="ivory-body" id="sky-status-body"></div>
        </section>

        <section class="hud-panel hud-glass mission-card">
          <div class="drawer-header">
            <div>
              <span class="drawer-eyebrow">ELEVAÇÃO &gt; 0°</span>
              <h2 class="drawer-title">VISÍVEIS HOJE</h2>
            </div>
          </div>
          <div class="mission-card-body" id="visible-planets-body"></div>
        </section>
      </aside>

      <section class="hud-panel hud-glass drawer-panel hidden" id="drawer-catalog" aria-label="Catálogo e Busca">
        <div class="arc-stripe" aria-hidden="true"><span class="arc-c"></span><span class="arc-e"></span><span class="arc-y"></span><span class="arc-o"></span></div>
        <div class="drawer-header">
          <div>
            <span class="drawer-eyebrow">OMNISEARCH // ATALHO /</span>
            <h2 class="drawer-title">CATÁLOGO ESPACIAL</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar catálogo">${ICONS.close}</button>
        </div>
        <div class="drawer-body">
          <input type="search" class="search-input" id="catalog-search" placeholder="Buscar planeta, estrela, Messier, NEO, ISS..." aria-label="Buscar astro" autocomplete="off" />
          <div class="pill-strip" id="catalog-filters" role="tablist" aria-label="Categorias"></div>
          <div class="catalog-list" id="catalog-list"></div>
        </div>
      </section>

      <section class="hud-panel hud-glass drawer-panel wide-drawer hidden" id="drawer-radar" aria-label="Radar Celeste e Telemetria">
        <div class="arc-stripe" aria-hidden="true"><span class="arc-c"></span><span class="arc-e"></span><span class="arc-y"></span><span class="arc-o"></span></div>
        <div class="drawer-header">
          <div>
            <span class="drawer-eyebrow">SCOPE // ALL-SKY · ISS · NEOS</span>
            <h2 class="drawer-title">RADAR &amp; EFEMÉRIDES</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar radar">${ICONS.close}</button>
        </div>
        <div class="drawer-body">
          <div class="radar-grid">
            <div class="radar-scope-card">
              <canvas class="polar-radar-canvas" id="polar-radar-canvas" width="260" height="260" aria-label="Radar polar do céu acima do horizonte"></canvas>
              <div class="radar-legend">
                <span>N Topo · L Esq</span>
                <span>Toque para focar</span>
              </div>
            </div>
            <div class="radar-iss-col">
              <div class="section-subhead">
                <span>ISS AO VIVO (25544)</span>
                <button type="button" class="filter-pill" id="btn-radar-refresh-iss">ATUALIZAR</button>
              </div>
              <div class="iss-track-wrap" id="radar-iss-track"></div>
              <div class="metric-grid" id="radar-iss-metrics"></div>
            </div>
          </div>

          <div class="section-subhead">
            <span>ASTEROIDES REAIS (NASA/JPL)</span>
            <div class="pill-strip" id="radar-neo-filters"></div>
          </div>
          <div class="table-scroll" id="radar-neo-table"></div>

          <div class="section-subhead">
            <span>MATRIZ DO SISTEMA SOLAR</span>
          </div>
          <div class="table-scroll" id="radar-eph-table"></div>
        </div>
      </section>

      <section class="hud-panel hud-glass drawer-panel hidden" id="drawer-time" aria-label="Controle Temporal">
        <div class="arc-stripe" aria-hidden="true"><span class="arc-c"></span><span class="arc-e"></span><span class="arc-y"></span><span class="arc-o"></span></div>
        <div class="drawer-header">
          <div>
            <span class="drawer-eyebrow">TIME WARP // ATALHO SPACE</span>
            <h2 class="drawer-title">TEMPO &amp; EVENTOS</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar tempo">${ICONS.close}</button>
        </div>
        <div class="drawer-body">
          <div class="time-readout-bar">
            <span class="live-badge" id="time-badge">AO VIVO</span>
            <time class="time-display" id="time-display">--/-- --:--</time>
            <button type="button" class="cta-yellow" id="btn-time-now">AGORA</button>
          </div>
          <div class="warp-controls">
            <button type="button" class="cta-dark-btn" id="btn-time-play" aria-pressed="false">▶ PLAY</button>
            <button type="button" class="cta-dark-btn" data-step-hours="-24">-1D</button>
            <button type="button" class="cta-dark-btn" data-step-hours="-1">-1H</button>
            <button type="button" class="cta-dark-btn" data-step-hours="1">+1H</button>
            <button type="button" class="cta-dark-btn" data-step-hours="24">+1D</button>
          </div>
          <div class="pill-strip" id="warp-pills"></div>
          <input type="range" class="time-slider" id="time-slider" min="-24" max="24" step="0.25" value="0" aria-label="Ajustar horas" />
          <label class="field-box">
            <span>DATA / HORA EXATA</span>
            <input type="datetime-local" class="datetime-input" id="datetime-input" />
          </label>
          <div class="section-subhead"><span>SALTOS RÁPIDOS</span></div>
          <div class="jump-grid" id="jump-grid"></div>
        </div>
      </section>

      <section class="ivory-dossier drawer-panel hidden" id="drawer-system" aria-label="Configurações do Sistema">
        <div class="arc-stripe" aria-hidden="true"><span class="arc-c"></span><span class="arc-e"></span><span class="arc-y"></span><span class="arc-o"></span></div>
        <div class="ivory-dossier-header">
          <div>
            <span class="ivory-eyebrow">SYS-03 // PERFIL &amp; CAMADAS</span>
            <h2 class="ivory-title">SISTEMA &amp; GRÁFICOS</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar sistema">${ICONS.close}</button>
        </div>
        <div class="ivory-body">
          <div class="ivory-section">
            <span class="ivory-section-label">QUALIDADE GRÁFICA (Q)</span>
            <div class="tier-grid" id="tier-grid"></div>
            <p class="tier-desc" id="tier-desc"></p>
            <div class="telemetry-strip" aria-label="Telemetria GPU">
              <div><strong id="tel-fps">--</strong><span>FPS</span></div>
              <div><strong id="tel-dpr">--</strong><span>DPR</span></div>
              <div><strong id="tel-draws">--</strong><span>DRAWS</span></div>
              <div><strong id="tel-tris">--</strong><span>TRIS</span></div>
            </div>
          </div>

          <div class="ivory-section">
            <span class="ivory-section-label">TEMA VISUAL (T)</span>
            <div class="pill-strip" id="theme-pills"></div>
          </div>

          <div class="ivory-section">
            <span class="ivory-section-label">CAMADAS &amp; INSTRUMENTOS</span>
            <div class="toggle-list" id="toggle-list"></div>
          </div>

          <div class="ivory-section">
            <span class="ivory-section-label">BÚSSOLA AR (DISPOSITIVO MÓVEL)</span>
            <button type="button" class="cta-secondary" id="btn-compass-toggle">ATIVAR BÚSSOLA AR</button>
          </div>

          <div class="ivory-section">
            <span class="ivory-section-label">OBSERVADOR (100% LOCAL)</span>
            <button type="button" class="cta-yellow" id="btn-geolocate">▸ USAR MINHA LOCALIZAÇÃO</button>
            <p class="ivory-note hidden" id="geo-status"></p>
            <div class="preset-grid" id="preset-grid"></div>
            <form class="manual-coords" id="manual-coords-form">
              <label class="field-box"><span>LAT</span><input type="number" step="0.01" min="-90" max="90" id="input-lat" required /></label>
              <label class="field-box"><span>LON</span><input type="number" step="0.01" min="-180" max="180" id="input-lon" required /></label>
              <button type="submit" class="cta-yellow">▸ APLICAR</button>
            </form>
            <p class="ivory-note">Sem cookies, sem armazenamento persistente e sem envio de coordenadas a servidores.</p>
          </div>

          <div class="ivory-section">
            <span class="ivory-section-label">ATALHOS DE TECLADO</span>
            <div class="shortcut-grid">
              <span><kbd class="keycap">1-3</kbd> Modos</span>
              <span><kbd class="keycap">V</kbd> Próximo modo</span>
              <span><kbd class="keycap">/</kbd> Busca</span>
              <span><kbd class="keycap">SPACE</kbd> Play/Pause</span>
              <span><kbd class="keycap">Q</kbd> Qualidade</span>
              <span><kbd class="keycap">T</kbd> Tema</span>
              <span><kbd class="keycap">F</kbd> Aproximar</span>
              <span><kbd class="keycap">R</kbd> Reset</span>
              <span><kbd class="keycap">C/G/L</kbd> Camadas</span>
              <span><kbd class="keycap">ESC</kbd> Fechar/Soltar</span>
            </div>
          </div>
        </div>
      </section>

      <aside class="ivory-dossier info-card hidden" id="info-card" aria-label="Dossiê do alvo selecionado"></aside>

      <nav class="command-dock hud-glass" aria-label="Comandos principais">
        <button type="button" class="dock-tab active" data-dock="none" aria-pressed="true">${ICONS.explore}<span>EXPLORAR</span></button>
        <button type="button" class="dock-tab" data-dock="catalog" aria-pressed="false">${ICONS.catalog}<span>CATÁLOGO</span></button>
        <button type="button" class="dock-tab" data-dock="radar" aria-pressed="false">${ICONS.radar}<span>RADAR</span></button>
        <button type="button" class="dock-tab" data-dock="time" aria-pressed="false">${ICONS.time}<span>TEMPO</span></button>
        <button type="button" class="dock-tab" data-dock="system" aria-pressed="false">${ICONS.system}<span>SISTEMA</span></button>
      </nav>

      <footer class="desktop-footer-bar">
        <span>Three.js (MIT) · astronomy-engine (MIT) · Catálogo CC BY-SA 4.0 · Natural Earth · NASA/JPL CNEOS · wrong-nebula</span>
        <div class="footer-keys" aria-hidden="true">
          <span class="footer-key"><kbd>1-3</kbd> Modos</span>
          <span class="footer-key"><kbd>/</kbd> Buscar</span>
          <span class="footer-key"><kbd>SPACE</kbd> Tempo</span>
          <span class="footer-key"><kbd>Q</kbd> Qualidade</span>
          <span class="footer-key"><kbd>T</kbd> Tema</span>
          <span class="footer-key"><kbd>F</kbd> Focar</span>
          <span class="footer-key"><kbd>ESC</kbd> Sair</span>
        </div>
      </footer>
    `;

    this.elLiveAnnouncer = this.root.querySelector('#hud-announcer')!;
    this.elSpaceFxLayer = this.root.querySelector('#space-fx-layer')!;
    this.elTransitionBanner = this.root.querySelector('#cockpit-transition')!;
    this.elSpacecraftHud = this.root.querySelector('#spacecraft-hud')!;
    this.elSurfaceCockpitHud = this.root.querySelector('#surface-cockpit-hud')!;
    this.elFlightBoresight = this.root.querySelector('#flight-boresight')!;
    this.elFlightMobileBar = this.root.querySelector('#flight-mobile-bar')!;
    this.elCompassBadge = this.root.querySelector('#compass-badge')!;

    this.elReticle = this.root.querySelector('#target-reticle')!;
    this.elReticleName = this.root.querySelector('#reticle-name')!;
    this.elReticleMeta = this.root.querySelector('#reticle-meta')!;

    this.elTopLed = this.root.querySelector('#top-live-led')!;
    this.elTopClock = this.root.querySelector('#top-clock')!;
    this.elMobileModeBtn = this.root.querySelector('#btn-mobile-mode')!;
    this.elQualityPill = this.root.querySelector('#btn-quality-pill')!;
    this.elTopSearchBtn = this.root.querySelector('#btn-top-search')!;

    this.elModeOrbitBtn = this.root.querySelector('#btn-mode-orbit')!;
    this.elModeSolarBtn = this.root.querySelector('#btn-mode-solar')!;
    this.elModeSurfaceBtn = this.root.querySelector('#btn-mode-surface')!;
    this.elModeFlightBtn = this.root.querySelector('#btn-mode-flight')!;

    this.elLeftRail = this.root.querySelector('#left-mission-rail')!;
    this.elSkyStatusBody = this.root.querySelector('#sky-status-body')!;
    this.elVisiblePlanetsBody = this.root.querySelector('#visible-planets-body')!;

    this.elCatalogDrawer = this.root.querySelector('#drawer-catalog')!;
    this.elCatalogInput = this.root.querySelector('#catalog-search')!;
    this.elCatalogFilters = this.root.querySelector('#catalog-filters')!;
    this.elCatalogList = this.root.querySelector('#catalog-list')!;

    this.elRadarDrawer = this.root.querySelector('#drawer-radar')!;
    this.elRadarCanvas = this.root.querySelector('#polar-radar-canvas')!;
    this.elRadarIssWrap = this.root.querySelector('#radar-iss-track')!;
    this.elRadarIssMetrics = this.root.querySelector('#radar-iss-metrics')!;
    this.elRadarNeoFilters = this.root.querySelector('#radar-neo-filters')!;
    this.elRadarNeoTable = this.root.querySelector('#radar-neo-table')!;
    this.elRadarEphTable = this.root.querySelector('#radar-eph-table')!;

    this.elTimeDrawer = this.root.querySelector('#drawer-time')!;
    this.elTimeBadge = this.root.querySelector('#time-badge')!;
    this.elTimeDisplay = this.root.querySelector('#time-display')!;
    this.elPlayBtn = this.root.querySelector('#btn-time-play')!;
    this.elWarpPills = this.root.querySelector('#warp-pills')!;
    this.elTimeSlider = this.root.querySelector('#time-slider')!;
    this.elDatetimeInput = this.root.querySelector('#datetime-input')!;
    this.elJumpGrid = this.root.querySelector('#jump-grid')!;

    this.elSystemDrawer = this.root.querySelector('#drawer-system')!;
    this.elTierGrid = this.root.querySelector('#tier-grid')!;
    this.elTierDesc = this.root.querySelector('#tier-desc')!;
    this.elTelFps = this.root.querySelector('#tel-fps')!;
    this.elTelDpr = this.root.querySelector('#tel-dpr')!;
    this.elTelDraws = this.root.querySelector('#tel-draws')!;
    this.elTelTris = this.root.querySelector('#tel-tris')!;
    this.elThemePills = this.root.querySelector('#theme-pills')!;
    this.elToggleList = this.root.querySelector('#toggle-list')!;
    this.elCompassBtn = this.root.querySelector('#btn-compass-toggle')!;
    this.elGeoStatus = this.root.querySelector('#geo-status')!;
    this.elInputLat = this.root.querySelector('#input-lat')!;
    this.elInputLon = this.root.querySelector('#input-lon')!;

    this.elInfoCard = this.root.querySelector('#info-card')!;

    this.bindEvents();
  }

  private bindEvents(): void {
    // Dock tabs
    this.root.querySelectorAll<HTMLButtonElement>('[data-dock]').forEach((btn) => {
      const dock = btn.dataset.dock as ActiveDrawer;
      this.elDockTabs.set(dock, btn);
      btn.addEventListener('click', () => {
        if (dock === 'none') {
          this.cb.onCloseDrawer();
        } else {
          this.cb.onToggleDrawer(dock);
        }
      });
    });

    this.root.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => this.cb.onCloseDrawer());
    });

    // Top bar
    this.elMobileModeBtn.addEventListener('click', () => {
      const curr = this.lastState?.cameraMode ?? 'orbit';
      const next: CameraMode =
        curr === 'orbit' ? 'solar' : curr === 'solar' ? 'surface' : 'orbit';
      this.cb.onSetCameraMode(next);
    });

    this.elTopSearchBtn.addEventListener('click', () => {
      this.cb.onToggleDrawer('catalog');
      window.setTimeout(() => this.elCatalogInput.focus(), 60);
    });

    this.elQualityPill.addEventListener('click', () => {
      const curr = this.lastState?.quality ?? 'medium';
      const next: GraphicsTier =
        curr === 'low' ? 'medium' : curr === 'medium' ? 'high' : 'low';
      this.cb.onSetQuality(next);
    });

    // Desktop mode nav
    this.elModeOrbitBtn.addEventListener('click', () => this.cb.onSetCameraMode('orbit'));
    this.elModeSolarBtn.addEventListener('click', () => this.cb.onSetCameraMode('solar'));
    this.elModeSurfaceBtn.addEventListener('click', () => this.cb.onSetCameraMode('surface'));
    this.elModeFlightBtn.addEventListener('click', () => this.cb.onToggleFreeFlight());

    // Flight controls
    const fwd = this.root.querySelector<HTMLButtonElement>('#btn-thrust-fwd')!;
    const rev = this.root.querySelector<HTMLButtonElement>('#btn-thrust-rev')!;
    const bindHold = (btn: HTMLButtonElement, dir: number) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.cb.onThrustHold(dir);
      });
      const stop = () => this.cb.onThrustHold(0);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    };
    bindHold(fwd, 1);
    bindHold(rev, -1);
    this.root.querySelector('#btn-exit-flight')!.addEventListener('click', () => this.cb.onToggleFreeFlight());

    // Catalog search & categories
    this.elCatalogInput.addEventListener('input', () => {
      this.catalogQuery = this.elCatalogInput.value.trim().toLowerCase();
      if (this.lastState) this.renderCatalog(this.lastState);
    });

    const catDefs: Array<{ id: CatalogCategory; label: string }> = [
      { id: 'all', label: 'TODOS' },
      { id: 'planets', label: 'PLANETAS' },
      { id: 'neos', label: 'NEOS' },
      { id: 'deepsky', label: 'PROFUNDO' },
      { id: 'stars', label: 'ESTRELAS' },
      { id: 'craft', label: 'NAVES' },
    ];
    for (const c of catDefs) {
      const btn = el('button', 'filter-pill', c.label);
      btn.type = 'button';
      btn.dataset.cat = c.id;
      btn.addEventListener('click', () => {
        this.catalogCategory = c.id;
        if (this.lastState) this.renderCatalog(this.lastState);
      });
      this.elCatalogFilters.appendChild(btn);
    }

    // Radar click hit-testing
    this.elRadarCanvas.addEventListener('click', (e) => {
      const rect = this.elRadarCanvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      let best: RadarHit | null = null;
      let bestDist = Infinity;
      for (const hit of this.radarHits) {
        const d = Math.hypot(x - hit.x, y - hit.y);
        if (d <= hit.radius && d < bestDist) {
          best = hit;
          bestDist = d;
        }
      }
      if (best) {
        if (best.kind === 'asteroid') {
          this.cb.onFocusAsteroid(best.id.replace('asteroid:', ''));
        } else {
          this.cb.onSelectCatalogTarget(best.id, best.kind);
        }
      }
    });

    this.root.querySelector('#btn-radar-refresh-iss')!.addEventListener('click', () => this.cb.onRefreshIss());

    const neoDefs: Array<{ id: NeoFilter; label: string }> = [
      { id: 'all', label: 'TODOS' },
      { id: 'pha', label: 'PHA' },
      { id: 'visible', label: 'VISÍVEIS' },
    ];
    for (const nf of neoDefs) {
      const btn = el('button', 'filter-pill', nf.label);
      btn.type = 'button';
      btn.dataset.neoFilter = nf.id;
      btn.addEventListener('click', () => {
        this.neoFilter = nf.id;
        if (this.lastState) this.renderRadar(this.lastState);
      });
      this.elRadarNeoFilters.appendChild(btn);
    }

    // Time Warp controls
    this.elPlayBtn.addEventListener('click', () => this.cb.onTogglePlayPause());
    this.root.querySelector('#btn-time-now')!.addEventListener('click', () => this.cb.onResetNow());
    this.root.querySelectorAll<HTMLButtonElement>('[data-step-hours]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onTimeOffsetHours(Number(btn.dataset.stepHours || '0'));
      });
    });
    for (const r of TIME_WARP_RATES) {
      const btn = el('button', 'filter-pill', r.label);
      btn.type = 'button';
      btn.dataset.rate = String(r.multiplier);
      btn.addEventListener('click', () => this.cb.onSetTimeWarpRate(r.multiplier));
      this.elWarpPills.appendChild(btn);
    }
    this.elTimeSlider.addEventListener('input', () => {
      this.cb.onSetSliderHours(Number(this.elTimeSlider.value));
    });
    this.elDatetimeInput.addEventListener('change', () => {
      if (!this.elDatetimeInput.value) return;
      const parsed = new Date(this.elDatetimeInput.value);
      if (Number.isFinite(parsed.getTime())) {
        this.cb.onJumpToDate(parsed);
      }
    });

    // System Dossier: Quality Tiers
    const tiers: GraphicsTier[] = ['low', 'medium', 'high'];
    for (const t of tiers) {
      const prof = GRAPHICS_PROFILES[t];
      const btn = el('button', 'tier-btn');
      btn.type = 'button';
      btn.dataset.tier = t;
      btn.append(el('strong', undefined, prof.shortLabel), el('span', undefined, prof.targetFps === 0 ? 'ON-DEMAND' : `${prof.targetFps} FPS`));
      btn.addEventListener('click', () => this.cb.onSetQuality(t));
      this.elTierGrid.appendChild(btn);
    }

    // System Dossier: Themes
    const themes: Array<{ id: HudTheme; label: string }> = [
      { id: 'dark', label: 'ARC DARK' },
      { id: 'light', label: 'PAPER LIGHT' },
      { id: 'night', label: 'RED NIGHT' },
    ];
    for (const th of themes) {
      const btn = el('button', 'filter-pill', th.label);
      btn.type = 'button';
      btn.dataset.themeOpt = th.id;
      btn.addEventListener('click', () => this.cb.onSetTheme(th.id));
      this.elThemePills.appendChild(btn);
    }

    // Compass & Geolocation
    this.elCompassBtn.addEventListener('click', () => this.cb.onToggleCompass());
    this.root.querySelector('#btn-geolocate')!.addEventListener('click', () => this.cb.onRequestGeolocation());

    const presetGrid = this.root.querySelector('#preset-grid')!;
    for (const city of PRESET_CITIES) {
      const btn = el('button', 'city-chip', city.name);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.cb.onSelectLocation({ ...city });
        this.announce(`Localização definida: ${city.name}`);
      });
      presetGrid.appendChild(btn);
    }

    const form = this.root.querySelector<HTMLFormElement>('#manual-coords-form')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const lat = Number(this.elInputLat.value);
      const lon = Number(this.elInputLon.value);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        this.cb.onSelectLocation({
          name: `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
          lat: Math.max(-90, Math.min(90, lat)),
          lon: Math.max(-180, Math.min(180, lon)),
          elevation: 0,
        });
      }
    });
  }

  public announce(message: string): void {
    this.elLiveAnnouncer.textContent = '';
    window.setTimeout(() => {
      this.elLiveAnnouncer.textContent = message;
    }, 10);
  }

  public focusCatalogSearch(): void {
    this.elCatalogInput.focus();
  }

  private startSpaceFxLoop(): void {
    if (this.reducedMotion) return;
    const classes = ['m-a', 'm-b', 'm-c'];
    const scheduleMeteor = (ms: number) => {
      if (this.meteorTimer !== null) window.clearTimeout(this.meteorTimer);
      this.meteorTimer = window.setTimeout(() => {
        if (this.fxEnabled && !document.hidden) {
          const m = el('div', `fx-meteor ${classes[Math.floor(Math.random() * classes.length)]}`);
          m.addEventListener('animationend', () => m.remove(), { once: true });
          window.setTimeout(() => m.remove(), 1400);
          this.elSpaceFxLayer.appendChild(m);
        }
        scheduleMeteor(4800 + Math.random() * 4200);
      }, ms);
    };
    const scheduleNova = (ms: number) => {
      if (this.novaTimer !== null) window.clearTimeout(this.novaTimer);
      this.novaTimer = window.setTimeout(() => {
        if (this.fxEnabled && !document.hidden) {
          const side = Math.random() > 0.5 ? 'n-left' : 'n-right';
          const n = el('div', `fx-supernova ${side}`);
          n.innerHTML = `<svg viewBox="0 0 56 56" width="56" height="56" fill="none"><circle cx="28" cy="28" r="18" stroke="#00B4D8" stroke-width="1.2"/><path d="M28 6V50M6 28H50" stroke="#EAE6DC" stroke-width="1.2"/><circle cx="28" cy="28" r="3" fill="#FFC400"/></svg>`;
          n.addEventListener('animationend', () => n.remove(), { once: true });
          window.setTimeout(() => n.remove(), 3400);
          this.elSpaceFxLayer.appendChild(n);
        }
        scheduleNova(14_000 + Math.random() * 8000);
      }, ms);
    };
    scheduleMeteor(2200);
    scheduleNova(4500);
  }

  private triggerModeTransition(mode: CameraMode): void {
    if (this.reducedMotion) return;
    const msg =
      mode === 'solar'
        ? 'MODO SOLAR // ORRERY HELIOCÊNTRICO ATIVO'
        : mode === 'surface'
          ? 'MODO SUPERFÍCIE // CÉU 360° ATIVO'
          : 'MODO ÓRBITA // NAVE ESPACIAL ATIVA';
    this.elTransitionBanner.textContent = msg;
    this.elTransitionBanner.classList.remove('hidden', 'active');
    void this.elTransitionBanner.offsetWidth;
    this.elTransitionBanner.classList.add('active');
    if (this.transitionTimer !== null) window.clearTimeout(this.transitionTimer);
    this.transitionTimer = window.setTimeout(() => {
      this.elTransitionBanner.classList.add('hidden');
      this.elTransitionBanner.classList.remove('active');
    }, 900);
  }

  public updateClockOnly(date: Date, isLive: boolean): void {
    this.elTopClock.textContent = date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    this.elTopLed.classList.toggle('live', isLive);
    this.elTimeDisplay.textContent = date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    this.elTimeBadge.classList.toggle('live', isLive);
    this.elTimeBadge.textContent = isLive ? 'AO VIVO' : 'SIMULAÇÃO';
  }

  public updateTelemetryOnly(tel: RenderTelemetry): void {
    this.elTelFps.textContent = tel.fps > 0 ? String(Math.round(tel.fps)) : 'IDLE';
    this.elTelDpr.textContent = tel.dpr.toFixed(2);
    this.elTelDraws.textContent = String(tel.drawCalls);
    this.elTelTris.textContent =
      tel.triangles >= 1000 ? `${(tel.triangles / 1000).toFixed(1)}k` : String(tel.triangles);
  }

  public update(state: HudState): void {
    this.lastState = state;
    if (state.cameraMode !== this.lastCameraMode) {
      this.lastCameraMode = state.cameraMode;
      this.triggerModeTransition(state.cameraMode);
      this.announce(`Modo ${modeLabel(state.cameraMode)}`);
    }

    this.fxEnabled = state.showSpaceFx;
    this.elSpaceFxLayer.classList.toggle('hidden', !state.showSpaceFx);
    if (!state.showSpaceFx) this.elSpaceFxLayer.replaceChildren();

    this.updateClockOnly(state.date, state.isLive);
    this.updateTelemetryOnly(state.telemetry);

    // Top controls
    const isOrbit = state.cameraMode === 'orbit';
    const isSolar = state.cameraMode === 'solar';
    const isSurface = state.cameraMode === 'surface';
    const isFreeFlight = isOrbit && state.flightCamera.freeFlight;

    this.elMobileModeBtn.textContent = modeLabel(state.cameraMode);
    this.elQualityPill.textContent = qualityShort(state.quality);
    this.elQualityPill.dataset.tier = state.quality;

    this.elModeOrbitBtn.classList.toggle('active', isOrbit && !isFreeFlight);
    this.elModeOrbitBtn.setAttribute('aria-pressed', String(isOrbit && !isFreeFlight));
    this.elModeSolarBtn.classList.toggle('active', isSolar);
    this.elModeSolarBtn.setAttribute('aria-pressed', String(isSolar));
    this.elModeSurfaceBtn.classList.toggle('active', isSurface);
    this.elModeSurfaceBtn.setAttribute('aria-pressed', String(isSurface));
    this.elModeFlightBtn.classList.toggle('active', isFreeFlight);
    this.elModeFlightBtn.setAttribute('aria-pressed', String(isFreeFlight));

    this.elSpacecraftHud.classList.toggle('hidden', !isOrbit);
    this.elFlightBoresight.classList.toggle('hidden', !isFreeFlight);
    this.elFlightMobileBar.classList.toggle('hidden', !isFreeFlight);
    this.elSurfaceCockpitHud.classList.toggle('hidden', !isSurface || !state.showCockpit);
    this.elCompassBadge.classList.toggle('hidden', !(isSurface && state.compassActive));

    // Left Mission Rail (hide when catalog/radar drawer open on smaller desktop if needed)
    this.elLeftRail.classList.toggle('hidden', state.activeDrawer === 'radar');

    // Dock tabs & Drawer visibility
    for (const [dock, btn] of this.elDockTabs.entries()) {
      const active = state.activeDrawer === dock;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    this.elCatalogDrawer.classList.toggle('hidden', state.activeDrawer !== 'catalog');
    this.elRadarDrawer.classList.toggle('hidden', state.activeDrawer !== 'radar');
    this.elTimeDrawer.classList.toggle('hidden', state.activeDrawer !== 'time');
    this.elSystemDrawer.classList.toggle('hidden', state.activeDrawer !== 'system');

    // Target Reticle
    const target = state.selectedTarget;
    if (target && target.x >= 0 && target.y >= 0 && target.x <= window.innerWidth && target.y <= window.innerHeight) {
      this.elReticle.classList.remove('hidden');
      this.elReticle.dataset.kind = target.kind;
      this.elReticle.classList.toggle('flip-left', target.x > window.innerWidth - 190);
      this.elReticle.style.transform = `translate3d(${Math.round(target.x)}px, ${Math.round(target.y)}px, 0)`;
      this.elReticleName.textContent = target.name.toUpperCase();
      this.elReticleMeta.textContent =
        isSolar && target.distanceKm !== undefined
          ? `${(target.distanceKm / 1e6).toFixed(1)}M KM`
          : `ALT ${Math.round(target.altitude)}° · AZ ${Math.round(target.azimuth)}°`;
    } else {
      this.elReticle.classList.add('hidden');
    }

    // Throttled refresh of heavy left-rail ephemeris (~1.5s)
    const now = performance.now();
    if (now - this.lastSlowRefreshMs > 1500 || this.elSkyStatusBody.childElementCount === 0) {
      this.lastSlowRefreshMs = now;
      this.renderLeftRail(state);
    }

    // Active drawer rendering
    if (state.activeDrawer === 'catalog') {
      this.renderCatalog(state);
    } else if (state.activeDrawer === 'radar') {
      this.renderRadar(state);
    } else if (state.activeDrawer === 'time') {
      this.renderTimeDrawer(state);
    } else if (state.activeDrawer === 'system') {
      this.renderSystemDrawer(state);
    }

    // Target Inspection Dossier (hidden when another drawer is open on mobile to keep screen clean)
    const showInfo = Boolean(target) && state.activeDrawer === 'none';
    this.elInfoCard.classList.toggle('hidden', !showInfo);
    if (showInfo && target) {
      this.renderInfoDossier(target, state);
    }
  }

  private renderLeftRail(state: HudState): void {
    const twilight = computeSkyTwilightSummary(state.date, state.location);
    this.elSkyStatusBody.replaceChildren();
    const row1 = el('div', 'mission-status-line');
    row1.append(el('span', undefined, state.location.name), el('strong', undefined, twilight.phaseLabel));
    const row2 = el('div', 'mission-status-line');
    row2.append(
      el('span', undefined, 'SOL'),
      el('strong', undefined, `${Math.round(twilight.sunAltitudeDeg)}° · ${formatClockTime(twilight.sunset)}`),
    );
    const row3 = el('div', 'mission-status-line');
    row3.append(
      el('span', undefined, 'LUA CHEIA'),
      el('strong', undefined, twilight.nextFullMoon ? twilight.nextFullMoon.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '--'),
    );
    this.elSkyStatusBody.append(row1, row2, row3);

    // Visible bodies bar chart
    const bodies = getSolarSystemBodies(state.date, state.location);
    const visible = bodies.filter((b) => b.altitude > 0).sort((a, b) => b.altitude - a.altitude).slice(0, 6);
    this.elVisiblePlanetsBody.replaceChildren();
    if (visible.length === 0) {
      this.elVisiblePlanetsBody.appendChild(el('span', 'ivory-note', 'Nenhum astro acima do horizonte.'));
      return;
    }
    for (const b of visible) {
      const row = el('button', 'planet-bar-row');
      row.type = 'button';
      const track = el('div', 'planet-bar-track');
      const fill = el(
        'div',
        b.id === 'Sun' ? 'planet-bar-fill sun' : b.id === 'Moon' ? 'planet-bar-fill moon' : 'planet-bar-fill',
      );
      fill.style.width = `${Math.max(4, Math.min(100, Math.round((b.altitude / 90) * 100)))}%`;
      track.appendChild(fill);
      row.append(
        el('span', undefined, b.name.slice(0, 8)),
        track,
        el('span', undefined, `${Math.round(b.altitude)}°`),
      );
      row.addEventListener('click', () => {
        if (state.cameraMode === 'solar') {
          this.cb.onFocusSolarBody(b.id);
        } else {
          this.cb.onSelectCatalogTarget(`body:${b.id}`, b.id === 'Moon' ? 'moon' : b.id === 'Sun' ? 'star' : 'planet');
        }
      });
      this.elVisiblePlanetsBody.appendChild(row);
    }
  }

  private renderCatalog(state: HudState): void {
    this.elCatalogFilters.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      const active = btn.dataset.cat === this.catalogCategory;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    interface CatEntry {
      id: string;
      name: string;
      meta: string;
      badge: string;
      badgePha?: boolean;
      kind: 'planet' | 'neo' | 'deepsky' | 'star' | 'craft';
      action: () => void;
    }

    const items: CatEntry[] = [];
    const bodies = getSolarSystemBodies(state.date, state.location);

    if (this.catalogCategory === 'all' || this.catalogCategory === 'planets') {
      for (const b of bodies) {
        const meta = SOLAR_BODY_META[b.id];
        items.push({
          id: `body:${b.id}`,
          name: meta?.name ?? b.name,
          meta: `ALT ${Math.round(b.altitude)}° · AZ ${Math.round(b.azimuth)}° ${azimuthToCardinal(b.azimuth)}`,
          badge: b.altitude >= 0 ? 'VISÍVEL' : 'ABAIXO',
          kind: 'planet',
          action: () => {
            if (state.cameraMode === 'solar') this.cb.onFocusSolarBody(b.id);
            else this.cb.onSelectCatalogTarget(`body:${b.id}`, b.id === 'Sun' ? 'star' : b.id === 'Moon' ? 'moon' : 'planet');
            this.cb.onCloseDrawer();
          },
        });
      }
    }

    if (this.catalogCategory === 'all' || this.catalogCategory === 'craft') {
      items.push({
        id: 'iss:25544',
        name: 'ISS — Estação Espacial (25544)',
        meta: state.issFeed.data
          ? `${formatLat(state.issFeed.data.latitude)} ${formatLon(state.issFeed.data.longitude)} · ${Math.round(state.issFeed.data.altitudeKm)} km`
          : 'Telemetria orbital em espera',
        badge: 'LEO',
        kind: 'craft',
        action: () => {
          this.cb.onSelectCatalogTarget('iss:25544', 'iss');
          this.cb.onCloseDrawer();
        },
      });
      items.push({
        id: 'probe:relay-01',
        name: 'Sonda Relay-01 (CAD Sculta)',
        meta: 'Órbita de transferência alta',
        badge: 'SONDA',
        kind: 'craft',
        action: () => {
          this.cb.onSelectCatalogTarget('probe:relay-01', 'iss');
          this.cb.onCloseDrawer();
        },
      });
    }

    if (this.catalogCategory === 'all' || this.catalogCategory === 'deepsky') {
      for (const ds of DEEP_SKY_OBJECTS) {
        items.push({
          id: `deepsky:${ds.id}`,
          name: ds.name,
          meta: `${ds.category} · mag ${ds.magnitude.toFixed(1)}`,
          badge: ds.style.toUpperCase(),
          kind: 'deepsky',
          action: () => {
            this.cb.onSelectCatalogTarget(`deepsky:${ds.id}`, 'deepsky');
            this.cb.onCloseDrawer();
          },
        });
      }
    }

    if (this.catalogCategory === 'all' || this.catalogCategory === 'neos') {
      for (const ast of state.asteroidPositions) {
        items.push({
          id: `asteroid:${ast.item.id}`,
          name: ast.item.name,
          meta: `${formatLightTime(ast.currentDistanceKm)} luz · ${ast.altitude >= 0 ? 'acima' : 'abaixo'}`,
          badge: ast.item.hazardous ? 'PHA' : 'NEO',
          badgePha: ast.item.hazardous,
          kind: 'neo',
          action: () => {
            this.cb.onFocusAsteroid(ast.item.id);
          },
        });
      }
    }

    if (this.catalogCategory === 'all' || this.catalogCategory === 'stars') {
      const named = state.stars
        .filter((s): s is [number, number, number, number, string] => Boolean(s[4]))
        .sort((a, b) => a[2] - b[2])
        .slice(0, 28);
      for (const st of named) {
        items.push({
          id: `star:${st[4]}`,
          name: st[4],
          meta: `Magnitude ${st[2].toFixed(2)} · AR ${st[0].toFixed(1)}h`,
          badge: 'ESTRELA',
          kind: 'star',
          action: () => {
            this.cb.onSelectCatalogTarget(`star:${st[4]}`, 'star');
            this.cb.onCloseDrawer();
          },
        });
      }
    }

    const q = this.catalogQuery;
    const filtered = q
      ? items.filter((i) => i.name.toLowerCase().includes(q) || i.meta.toLowerCase().includes(q))
      : items;

    this.elCatalogList.replaceChildren();
    if (filtered.length === 0) {
      this.elCatalogList.appendChild(el('p', 'ivory-note', 'Nenhum objeto encontrado para esta busca.'));
      return;
    }

    for (const item of filtered.slice(0, 60)) {
      const btn = el('button', 'catalog-item');
      btn.type = 'button';
      const main = el('div', 'catalog-item-main');
      main.append(el('span', 'catalog-item-name', item.name), el('span', 'catalog-item-meta', item.meta));
      const badge = el('span', item.badgePha ? 'catalog-item-badge pha' : 'catalog-item-badge', item.badge);
      btn.append(main, badge);
      btn.addEventListener('click', item.action);
      this.elCatalogList.appendChild(btn);
    }
  }

  private renderRadar(state: HudState): void {
    const bodies: SolarSystemBodyInfo[] = getSolarSystemBodies(state.date, state.location);
    this.radarHits = renderPolarSkyRadar(
      this.elRadarCanvas,
      bodies,
      state.issLook,
      state.asteroidPositions,
      state.theme,
    );

    // ISS Ground Track SVG & Telemetry
    this.elRadarIssWrap.replaceChildren();
    this.elRadarIssMetrics.replaceChildren();
    const iss = state.issFeed.data;
    if (iss) {
      this.elRadarIssWrap.appendChild(
        renderIssGroundTrackSvg(iss.latitude, iss.longitude, state.location.lat, state.location.lon),
      );
      this.elRadarIssMetrics.append(
        makeMetric('LAT / LON', `${formatLat(iss.latitude)} ${formatLon(iss.longitude)}`, true),
        makeMetric('ALTITUDE', `${iss.altitudeKm.toFixed(1)} km`),
        makeMetric('VELOCIDADE', `${Math.round(iss.velocityKmh).toLocaleString('pt-BR')} km/h`),
        makeMetric('VISIBILIDADE', state.issLook ? `${Math.round(state.issLook.altitude)}° ALT` : '--'),
        makeMetric('AZIMUTE', state.issLook ? `${Math.round(state.issLook.azimuth)}° ${azimuthToCardinal(state.issLook.azimuth)}` : '--'),
      );
    } else {
      this.elRadarIssMetrics.appendChild(makeMetric('STATUS', state.issFeed.errorMessage || 'Aguardando telemetria...', true));
    }

    // NEO filter pills
    this.elRadarNeoFilters.querySelectorAll<HTMLButtonElement>('[data-neo-filter]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.neoFilter === this.neoFilter);
    });

    const filteredNeos = state.asteroidPositions.filter((a) => {
      if (this.neoFilter === 'pha') return a.item.hazardous;
      if (this.neoFilter === 'visible') return a.altitude >= 0;
      return true;
    });

    this.elRadarNeoTable.replaceChildren();
    const neoTable = el('table', 'ephemeris-table');
    const nHead = el('thead');
    const nHr = el('tr');
    for (const h of ['OBJETO', 'DIST', 'ALT', 'TIPO']) {
      nHr.appendChild(el('th', undefined, h));
    }
    nHead.appendChild(nHr);
    neoTable.appendChild(nHead);
    const nBody = el('tbody');
    for (const a of filteredNeos.slice(0, 12)) {
      const tr = el('tr', 'clickable-row');
      tr.append(
        el('td', undefined, a.item.name.slice(0, 18)),
        el('td', undefined, `${a.item.missDistanceLunar.toFixed(1)} LD`),
        el('td', undefined, `${Math.round(a.altitude)}°`),
        el('td', undefined, a.item.hazardous ? 'PHA' : 'NEO'),
      );
      tr.addEventListener('click', () => this.cb.onFocusAsteroid(a.item.id));
      nBody.appendChild(tr);
    }
    neoTable.appendChild(nBody);
    this.elRadarNeoTable.appendChild(neoTable);

    // Solar System Ephemeris Matrix
    this.elRadarEphTable.replaceChildren();
    const eTable = el('table', 'ephemeris-table');
    const eHead = el('thead');
    const eHr = el('tr');
    for (const h of ['CORPO', 'ALT', 'AZ', 'MAG']) {
      eHr.appendChild(el('th', undefined, h));
    }
    eHead.appendChild(eHr);
    eTable.appendChild(eHead);
    const eBody = el('tbody');
    for (const b of bodies) {
      const tr = el('tr', 'clickable-row');
      tr.append(
        el('td', undefined, SOLAR_BODY_META[b.id]?.name ?? b.name),
        el('td', undefined, `${Math.round(b.altitude)}°`),
        el('td', undefined, `${Math.round(b.azimuth)}° ${azimuthToCardinal(b.azimuth)}`),
        el('td', undefined, b.magnitude !== undefined ? b.magnitude.toFixed(1) : '--'),
      );
      tr.addEventListener('click', () => {
        if (state.cameraMode === 'solar') this.cb.onFocusSolarBody(b.id);
        else this.cb.onSelectCatalogTarget(`body:${b.id}`, b.id === 'Sun' ? 'star' : b.id === 'Moon' ? 'moon' : 'planet');
        this.cb.onCloseDrawer();
      });
      eBody.appendChild(tr);
    }
    eTable.appendChild(eBody);
    this.elRadarEphTable.appendChild(eTable);
  }

  private renderTimeDrawer(state: HudState): void {
    this.elPlayBtn.textContent = state.isPlaying ? '⏸ PAUSAR' : '▶ PLAY';
    this.elPlayBtn.classList.toggle('active', state.isPlaying);
    this.elPlayBtn.setAttribute('aria-pressed', String(state.isPlaying));
    this.elTimeSlider.value = String(state.sliderHours);
    if (document.activeElement !== this.elDatetimeInput) {
      this.elDatetimeInput.value = toDatetimeLocalValue(state.date);
    }
    this.elWarpPills.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.rate) === state.timeWarpRate);
    });

    const events = computeQuickJumpEvents(state.date, state.location);
    this.elJumpGrid.replaceChildren();
    for (const ev of events) {
      const btn = el('button', 'jump-btn');
      btn.type = 'button';
      btn.append(
        el('span', 'jump-label', ev.label),
        el(
          'span',
          'jump-time',
          ev.time.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
        ),
      );
      btn.addEventListener('click', () => this.cb.onJumpToDate(ev.time));
      this.elJumpGrid.appendChild(btn);
    }
  }

  private renderSystemDrawer(state: HudState): void {
    this.elTierGrid.querySelectorAll<HTMLButtonElement>('[data-tier]').forEach((btn) => {
      const active = btn.dataset.tier === state.quality;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    this.elTierDesc.textContent = getGraphicsProfile(state.quality).description;

    this.elThemePills.querySelectorAll<HTMLButtonElement>('[data-theme-opt]').forEach((btn) => {
      const active = btn.dataset.themeOpt === state.theme;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const toggles: Array<{ label: string; on: boolean; onClick: () => void }> = [
      { label: 'Constelações (C)', on: state.showConstellations, onClick: this.cb.onToggleConstellations },
      { label: 'Grade de coordenadas (G)', on: state.showGrid, onClick: this.cb.onToggleGrid },
      { label: 'Nomes e rótulos (L)', on: state.showLabels, onClick: this.cb.onToggleLabels },
      { label: 'Asteroides NEOs (N)', on: state.showAsteroids, onClick: this.cb.onToggleAsteroidsLayer },
      { label: 'Órbitas solares', on: state.showSolarOrbits, onClick: this.cb.onToggleSolarOrbits },
      { label: 'Efeitos espaciais (X)', on: state.showSpaceFx, onClick: this.cb.onToggleSpaceFx },
      { label: 'Cabine de superfície (H)', on: state.showCockpit, onClick: this.cb.onToggleCockpit },
    ];

    this.elToggleList.replaceChildren();
    for (const t of toggles) {
      const row = el('div', 'toggle-row');
      const pill = el('button', t.on ? 'toggle-pill on' : 'toggle-pill');
      pill.type = 'button';
      pill.setAttribute('aria-pressed', String(t.on));
      if (t.on) {
        pill.append(el('span', 'toggle-check', '✓'), el('span', undefined, 'ON'));
      } else {
        pill.append(el('span', undefined, 'OFF'));
      }
      pill.addEventListener('click', t.onClick);
      row.append(el('span', undefined, t.label), pill);
      this.elToggleList.appendChild(row);
    }

    this.elCompassBtn.disabled = !state.compassSupported;
    this.elCompassBtn.textContent = !state.compassSupported
      ? 'BÚSSOLA INDISPONÍVEL'
      : state.compassActive
        ? 'DESATIVAR BÚSSOLA AR'
        : 'ATIVAR BÚSSOLA AR';

    if (state.geoStatus) {
      this.elGeoStatus.textContent = state.geoStatus;
      this.elGeoStatus.classList.remove('hidden');
    } else {
      this.elGeoStatus.classList.add('hidden');
    }

    if (document.activeElement !== this.elInputLat) {
      this.elInputLat.value = String(state.location.lat.toFixed(2));
    }
    if (document.activeElement !== this.elInputLon) {
      this.elInputLon.value = String(state.location.lon.toFixed(2));
    }
  }

  private renderInfoDossier(target: HitTarget, state: HudState): void {
    this.elInfoCard.replaceChildren();

    const stripe = el('div', 'arc-stripe');
    stripe.append(el('span', 'arc-c'), el('span', 'arc-e'), el('span', 'arc-y'), el('span', 'arc-o'));

    const header = el('div', 'ivory-dossier-header');
    const titleWrap = el('div');
    const eyebrow =
      target.kind === 'asteroid'
        ? 'NEO // APROXIMAÇÃO'
        : target.kind === 'iss'
          ? 'SPACECRAFT // TELEMETRIA'
          : target.kind === 'deepsky'
            ? 'DEEP SKY // CATÁLOGO'
            : 'DOSSIÊ // ALVO ATIVO';
    titleWrap.append(el('span', 'ivory-eyebrow', eyebrow), el('h2', 'ivory-title', target.name));
    const closeBtn = el('button', 'icon-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar dossiê');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => this.cb.onCloseInfo());
    header.append(titleWrap, closeBtn);

    const body = el('div', 'info-card-body');
    const rawBodyId = target.id.startsWith('body:') ? target.id.replace('body:', '') : null;
    const facts = rawBodyId ? PLANET_PHYSICAL_FACTS[rawBodyId] : undefined;

    if (rawBodyId === 'Moon') {
      const headRow = el('div', 'info-head-row');
      const liveMoon = getSolarSystemBodies(state.date, state.location).find((b) => b.id === 'Moon');
      const phaseAngle = liveMoon?.phaseAngleDeg ?? 0;
      const phaseFrac = liveMoon?.phaseFraction ?? 0.5;
      headRow.append(
        renderMoonPhaseSvg(phaseAngle, phaseFrac),
        el('p', 'info-desc', facts?.highlight ?? `Iluminação lunar: ${Math.round(phaseFrac * 100)}%`),
      );
      body.appendChild(headRow);
    } else if (facts) {
      body.appendChild(el('p', 'info-desc', facts.highlight));
    } else if (target.description) {
      body.appendChild(el('p', 'info-desc', target.description));
    }

    const metrics = el('div', 'ivory-metric-grid');
    metrics.append(
      makeIvoryMetric('ALTITUDE', `${target.altitude.toFixed(1)}°`),
      makeIvoryMetric('AZIMUTE', `${target.azimuth.toFixed(1)}° ${azimuthToCardinal(target.azimuth)}`),
    );
    if (target.distanceKm !== undefined) {
      metrics.append(makeIvoryMetric('TEMPO-LUZ', formatLightTime(target.distanceKm)));
    }
    if (target.magnitude !== undefined) {
      metrics.append(makeIvoryMetric('MAGNITUDE', target.magnitude.toFixed(2)));
    }
    if (facts) {
      metrics.append(
        makeIvoryMetric('RAIO MÉDIO', `${facts.radiusKm.toLocaleString('pt-BR')} km`),
        makeIvoryMetric('GRAVIDADE', `${facts.gravityMs2} m/s²`),
        makeIvoryMetric('TEMPERATURA', facts.tempC),
        makeIvoryMetric('LUAS', String(facts.moonsCount)),
      );
    }
    body.appendChild(metrics);

    // 24h visibility sparkline SVG for solar system bodies
    if (rawBodyId && rawBodyId !== 'Earth') {
      const eph = computeBodyEphemeris(rawBodyId, state.date, state.location);
      const wrap = el('div', 'sparkline-wrap');
      wrap.appendChild(renderVisibilitySparklineSvg(eph.altitudeCurve24h, 0));
      body.appendChild(wrap);
    }

    const actions = el('div', 'info-actions');
    if (rawBodyId && rawBodyId !== 'Moon') {
      const solarBtn = el('button', 'cta-yellow', '▸ ORBITAR CORPO');
      solarBtn.type = 'button';
      solarBtn.addEventListener('click', () => this.cb.onFocusSolarBody(rawBodyId));
      actions.appendChild(solarBtn);
    } else if (target.worldPos && state.cameraMode === 'orbit') {
      const flyBtn = el('button', 'cta-yellow', '▸ APROXIMAR NAVE');
      flyBtn.type = 'button';
      flyBtn.addEventListener('click', () => this.cb.onApproachTarget(target));
      actions.appendChild(flyBtn);
    }

    if (target.altitude >= 0 && state.cameraMode !== 'surface') {
      const surfBtn = el('button', 'cta-secondary', 'VER DO CHÃO');
      surfBtn.type = 'button';
      surfBtn.addEventListener('click', () => this.cb.onInspectFromSurface(target));
      actions.appendChild(surfBtn);
    }

    body.appendChild(actions);
    this.elInfoCard.append(stripe, header, body);
  }
}
