import { CameraMode } from '../astronomy/globeMath';
import { HitTarget } from '../astronomy/projection';
import { SatelliteLookAngles } from '../astronomy/satelliteMath';
import { azimuthToCardinal, ObserverLocation } from '../astronomy/skyMath';
import { PRESET_CITIES } from '../config/constants';
import { AsteroidsFeed, IssFeedState } from '../services/spaceFeeds';

export type ActiveDrawer = 'none' | 'location' | 'iss' | 'asteroids';

export interface HudCallbacks {
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleConstellations: () => void;
  onToggleLabels: () => void;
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
  showConstellations: boolean;
  showLabels: boolean;
  selectedTarget: HitTarget | null;
  activeDrawer: ActiveDrawer;
  issFeed: IssFeedState;
  issLook: SatelliteLookAngles | null;
  asteroids: AsteroidsFeed;
}

const ICONS = {
  radar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5" stroke-opacity="0.65"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="16.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4.2" ry="9"/><path d="M3.5 9.5h17M3.5 14.5h17"/></svg>`,
  horizon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17h18"/><path d="M6 17a6 6 0 0 1 12 0"/><circle cx="12" cy="7" r="1.3" fill="currentColor" stroke="none"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6-5.3-6-10.5a6 6 0 1 1 12 0C18 15.7 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2"/></svg>`,
  constellations: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="7" r="1.4" fill="currentColor"/><circle cx="17" cy="6" r="1.4" fill="currentColor"/><circle cx="13" cy="13" r="1.4" fill="currentColor"/><circle cx="7" cy="18" r="1.4" fill="currentColor"/><circle cx="18" cy="17" r="1.4" fill="currentColor"/><path d="M6 7l11-1-4 7-6 5m6-5 5 4"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M12 4v16"/><path d="M9 20h6"/></svg>`,
  iss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M8 7v10M16 7v10M5 9v6M19 9v6"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>`,
  asteroid: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5 19 9l-2 7-7 3.5-5-4.5 2-7.5 7.5-3Z"/><circle cx="10.5" cy="10.5" r="1.2"/><circle cx="14" cy="14" r="0.9"/></svg>`,
  center: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.4L4 8m0-4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16m0 4v-4h-4"/></svg>`,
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
  tile.append(createEl('span', undefined, label), createEl('strong', undefined, value));
  return tile;
}

export class SkyHud {
  private root: HTMLElement;
  private callbacks: HudCallbacks;

  private elLocationBtn!: HTMLButtonElement;
  private elLocationLabel!: HTMLElement;
  private elModeOrbitBtn!: HTMLButtonElement;
  private elModeSurfaceBtn!: HTMLButtonElement;
  private elConstBtn!: HTMLButtonElement;
  private elLabelsBtn!: HTMLButtonElement;
  private elIssBtn!: HTMLButtonElement;
  private elIssDot!: HTMLElement;
  private elAstBtn!: HTMLButtonElement;
  private elAstBadge!: HTMLElement;

  private elLocationDrawer!: HTMLElement;
  private elGeoStatus!: HTMLElement;
  private elIssDrawer!: HTMLElement;
  private elIssContent!: HTMLElement;
  private elAsteroidsDrawer!: HTMLElement;
  private elAsteroidsContent!: HTMLElement;
  private elInfoCard!: HTMLElement;

  private elTimeDisplay!: HTMLElement;
  private elLiveBadge!: HTMLElement;
  private elSlider!: HTMLInputElement;

  private lastAstSignature = '';

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <header class="hud-top">
        <div class="glass-pill brand-pill">
          <span class="brand-mark">${ICONS.radar}</span>
          <span class="brand-name">Sky Radar</span>
          <span class="pill-sep" aria-hidden="true"></span>
          <button type="button" class="pill-btn location-trigger" id="btn-location" aria-label="Selecionar localização">
            <span class="btn-icon">${ICONS.pin}</span>
            <span class="location-text" id="location-label">Teresina, PI</span>
          </button>
        </div>

        <nav class="glass-pill toolbar-pill" aria-label="Ferramentas do céu">
          <button type="button" class="pill-btn" id="btn-mode-orbit" aria-label="Modo Órbita" title="Modo Órbita — Globo 3D (V)">
            <span class="btn-icon">${ICONS.globe}</span>
            <span class="btn-label">Órbita</span>
          </button>
          <button type="button" class="pill-btn" id="btn-mode-surface" aria-label="Modo Superfície" title="Modo Superfície — Céu 360° da sua cidade (V)">
            <span class="btn-icon">${ICONS.horizon}</span>
            <span class="btn-label">Superfície</span>
          </button>
          <span class="pill-sep" aria-hidden="true"></span>
          <button type="button" class="pill-btn" id="btn-constellations" aria-label="Alternar constelações" title="Constelações (C)">
            <span class="btn-icon">${ICONS.constellations}</span>
            <span class="btn-label">Constelações</span>
          </button>
          <button type="button" class="pill-btn" id="btn-labels" aria-label="Alternar nomes" title="Nomes (L)">
            <span class="btn-icon">${ICONS.tag}</span>
            <span class="btn-label">Nomes</span>
          </button>
          <button type="button" class="pill-btn" id="btn-iss" aria-label="Painel da Estação Espacial" title="ISS ao vivo">
            <span class="btn-icon">${ICONS.iss}</span>
            <span class="btn-label">ISS</span>
            <span class="status-dot" id="iss-dot"></span>
          </button>
          <button type="button" class="pill-btn" id="btn-asteroids" aria-label="Painel de asteroides próximos" title="Asteroides próximos">
            <span class="btn-icon">${ICONS.asteroid}</span>
            <span class="btn-label">Asteroides</span>
            <span class="count-chip" id="ast-badge">0</span>
          </button>
          <button type="button" class="pill-btn icon-only" id="btn-reset-view" aria-label="Centralizar visualização" title="Centralizar (R)">
            <span class="btn-icon">${ICONS.center}</span>
          </button>
        </nav>
      </header>

      <section class="glass-sheet drawer-panel hidden" id="drawer-location" aria-label="Local do Observador">
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">Observador</span>
            <h2 class="sheet-title">Localização</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
        </div>
        <button type="button" class="action-btn accent full-width" id="btn-geolocate">
          <span class="btn-icon">${ICONS.pin}</span>
          <span>Usar minha localização (local)</span>
        </button>
        <p class="privacy-note">Processada estritamente em memória local, sem envio a servidores.</p>
        <p class="geo-status hidden" id="geo-status"></p>
        <div class="preset-grid" id="preset-grid"></div>
        <form class="manual-coords" id="manual-coords-form">
          <label class="field-box">
            <span>Lat</span>
            <input type="number" step="0.01" min="-90" max="90" id="input-lat" required />
          </label>
          <label class="field-box">
            <span>Lon</span>
            <input type="number" step="0.01" min="-180" max="180" id="input-lon" required />
          </label>
          <button type="submit" class="action-btn">Aplicar</button>
        </form>
      </section>

      <section class="glass-sheet drawer-panel hidden" id="drawer-iss" aria-label="Telemetria da Estação Espacial">
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">Órbita Baixa · Ao Vivo</span>
            <h2 class="sheet-title">Estação Espacial (ISS)</h2>
          </div>
          <div class="sheet-header-actions">
            <button type="button" class="icon-close" id="btn-refresh-iss" aria-label="Atualizar telemetria ISS" title="Atualizar agora">${ICONS.refresh}</button>
            <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
          </div>
        </div>
        <div id="iss-content"></div>
      </section>

      <section class="glass-sheet drawer-panel drawer-tall hidden" id="drawer-asteroids" aria-label="Asteroides Próximos da Terra">
        <div class="sheet-header">
          <div>
            <span class="sheet-eyebrow">NASA NeoWs · Catálogo Estático</span>
            <h2 class="sheet-title">Asteroides Próximos</h2>
          </div>
          <button type="button" class="icon-close" data-close-drawer aria-label="Fechar painel">${ICONS.close}</button>
        </div>
        <div class="asteroids-body" id="asteroids-content"></div>
      </section>

      <aside class="glass-sheet info-card hidden" id="info-card" aria-label="Ficha técnica do astro"></aside>

      <footer class="hud-bottom">
        <div class="glass-pill time-dock">
          <div class="time-row-top">
            <div class="time-status">
              <span class="live-badge" id="live-badge">
                <span class="live-pulse"></span>
                <span id="live-badge-text">AO VIVO</span>
              </span>
              <time class="time-display" id="time-display"></time>
            </div>
            <button type="button" class="action-btn small accent" id="btn-now">Agora</button>
          </div>
          <div class="time-row-controls">
            <button type="button" class="step-btn" data-delta="-24">-1d</button>
            <button type="button" class="step-btn" data-delta="-1">-1h</button>
            <input type="range" id="time-slider" min="-12" max="12" step="0.25" value="0" aria-label="Ajustar horas" />
            <button type="button" class="step-btn" data-delta="1">+1h</button>
            <button type="button" class="step-btn" data-delta="24">+1d</button>
          </div>
        </div>
        <p class="credits-line">
          Three.js (MIT) · astronomy-engine (MIT) · Catálogo estelar (CC BY-SA 4.0) · Natural Earth (domínio público) · NASA Open Data (projeto independente) · Localização 100% local
        </p>
      </footer>
    `;

    this.elLocationBtn = this.root.querySelector('#btn-location')!;
    this.elLocationLabel = this.root.querySelector('#location-label')!;
    this.elModeOrbitBtn = this.root.querySelector('#btn-mode-orbit')!;
    this.elModeSurfaceBtn = this.root.querySelector('#btn-mode-surface')!;
    this.elConstBtn = this.root.querySelector('#btn-constellations')!;
    this.elLabelsBtn = this.root.querySelector('#btn-labels')!;
    this.elIssBtn = this.root.querySelector('#btn-iss')!;
    this.elIssDot = this.root.querySelector('#iss-dot')!;
    this.elAstBtn = this.root.querySelector('#btn-asteroids')!;
    this.elAstBadge = this.root.querySelector('#ast-badge')!;

    this.elLocationDrawer = this.root.querySelector('#drawer-location')!;
    this.elGeoStatus = this.root.querySelector('#geo-status')!;
    this.elIssDrawer = this.root.querySelector('#drawer-iss')!;
    this.elIssContent = this.root.querySelector('#iss-content')!;
    this.elAsteroidsDrawer = this.root.querySelector('#drawer-asteroids')!;
    this.elAsteroidsContent = this.root.querySelector('#asteroids-content')!;
    this.elInfoCard = this.root.querySelector('#info-card')!;

    this.elTimeDisplay = this.root.querySelector('#time-display')!;
    this.elLiveBadge = this.root.querySelector('#live-badge')!;
    this.elSlider = this.root.querySelector('#time-slider')!;

    this.elLocationBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('location'));
    this.elIssBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('iss'));
    this.elAstBtn.addEventListener('click', () => this.callbacks.onToggleDrawer('asteroids'));

    this.elModeOrbitBtn.addEventListener('click', () => this.callbacks.onSetCameraMode('orbit'));
    this.elModeSurfaceBtn.addEventListener('click', () => this.callbacks.onSetCameraMode('surface'));
    this.elConstBtn.addEventListener('click', () => this.callbacks.onToggleConstellations());
    this.elLabelsBtn.addEventListener('click', () => this.callbacks.onToggleLabels());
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

  public update(state: HudState): void {
    this.elLocationLabel.textContent = state.location.name;
    const isOrbit = state.cameraMode === 'orbit';
    this.elModeOrbitBtn.classList.toggle('active', isOrbit);
    this.elModeOrbitBtn.setAttribute('aria-pressed', String(isOrbit));
    this.elModeSurfaceBtn.classList.toggle('active', !isOrbit);
    this.elModeSurfaceBtn.setAttribute('aria-pressed', String(!isOrbit));
    this.elConstBtn.classList.toggle('active', state.showConstellations);
    this.elConstBtn.setAttribute('aria-pressed', String(state.showConstellations));
    this.elLabelsBtn.classList.toggle('active', state.showLabels);
    this.elLabelsBtn.setAttribute('aria-pressed', String(state.showLabels));

    this.elLocationBtn.classList.toggle('active', state.activeDrawer === 'location');
    this.elIssBtn.classList.toggle('active', state.activeDrawer === 'iss');
    this.elAstBtn.classList.toggle('active', state.activeDrawer === 'asteroids');

    this.elLocationDrawer.classList.toggle('hidden', state.activeDrawer !== 'location');
    this.elIssDrawer.classList.toggle('hidden', state.activeDrawer !== 'iss');
    this.elAsteroidsDrawer.classList.toggle('hidden', state.activeDrawer !== 'asteroids');

    this.elIssDot.dataset.status = state.issFeed.status;
    this.elAstBadge.textContent = String(state.asteroids.count);

    const inputLat = this.root.querySelector('#input-lat') as HTMLInputElement;
    const inputLon = this.root.querySelector('#input-lon') as HTMLInputElement;
    if (document.activeElement !== inputLat && document.activeElement !== inputLon) {
      inputLat.value = state.location.lat.toFixed(2);
      inputLon.value = state.location.lon.toFixed(2);
    }

    this.elGeoStatus.textContent = state.geoStatus || '';
    this.elGeoStatus.classList.toggle('hidden', !state.geoStatus);

    this.elTimeDisplay.textContent = state.date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    this.elLiveBadge.classList.toggle('live', state.isLive);
    this.root.querySelector('#live-badge-text')!.textContent = state.isLive
      ? 'AO VIVO'
      : 'SIMULAÇÃO';
    this.elSlider.value = String(state.sliderHours);

    this.renderIssDrawer(state.issFeed, state.issLook);
    this.renderAsteroidsDrawer(state.asteroids);
    this.renderInfoCard(state.selectedTarget);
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
      ? 'Acima do horizonte (visível no radar)'
      : 'Abaixo do horizonte (direção marcada na borda)';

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
      createMetricTile('Altitude Orbital', `${d.altitudeKm.toFixed(1)} km`),
      createMetricTile('Velocidade', `${Math.round(d.velocityKmh).toLocaleString('pt-BR')} km/h`),
      createMetricTile('Latitude / Longitude', `${d.latitude.toFixed(2)}°, ${d.longitude.toFixed(2)}°`),
      createMetricTile(
        'Distância de você',
        `${look ? Math.round(look.slantRangeKm).toLocaleString('pt-BR') : '--'} km`,
      ),
      createMetricTile('Elevação local', `${look ? look.altitude.toFixed(1) : '--'}°`),
      createMetricTile(
        'Azimute local',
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

  private renderAsteroidsDrawer(feed: AsteroidsFeed): void {
    const signature = `${feed.source}:${feed.updatedAt ?? ''}:${feed.count}`;
    if (signature === this.lastAstSignature) return;
    this.lastAstSignature = signature;

    const container = this.elAsteroidsContent;
    container.replaceChildren();

    if (feed.items.length === 0) {
      const empty = createEl('div', 'empty-state');
      empty.append(
        createEl('p', undefined, 'Nenhum asteroide carregado no catálogo estático.'),
        createEl(
          'p',
          'muted-text',
          'O arquivo public/data/asteroids.json é atualizado diariamente via GitHub Actions.',
        ),
      );
      container.appendChild(empty);
      return;
    }

    const hazardousCount = feed.items.filter((i) => i.hazardous).length;
    const sourceText =
      feed.source === 'nasa-neows'
        ? `Sincronizado NASA NeoWs${feed.updatedAt ? ` · ${new Date(feed.updatedAt).toLocaleDateString('pt-BR')}` : ''}`
        : 'Dados locais de exemplo (aguardando sync diário no GitHub Actions)';

    const summary = createEl('div', 'neo-summary');
    summary.append(
      createMetricTile('Monitorados', String(feed.count)),
      createMetricTile('Potenc. Perigosos', String(hazardousCount)),
    );
    container.appendChild(summary);
    container.appendChild(createEl('p', 'muted-text neo-source', sourceText));

    const list = createEl('div', 'neo-list');
    for (const item of feed.items) {
      const card = createEl('article', 'neo-item');
      const head = createEl('div', 'neo-head');
      head.appendChild(createEl('strong', 'neo-name', item.name));
      if (item.hazardous) {
        head.appendChild(createEl('span', 'chip badge-amber', 'PHA'));
      }
      card.appendChild(head);
      card.appendChild(createEl('div', 'neo-sub', `Aproximação: ${item.closeApproachDate}`));

      const metrics = createEl('div', 'neo-metrics');
      const line1 = createEl('span');
      line1.append(
        'Distância: ',
        createEl('strong', undefined, `${item.missDistanceLunar.toFixed(2)} LD`),
        ` (${Math.round(item.missDistanceKm).toLocaleString('pt-BR')} km)`,
      );
      const line2 = createEl('span');
      line2.append(
        'Diâmetro: ',
        createEl('strong', undefined, `${Math.round(item.diameterMinM)}–${Math.round(item.diameterMaxM)} m`),
        ' · Vel: ',
        createEl('strong', undefined, `${Math.round(item.velocityKmh).toLocaleString('pt-BR')} km/h`),
      );
      metrics.append(line1, line2);
      card.appendChild(metrics);
      list.appendChild(card);
    }

    container.appendChild(list);
  }

  private renderInfoCard(target: HitTarget | null): void {
    if (!target) {
      this.elInfoCard.classList.add('hidden');
      this.elInfoCard.replaceChildren();
      return;
    }

    const kindLabel =
      target.kind === 'iss'
        ? 'Estação Espacial'
        : target.kind === 'moon'
          ? 'Satélite Natural'
          : target.kind === 'planet'
            ? 'Planeta'
            : target.id === 'body:Sun'
              ? 'Estrela (Sol)'
              : 'Estrela';

    const header = createEl('div', 'sheet-header');
    const titleWrap = createEl('div');
    titleWrap.append(
      createEl('span', 'sheet-eyebrow', kindLabel),
      createEl('h2', 'sheet-title', target.name),
    );
    const closeBtn = createEl('button', 'icon-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar ficha');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', () => this.callbacks.onCloseInfo());
    header.append(titleWrap, closeBtn);

    const grid = createEl('div', 'metric-grid');
    grid.append(
      createMetricTile('Altitude', `${target.altitude.toFixed(1)}°`),
      createMetricTile('Azimute', `${target.azimuth.toFixed(1)}° (${azimuthToCardinal(target.azimuth)})`),
    );

    if (target.kind === 'iss') {
      if (target.distanceKm !== undefined) {
        grid.appendChild(
          createMetricTile('Distância', `${Math.round(target.distanceKm).toLocaleString('pt-BR')} km`),
        );
      }
      if (target.velocityKmh !== undefined) {
        grid.appendChild(
          createMetricTile('Velocidade', `${Math.round(target.velocityKmh).toLocaleString('pt-BR')} km/h`),
        );
      }
      if (target.orbitalAltKm !== undefined) {
        grid.appendChild(
          createMetricTile('Alt. Orbital', `${target.orbitalAltKm.toFixed(1)} km`),
        );
      }
    } else {
      grid.appendChild(createMetricTile('Magnitude', target.magnitude.toFixed(2)));
      if (target.distanceKm !== undefined) {
        grid.appendChild(
          createMetricTile('Distância', `${Math.round(target.distanceKm).toLocaleString('pt-BR')} km`),
        );
      } else if (target.distanceAu !== undefined) {
        grid.appendChild(createMetricTile('Distância', `${target.distanceAu.toFixed(3)} UA`));
      }
      if (target.phaseName) {
        grid.appendChild(
          createMetricTile(
            'Fase Lunar',
            `${target.phaseName} (${Math.round((target.phaseFraction ?? 0) * 100)}%)`,
            true,
          ),
        );
      }
    }

    this.elInfoCard.replaceChildren(header, grid);
    this.elInfoCard.classList.remove('hidden');
  }
}
