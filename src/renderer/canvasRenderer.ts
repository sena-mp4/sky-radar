import {
  getHorizonScale,
  HitTarget,
  projectAltAz,
  Viewport,
} from '../astronomy/projection';
import { IssTelemetry, SatelliteLookAngles } from '../astronomy/satelliteMath';
import {
  bvToColor,
  computeSkyContext,
  Constellation,
  fastRaDecToAltAz,
  getSolarSystemBodies,
  ObserverLocation,
  SolarSystemBodyInfo,
  StarRecord,
} from '../astronomy/skyMath';
import { MAX_DPR } from '../config/constants';

export interface IssRenderSample {
  telemetry: IssTelemetry;
  look: SatelliteLookAngles;
}

export interface RenderState {
  date: Date;
  location: ObserverLocation;
  stars: StarRecord[];
  constellations: Constellation[];
  showConstellations: boolean;
  showLabels: boolean;
  selectedId: string | null;
  viewport: Viewport;
  iss: IssRenderSample | null;
}

export class SkyCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dirty = true;
  private rafPending = false;
  private getState: () => RenderState;
  private onTargetsUpdated: (targets: HitTarget[]) => void;

  constructor(
    canvas: HTMLCanvasElement,
    getState: () => RenderState,
    onTargetsUpdated: (targets: HitTarget[]) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Contexto Canvas 2D indisponível neste navegador.');
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.getState = getState;
    this.onTargetsUpdated = onTargetsUpdated;
  }

  /** Marks canvas dirty and schedules a single frame without running a 60fps loop. */
  public requestRender(): void {
    this.dirty = true;
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      if (this.dirty) {
        this.dirty = false;
        this.renderNow();
      }
    });
  }

  public resize(): { width: number; height: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(320, window.innerHeight);

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.requestRender();
    return { width, height };
  }

  private renderNow(): void {
    const state = this.getState();
    const { viewport: vp, date, location } = state;
    const ctx = this.ctx;

    const bodies = getSolarSystemBodies(date, location);
    const sun = bodies.find((b) => b.id === 'Sun');
    const sunAlt = sun ? sun.altitude : -30;

    // 1. Deep obsidian space backdrop
    ctx.fillStyle = '#03060f';
    ctx.fillRect(0, 0, vp.width, vp.height);

    const scale = getHorizonScale(vp);
    const cx = vp.width / 2 + vp.panX * scale;
    const cy = vp.height / 2 + vp.panY * scale;

    // 2. Sky dome clipped to horizon circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, scale, 0, Math.PI * 2);
    ctx.clip();

    const skyGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale);
    if (sunAlt > 5) {
      skyGrad.addColorStop(0, '#103563');
      skyGrad.addColorStop(0.72, '#1d508d');
      skyGrad.addColorStop(1, '#396ca8');
    } else if (sunAlt > -6) {
      skyGrad.addColorStop(0, '#0a1632');
      skyGrad.addColorStop(0.72, '#16254a');
      skyGrad.addColorStop(1, '#3a2d4c');
    } else if (sunAlt > -18) {
      skyGrad.addColorStop(0, '#050b1a');
      skyGrad.addColorStop(0.78, '#0a142d');
      skyGrad.addColorStop(1, '#122244');
    } else {
      skyGrad.addColorStop(0, '#030712');
      skyGrad.addColorStop(0.72, '#060d1f');
      skyGrad.addColorStop(1, '#0b1733');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, vp.width, vp.height);

    // Subtle dashed altitude rings (30° and 60°) + azimuth crosslines
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 179, 224, 0.1)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);
    for (const alt of [30, 60]) {
      const r = Math.tan(((90 - alt) * Math.PI) / 360) * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Degree cues on north meridian
    ctx.font = '10px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(148, 179, 224, 0.34)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const alt of [30, 60]) {
      const r = Math.tan(((90 - alt) * Math.PI) / 360) * scale;
      ctx.fillText(`${alt}°`, cx, cy - r - 3);
    }

    // Zenith hairline reticle
    ctx.strokeStyle = 'rgba(148, 179, 224, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();
    ctx.restore();

    const skyCtx = computeSkyContext(date, location);
    const targets: HitTarget[] = [];
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const pendingConstLabels: { name: string; x: number; y: number }[] = [];
    const pendingStarLabels: {
      name: string;
      x: number;
      y: number;
      alpha: number;
    }[] = [];

    const tryPlaceLabel = (
      text: string,
      x: number,
      y: number,
      align: 'left' | 'center',
      font: string,
      fillStyle: string,
      alpha: number,
    ): void => {
      ctx.save();
      ctx.font = font;
      const w = ctx.measureText(text).width;
      const h = 12;
      const x1 = align === 'center' ? x - w / 2 - 2 : x - 2;
      const x2 = align === 'center' ? x + w / 2 + 2 : x + w + 2;
      const y1 = y - h / 2 - 1;
      const y2 = y + h / 2 + 1;

      for (const box of placedBoxes) {
        if (x1 < box.x2 && x2 > box.x1 && y1 < box.y2 && y2 > box.y1) {
          ctx.restore();
          return;
        }
      }

      placedBoxes.push({ x1, y1, x2, y2 });
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fillStyle;
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y);
      ctx.restore();
    };

    // 3. Constellation lines
    if (state.showConstellations && state.constellations.length > 0) {
      ctx.strokeStyle =
        sunAlt > 0 ? 'rgba(203, 224, 255, 0.15)' : 'rgba(125, 180, 255, 0.24)';
      ctx.lineWidth = 0.95;
      ctx.beginPath();

      for (const constellation of state.constellations) {
        let sumX = 0;
        let sumY = 0;
        let count = 0;

        for (const [ra1, dec1, ra2, dec2] of constellation.lines) {
          const h1 = fastRaDecToAltAz(skyCtx, ra1, dec1);
          const h2 = fastRaDecToAltAz(skyCtx, ra2, dec2);
          if (h1.altitude < -2 && h2.altitude < -2) continue;

          const p1 = projectAltAz(h1.altitude, h1.azimuth, vp);
          const p2 = projectAltAz(h2.altitude, h2.azimuth, vp);
          if (!Number.isFinite(p1.x) || !Number.isFinite(p2.x)) continue;

          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);

          if (p1.aboveHorizon) {
            sumX += p1.x;
            sumY += p1.y;
            count++;
          }
        }

        if (state.showLabels && count > 0) {
          pendingConstLabels.push({
            name: constellation.name,
            x: sumX / count,
            y: sumY / count - 8,
          });
        }
      }
      ctx.stroke();
    }

    // 4. Stars (concentric circles only, NO shadowBlur)
    const starAlphaScale = sunAlt > 5 ? 0.14 : sunAlt > -6 ? 0.52 : 1;
    const maxVisibleMag = vp.zoom >= 2.1 ? 6.0 : vp.zoom >= 1.3 ? 5.3 : 4.7;

    for (let i = 0; i < state.stars.length; i++) {
      const star = state.stars[i];
      const mag = star[2];
      if (mag > maxVisibleMag) continue;

      const hor = fastRaDecToAltAz(skyCtx, star[0], star[1]);
      if (hor.altitude < 0) continue;

      const p = projectAltAz(hor.altitude, hor.azimuth, vp);
      if (!p.visible) continue;
      if (p.x < -12 || p.x > vp.width + 12 || p.y < -12 || p.y > vp.height + 12) {
        continue;
      }

      const radius = Math.max(
        0.6,
        (3.15 - mag * 0.47) * Math.min(1.38, 0.85 + vp.zoom * 0.12),
      );
      const alpha = Math.min(1, Math.max(0.22, (1.14 - mag * 0.14) * starAlphaScale));
      const color = bvToColor(star[3]);

      if (mag < 1.5) {
        ctx.fillStyle = color;
        ctx.globalAlpha = alpha * 0.11;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 3.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();

      const starName = star[4];
      if (starName) {
        targets.push({
          id: `star:${starName}`,
          name: starName,
          kind: 'star',
          x: p.x,
          y: p.y,
          altitude: hor.altitude,
          azimuth: hor.azimuth,
          magnitude: mag,
        });

        if (state.showLabels && (mag <= 1.75 || vp.zoom >= 1.8)) {
          pendingStarLabels.push({
            name: starName,
            x: p.x + radius + 5,
            y: p.y,
            alpha: 0.78 * starAlphaScale,
          });
        }
      }
    }
    ctx.globalAlpha = 1;

    // 5. Solar system bodies (highest label priority)
    for (const body of bodies) {
      if (body.altitude < 0) continue;
      const p = projectAltAz(body.altitude, body.azimuth, vp);
      if (!p.visible) continue;

      this.drawSolarBody(ctx, body, p.x, p.y);
      if (state.showLabels) {
        tryPlaceLabel(
          body.name,
          p.x + body.radius + 6,
          p.y,
          'left',
          '600 11.5px system-ui, -apple-system, sans-serif',
          body.color,
          1,
        );
      }

      targets.push({
        id: `body:${body.id}`,
        name: body.name,
        kind: body.kind,
        x: p.x,
        y: p.y,
        altitude: body.altitude,
        azimuth: body.azimuth,
        magnitude: body.magnitude,
        distanceAu: body.distanceAu,
        distanceKm: body.distanceKm,
        phaseName: body.phaseName,
        phaseFraction: body.phaseFraction,
      });
    }

    // 6. Live ISS marker if above horizon
    if (state.iss && state.iss.look.visibleAboveHorizon) {
      const { telemetry, look } = state.iss;
      const p = projectAltAz(look.altitude, look.azimuth, vp);
      if (p.visible) {
        this.drawIssMarker(ctx, p.x, p.y);
        if (state.showLabels) {
          tryPlaceLabel(
            'ISS',
            p.x + 10,
            p.y,
            'left',
            '600 11px system-ui, -apple-system, sans-serif',
            '#6ee7b7',
            1,
          );
        }
        targets.push({
          id: 'iss:25544',
          name: 'Estação Espacial (ISS)',
          kind: 'iss',
          x: p.x,
          y: p.y,
          altitude: look.altitude,
          azimuth: look.azimuth,
          magnitude: -2.5,
          distanceKm: look.slantRangeKm,
          velocityKmh: telemetry.velocityKmh,
          orbitalAltKm: telemetry.altitudeKm,
          visibility: telemetry.visibility,
        });
      }
    }

    // Place star labels, then constellation labels without overlapping higher-priority labels
    if (state.showLabels) {
      for (const sl of pendingStarLabels) {
        tryPlaceLabel(
          sl.name,
          sl.x,
          sl.y,
          'left',
          '11px system-ui, -apple-system, sans-serif',
          '#dbe7ff',
          sl.alpha,
        );
      }
      for (const cl of pendingConstLabels) {
        tryPlaceLabel(
          cl.name,
          cl.x,
          cl.y,
          'center',
          '500 10.5px system-ui, -apple-system, sans-serif',
          'rgba(148, 192, 248, 0.5)',
          1,
        );
      }
    }

    // 7. Segmented selection reticle
    if (state.selectedId) {
      const selected = targets.find((t) => t.id === state.selectedId);
      if (selected) {
        this.drawSelectionReticle(ctx, selected.x, selected.y);
      }
    }

    ctx.restore(); // End horizon clip

    // 8. Horizon perimeter ring + precision compass ticks
    ctx.strokeStyle = 'rgba(125, 185, 255, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 179, 224, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 15) {
      const angle = ((deg - vp.rotationDeg) * Math.PI) / 180;
      const isMajor = deg % 45 === 0;
      const rIn = scale;
      const rOut = scale + (isMajor ? 6 : 3);
      ctx.moveTo(cx - rIn * Math.sin(angle), cy - rIn * Math.cos(angle));
      ctx.lineTo(cx - rOut * Math.sin(angle), cy - rOut * Math.cos(angle));
    }
    ctx.stroke();

    // Bearing indicator if ISS is currently below horizon
    if (state.iss && !state.iss.look.visibleAboveHorizon) {
      const angle = ((state.iss.look.azimuth - vp.rotationDeg) * Math.PI) / 180;
      const bx = cx - (scale + 5) * Math.sin(angle);
      const by = cy - (scale + 5) * Math.cos(angle);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
      if (state.showLabels) {
        const lx = cx - (scale + 22) * Math.sin(angle);
        const ly = cy - (scale + 22) * Math.cos(angle);
        ctx.font = '600 9.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(52, 211, 153, 0.75)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ISS', lx, ly);
      }
    }

    // 9. Cardinal directions (N top, L left, S bottom, O right)
    const cardinals: { label: string; az: number }[] = [
      { label: 'N', az: 0 },
      { label: 'L', az: 90 },
      { label: 'S', az: 180 },
      { label: 'O', az: 270 },
    ];

    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const c of cardinals) {
      const angle = ((c.az - vp.rotationDeg) * Math.PI) / 180;
      const r = scale + 18;
      const lx = cx - r * Math.sin(angle);
      const ly = cy - r * Math.cos(angle);
      ctx.fillStyle = c.label === 'N' ? '#fb7185' : '#94a3b8';
      ctx.fillText(c.label, lx, ly);
    }

    this.onTargetsUpdated(targets);
  }

  private drawIssMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
  ): void {
    // Concentric emerald glow (NO shadowBlur)
    ctx.fillStyle = '#34d399';
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Minimalist satellite silhouette
    ctx.strokeStyle = '#6ee7b7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 7, y);
    ctx.lineTo(x + 7, y);
    ctx.moveTo(x - 5, y - 3.5);
    ctx.lineTo(x - 5, y + 3.5);
    ctx.moveTo(x + 5, y - 3.5);
    ctx.lineTo(x + 5, y + 3.5);
    ctx.stroke();

    ctx.fillStyle = '#ecfdf5';
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawSelectionReticle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
  ): void {
    const r = 15;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const start = i * (Math.PI / 2) + 0.25;
      const end = (i + 1) * (Math.PI / 2) - 0.25;
      ctx.beginPath();
      ctx.arc(x, y, r, start, end);
      ctx.stroke();
    }
  }

  private drawSolarBody(
    ctx: CanvasRenderingContext2D,
    body: SolarSystemBodyInfo,
    x: number,
    y: number,
  ): void {
    const r = body.radius;

    // Concentric glow (NO shadowBlur)
    ctx.fillStyle = body.color;
    ctx.globalAlpha = body.id === 'Sun' ? 0.14 : 0.12;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = body.id === 'Sun' ? 0.28 : 0.22;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (body.id === 'Moon') {
      this.drawMoonPhase(ctx, x, y, r, body.phaseAngleDeg ?? 180);
    } else {
      ctx.fillStyle = body.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      if (body.id === 'Saturn') {
        ctx.strokeStyle = 'rgba(231, 210, 155, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.9, r * 0.55, -0.3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private drawMoonPhase(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    phaseAngleDeg: number,
  ): void {
    ctx.fillStyle = '#1f293d';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const angle = ((phaseAngleDeg % 360) + 360) % 360;
    const rad = (angle * Math.PI) / 180;
    const waxing = angle < 180;
    const terminatorX = Math.cos(rad) * r;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#eef2ff';
    ctx.beginPath();
    if (waxing) {
      ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, false);
    } else {
      ctx.arc(x, y, r, Math.PI / 2, -Math.PI / 2, false);
    }
    ctx.ellipse(
      x,
      y,
      Math.max(0.5, Math.abs(terminatorX)),
      r,
      0,
      Math.PI / 2,
      -Math.PI / 2,
      waxing ? terminatorX < 0 : terminatorX > 0,
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
