import type { AsteroidRealtimePosition } from '../astronomy/asteroidMath';
import type { SatelliteLookAngles } from '../astronomy/satelliteMath';
import type { SolarSystemBodyInfo } from '../astronomy/skyMath';

export type HudTheme = 'dark' | 'light' | 'night' | 'papercraft';

export interface RadarHit {
  id: string;
  label: string;
  kind: 'body' | 'iss' | 'asteroid';
  x: number;
  y: number;
  radius: number;
  altitudeDeg: number;
  azimuthDeg: number;
}

interface RadarPalette {
  bg: string;
  ring: string;
  ringStrong: string;
  crosshair: string;
  label: string;
  cardinalN: string;
  cardinal: string;
  sweepFill: string;
  sweepEdge: string;
  sun: string;
  moon: string;
  planet: string;
  iss: string;
  neo: string;
  neoPha: string;
  inkOnLight: string;
}

function getRadarPalette(theme: HudTheme): RadarPalette {
  if (theme === 'light') {
    return {
      bg: '#EAE3D5',
      ring: 'rgba(18, 20, 26, 0.22)',
      ringStrong: 'rgba(18, 20, 26, 0.55)',
      crosshair: 'rgba(18, 20, 26, 0.16)',
      label: '#3A3731',
      cardinalN: '#C94112',
      cardinal: '#12141A',
      sweepFill: 'rgba(0, 140, 175, 0.12)',
      sweepEdge: 'rgba(0, 140, 175, 0.55)',
      sun: '#C78A00',
      moon: '#57534A',
      planet: '#007C99',
      iss: '#138564',
      neo: '#9E6800',
      neoPha: '#C94112',
      inkOnLight: '#12141A',
    };
  }
  if (theme === 'papercraft') {
    return {
      bg: '#EAE0CE',
      ring: 'rgba(43, 33, 24, 0.24)',
      ringStrong: 'rgba(43, 33, 24, 0.68)',
      crosshair: 'rgba(43, 33, 24, 0.16)',
      label: '#5E4E3E',
      cardinalN: '#B84A2D',
      cardinal: '#2B2118',
      sweepFill: 'rgba(44, 94, 138, 0.13)',
      sweepEdge: 'rgba(44, 94, 138, 0.62)',
      sun: '#C88A2E',
      moon: '#6B5A48',
      planet: '#2C5E8A',
      iss: '#2A7A68',
      neo: '#9E681E',
      neoPha: '#B84A2D',
      inkOnLight: '#2B2118',
    };
  }
  if (theme === 'night') {
    return {
      bg: '#100303',
      ring: 'rgba(255, 72, 48, 0.24)',
      ringStrong: 'rgba(255, 72, 48, 0.58)',
      crosshair: 'rgba(255, 72, 48, 0.16)',
      label: '#CC4A3A',
      cardinalN: '#FF5A40',
      cardinal: '#E0604E',
      sweepFill: 'rgba(255, 68, 42, 0.12)',
      sweepEdge: 'rgba(255, 92, 66, 0.55)',
      sun: '#FF7052',
      moon: '#E68A75',
      planet: '#FF5038',
      iss: '#FF8A65',
      neo: '#CC4832',
      neoPha: '#FF3624',
      inkOnLight: '#FFD2C8',
    };
  }
  return {
    bg: '#0E1219',
    ring: 'rgba(234, 230, 220, 0.16)',
    ringStrong: 'rgba(0, 180, 216, 0.48)',
    crosshair: 'rgba(234, 230, 220, 0.11)',
    label: '#8A93A3',
    cardinalN: '#E85A24',
    cardinal: '#EAE6DC',
    sweepFill: 'rgba(0, 180, 216, 0.10)',
    sweepEdge: 'rgba(0, 180, 216, 0.55)',
    sun: '#FFC400',
    moon: '#F4EFE6',
    planet: '#00B4D8',
    iss: '#2EC4B6',
    neo: '#E8B024',
    neoPha: '#E85A24',
    inkOnLight: '#EAE6DC',
  };
}

/**
 * Projects (azimuthDeg, altitudeDeg) onto a polar sky radar circle.
 * Convention: North (-Z / 0 deg) at top, East (90 deg) at LEFT (sky chart viewed from below looking up!).
 */
function projectPolar(
  cx: number,
  cy: number,
  radius: number,
  azimuthDeg: number,
  altitudeDeg: number,
): { x: number; y: number } {
  const rNorm = Math.max(0, Math.min(1, (90 - altitudeDeg) / 90));
  const r = rNorm * radius;
  const azRad = (azimuthDeg * Math.PI) / 180;
  // Looking up at zenith: N = top, E = left, S = bottom, W = right
  const x = cx - Math.sin(azRad) * r;
  const y = cy - Math.cos(azRad) * r;
  return { x, y };
}

/**
 * Draws an interactive all-sky polar radar scope on a Canvas 2D element.
 * Returns clickable RadarHit targets in CSS pixel coordinates.
 */
export function renderPolarSkyRadar(
  canvas: HTMLCanvasElement,
  bodies: SolarSystemBodyInfo[],
  issLook: SatelliteLookAngles | null,
  asteroids: AsteroidRealtimePosition[],
  theme: HudTheme,
): RadarHit[] {
  const hits: RadarHit[] = [];
  const ctx = canvas.getContext('2d');
  if (!ctx) return hits;

  const rect = canvas.getBoundingClientRect();
  const cssSize = Math.max(180, Math.round(rect.width > 0 ? rect.width : canvas.width || 240));
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const targetW = Math.round(cssSize * dpr);
  const targetH = Math.round(cssSize * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  const pal = getRadarPalette(theme);
  const cx = cssSize / 2;
  const cy = cssSize / 2;
  const pad = 22;
  const rOuter = Math.max(40, cssSize / 2 - pad);

  // Clear background
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, cssSize, cssSize);

  // Subtle concentric radial vignette (no shadowBlur)
  const bgGrad = ctx.createRadialGradient(cx, cy, rOuter * 0.08, cx, cy, rOuter);
  bgGrad.addColorStop(
    0,
    theme === 'light' || theme === 'papercraft'
      ? 'rgba(255, 250, 240, 0.34)'
      : theme === 'night'
        ? 'rgba(255, 72, 48, 0.08)'
        : 'rgba(0, 180, 216, 0.06)',
  );
  bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  // Crosshair axes
  ctx.strokeStyle = pal.crosshair;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - rOuter, cy);
  ctx.lineTo(cx + rOuter, cy);
  ctx.moveTo(cx, cy - rOuter);
  ctx.lineTo(cx, cy + rOuter);
  ctx.stroke();

  // Diagonal 45-degree ticks
  const diag = rOuter * Math.SQRT1_2;
  ctx.beginPath();
  ctx.moveTo(cx - diag, cy - diag);
  ctx.lineTo(cx + diag, cy + diag);
  ctx.moveTo(cx + diag, cy - diag);
  ctx.lineTo(cx - diag, cy + diag);
  ctx.stroke();

  // Static subtle scan wedge pointing North-East for instrument feel
  ctx.fillStyle = pal.sweepFill;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, rOuter, -Math.PI * 0.72, -Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.sweepEdge;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - rOuter);
  ctx.stroke();

  // Altitude circles: 0 deg (horizon), 30 deg, 60 deg
  const altCircles: Array<{ alt: number; label: string; strong: boolean }> = [
    { alt: 0, label: '0°', strong: true },
    { alt: 30, label: '30°', strong: false },
    { alt: 60, label: '60°', strong: false },
  ];
  ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const c of altCircles) {
    const r = ((90 - c.alt) / 90) * rOuter;
    ctx.strokeStyle = c.strong ? pal.ringStrong : pal.ring;
    ctx.lineWidth = c.strong ? 1.4 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (!c.strong) {
      ctx.fillStyle = pal.label;
      ctx.fillText(c.label, cx + 4, cy - r + 8);
    }
  }

  // Zenith marker
  ctx.fillStyle = pal.ringStrong;
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, Math.PI * 2);
  ctx.fill();

  // Compass cardinals (sky view: N top, E left, S bottom, W right)
  ctx.font = '700 10px "Chakra Petch", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.cardinalN;
  ctx.fillText('N', cx, cy - rOuter - 11);
  ctx.fillStyle = pal.cardinal;
  ctx.fillText('S', cx, cy + rOuter + 11);
  ctx.fillText('L', cx - rOuter - 11, cy);
  ctx.fillText('O', cx + rOuter + 11, cy);

  // Plot NEOs above horizon (compact amber/orange diamonds)
  const visibleAsts = asteroids.filter((a) => a.altitude >= 0).slice(0, 14);
  for (const ast of visibleAsts) {
    const p = projectPolar(cx, cy, rOuter, ast.azimuth, ast.altitude);
    const color = ast.item.hazardous ? pal.neoPha : pal.neo;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 3.2);
    ctx.lineTo(p.x + 3.2, p.y);
    ctx.lineTo(p.x, p.y + 3.2);
    ctx.lineTo(p.x - 3.2, p.y);
    ctx.closePath();
    ctx.fill();

    hits.push({
      id: `asteroid:${ast.item.id}`,
      label: ast.item.name,
      kind: 'asteroid',
      x: p.x,
      y: p.y,
      radius: 10,
      altitudeDeg: ast.altitude,
      azimuthDeg: ast.azimuth,
    });
  }

  // Plot Sun, Moon, Planets above horizon with collision-avoiding labels
  const SHORT_BODY_LABELS: Record<string, string> = {
    Sun: 'Sol',
    Moon: 'Lua',
    Mercury: 'Merc',
    Venus: 'Vênus',
    Mars: 'Marte',
    Jupiter: 'Júp',
    Saturn: 'Sat',
    Uranus: 'Urano',
    Neptune: 'Net',
  };

  interface LabelBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }
  const placedBoxes: LabelBox[] = [];
  const labelOverlaps = (b: LabelBox): boolean =>
    placedBoxes.some((p) => b.x1 < p.x2 + 2 && b.x2 + 2 > p.x1 && b.y1 < p.y2 + 1 && b.y2 + 1 > p.y1);

  ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Draw dots first so labels always render cleanly on top
  const visibleBodies = bodies
    .filter((b) => b.altitude >= 0)
    .sort((a, b) => {
      const rank = (id: string) => (id === 'Sun' ? 0 : id === 'Moon' ? 1 : 2);
      return rank(a.id) - rank(b.id) || b.altitude - a.altitude;
    });

  const plottedDots: Array<{ body: SolarSystemBodyInfo; x: number; y: number; dotR: number; fill: string }> = [];
  for (const b of visibleBodies) {
    const p = projectPolar(cx, cy, rOuter, b.azimuth, b.altitude);
    const isSun = b.id === 'Sun';
    const isMoon = b.id === 'Moon';
    const dotR = isSun ? 5.0 : isMoon ? 4.2 : 3.4;
    const fill = isSun ? pal.sun : isMoon ? pal.moon : pal.planet;

    // Soft halo via radial gradient
    const halo = ctx.createRadialGradient(p.x, p.y, dotR * 0.4, p.x, p.y, dotR * 2.2);
    halo.addColorStop(0, fill);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
    ctx.fill();

    plottedDots.push({ body: b, x: p.x, y: p.y, dotR, fill });
    // Reserve dot core so labels try not to sit directly over markers
    placedBoxes.push({ x1: p.x - dotR, y1: p.y - dotR, x2: p.x + dotR, y2: p.y + dotR });

    hits.push({
      id: `body:${b.id}`,
      label: b.name,
      kind: 'body',
      x: p.x,
      y: p.y,
      radius: 13,
      altitudeDeg: b.altitude,
      azimuthDeg: b.azimuth,
    });
  }

  for (const item of plottedDots) {
    const shortName = SHORT_BODY_LABELS[item.body.id] ?? item.body.name.slice(0, 5);
    const textW = ctx.measureText(shortName).width;
    const textH = 10;
    const gap = item.dotR + 4;
    const candidates: Array<[number, number]> = [
      [item.x + gap, item.y],
      [item.x - gap - textW, item.y],
      [item.x - textW / 2, item.y - gap - textH * 0.5],
      [item.x - textW / 2, item.y + gap + textH * 0.5],
      [item.x + gap, item.y - gap - 4],
      [item.x - gap - textW, item.y - gap - 4],
      [item.x + gap, item.y + gap + 4],
      [item.x - gap - textW, item.y + gap + 4],
      [item.x - textW / 2, item.y - gap - 15],
      [item.x - textW / 2, item.y + gap + 15],
    ];

    let chosenX = Math.max(6, Math.min(cssSize - textW - 6, item.x + gap));
    let chosenY = Math.max(10, Math.min(cssSize - 10, item.y));
    let chosenBox: LabelBox = {
      x1: chosenX,
      y1: chosenY - textH / 2,
      x2: chosenX + textW,
      y2: chosenY + textH / 2,
    };

    for (const [cx0, cy0] of candidates) {
      const clampedX = Math.max(6, Math.min(cssSize - textW - 6, cx0));
      const clampedY = Math.max(10, Math.min(cssSize - 10, cy0));
      const box: LabelBox = {
        x1: clampedX,
        y1: clampedY - textH / 2,
        x2: clampedX + textW,
        y2: clampedY + textH / 2,
      };
      if (!labelOverlaps(box)) {
        chosenX = clampedX;
        chosenY = clampedY;
        chosenBox = box;
        break;
      }
    }

    placedBoxes.push(chosenBox);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(chosenBox.x1 - 1.5, chosenBox.y1 - 0.5, textW + 3, textH + 1);
    ctx.fillStyle = pal.inkOnLight;
    ctx.fillText(shortName, chosenX, chosenY);
  }

  // Plot ISS if above horizon
  if (issLook && issLook.altitude >= 0) {
    const p = projectPolar(cx, cy, rOuter, issLook.azimuth, issLook.altitude);
    ctx.strokeStyle = pal.iss;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = pal.iss;
    ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    ctx.fillStyle = pal.iss;
    ctx.fillText('ISS', p.x + 9, p.y);

    hits.push({
      id: 'iss:25544',
      label: 'ISS (Zarya)',
      kind: 'iss',
      x: p.x,
      y: p.y,
      radius: 14,
      altitudeDeg: issLook.altitude,
      azimuthDeg: issLook.azimuth,
    });
  }

  ctx.restore();
  return hits;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

// Simplified equirectangular continent silhouettes (lon, lat pairs) for crisp ISS ground track map
const MINI_WORLD_POLYS: Array<Array<[number, number]>> = [
  // North America
  [[-168, 66], [-140, 70], [-95, 70], [-78, 62], [-56, 52], [-66, 44], [-80, 26], [-84, 14], [-92, 16], [-105, 22], [-118, 32], [-126, 48], [-152, 60]],
  // South America
  [[-78, 10], [-60, 10], [-36, -6], [-40, -18], [-48, -26], [-56, -34], [-68, -54], [-74, -44], [-72, -18], [-81, -4]],
  // Greenland
  [[-52, 60], [-20, 72], [-22, 82], [-56, 80], [-68, 74]],
  // Europe
  [[-9, 38], [2, 46], [10, 56], [28, 68], [46, 66], [42, 46], [26, 38], [12, 42]],
  // Africa
  [[-17, 15], [-6, 34], [12, 36], [32, 31], [42, 12], [50, 10], [40, -16], [28, -32], [18, -34], [12, -18], [8, 4], [-10, 6]],
  // Eurasia
  [[42, 68], [105, 74], [170, 66], [142, 44], [122, 32], [106, 12], [96, 16], [80, 8], [66, 24], [48, 30], [34, 38], [42, 50]],
  // Australia
  [[114, -22], [130, -12], [146, -16], [153, -28], [142, -38], [128, -32], [115, -34]],
];

function lonLatToSvg(lon: number, lat: number, w: number, h: number): [number, number] {
  const x = ((lon + 180) / 360) * w;
  const y = ((90 - lat) / 180) * h;
  return [x, y];
}

/**
 * Builds a crisp SVG world ground-track map showing the live ISS beacon,
 * approximate orbital ground track, and observer reticle.
 */
export function renderIssGroundTrackSvg(
  lat: number,
  lon: number,
  observerLat: number,
  observerLon: number,
): SVGSVGElement {
  const w = 320;
  const h = 152;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'iss-track-svg',
    role: 'img',
    'aria-label': `Mapa de rota da ISS em ${lat.toFixed(1)} graus, ${lon.toFixed(1)} graus`,
  });

  // Ocean frame
  svg.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, class: 'track-bg' }));

  // Graticule grid lines
  for (let glon = -120; glon <= 120; glon += 60) {
    const [x] = lonLatToSvg(glon, 0, w, h);
    svg.appendChild(svgEl('line', { x1: x, y1: 0, x2: x, y2: h, class: 'track-grid' }));
  }
  for (let glat = -60; glat <= 60; glat += 30) {
    const [, y] = lonLatToSvg(0, glat, w, h);
    svg.appendChild(
      svgEl('line', {
        x1: 0,
        y1: y,
        x2: w,
        y2: y,
        class: glat === 0 ? 'track-equator' : 'track-grid',
      }),
    );
  }

  // Continents
  for (const poly of MINI_WORLD_POLYS) {
    const pts = poly
      .map(([plon, plat]) => {
        const [px, py] = lonLatToSvg(plon, plat, w, h);
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
    svg.appendChild(svgEl('polygon', { points: pts, class: 'track-land' }));
  }

  // Approximate sinusoidal ground-track preview (~51.6 deg inclination)
  const inc = 51.6;
  const clampedSin = Math.max(-0.999, Math.min(0.999, lat / inc));
  const phase0 = Math.asin(clampedSin);
  const pathPts: string[] = [];
  for (let s = -18; s <= 18; s++) {
    const dLon = s * 4;
    const tLat = Math.sin(phase0 + (dLon * Math.PI) / 180) * inc;
    const rawLon = ((lon + dLon + 540) % 360) - 180;
    if (s > -18) {
      const prevLon = ((lon + (s - 1) * 4 + 540) % 360) - 180;
      if (Math.abs(rawLon - prevLon) > 180) {
        if (pathPts.length > 1) {
          svg.appendChild(
            svgEl('polyline', { points: pathPts.join(' '), class: 'track-orbit-line' }),
          );
        }
        pathPts.length = 0;
      }
    }
    const [tx, ty] = lonLatToSvg(rawLon, tLat, w, h);
    pathPts.push(`${tx.toFixed(1)},${ty.toFixed(1)}`);
  }
  if (pathPts.length > 1) {
    svg.appendChild(svgEl('polyline', { points: pathPts.join(' '), class: 'track-orbit-line' }));
  }

  // Observer reticle
  const [ox, oy] = lonLatToSvg(observerLon, observerLat, w, h);
  svg.appendChild(svgEl('circle', { cx: ox.toFixed(1), cy: oy.toFixed(1), r: 4, class: 'track-obs-ring' }));
  svg.appendChild(svgEl('circle', { cx: ox.toFixed(1), cy: oy.toFixed(1), r: 1.8, class: 'track-obs-dot' }));

  // ISS beacon + footprint
  const [ix, iy] = lonLatToSvg(lon, lat, w, h);
  svg.appendChild(svgEl('circle', { cx: ix.toFixed(1), cy: iy.toFixed(1), r: 12, class: 'track-iss-foot' }));
  svg.appendChild(svgEl('circle', { cx: ix.toFixed(1), cy: iy.toFixed(1), r: 4.5, class: 'track-iss-ring' }));
  svg.appendChild(svgEl('rect', { x: (ix - 2).toFixed(1), y: (iy - 2).toFixed(1), width: 4, height: 4, class: 'track-iss-core' }));

  return svg;
}

/**
 * Builds a crisp 24-hour altitude elevation curve sparkline with a horizon baseline.
 */
export function renderVisibilitySparklineSvg(
  altitudeCurve24h: number[],
  currentHour = 0,
): SVGSVGElement {
  const w = 248;
  const h = 68;
  const padL = 26;
  const padR = 8;
  const padT = 8;
  const padB = 16;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`,
    class: 'sparkline-svg',
    role: 'img',
    'aria-label': 'Curva de visibilidade nas próximas 24 horas',
  });

  const yOfAlt = (alt: number): number => {
    const clamped = Math.max(-90, Math.min(90, alt));
    return padT + ((90 - clamped) / 180) * innerH;
  };

  const horizonY = yOfAlt(0);

  // Above-horizon band tint
  svg.appendChild(
    svgEl('rect', {
      x: padL,
      y: padT,
      width: innerW,
      height: Math.max(0, horizonY - padT),
      class: 'spark-sky-band',
    }),
  );

  // Horizon dashed line
  svg.appendChild(
    svgEl('line', {
      x1: padL,
      y1: horizonY.toFixed(1),
      x2: w - padR,
      y2: horizonY.toFixed(1),
      class: 'spark-horizon',
    }),
  );

  // Y-axis labels
  const lblTop = svgEl('text', { x: padL - 4, y: padT + 4, class: 'spark-axis-lbl', 'text-anchor': 'end' });
  lblTop.textContent = '+90°';
  svg.appendChild(lblTop);
  const lblMid = svgEl('text', { x: padL - 4, y: horizonY + 3, class: 'spark-axis-lbl', 'text-anchor': 'end' });
  lblMid.textContent = '0°';
  svg.appendChild(lblMid);
  const lblBot = svgEl('text', { x: padL - 4, y: padT + innerH, class: 'spark-axis-lbl', 'text-anchor': 'end' });
  lblBot.textContent = '-90°';
  svg.appendChild(lblBot);

  // X-axis labels
  const lbl0 = svgEl('text', { x: padL, y: h - 3, class: 'spark-axis-lbl', 'text-anchor': 'start' });
  lbl0.textContent = '0H';
  svg.appendChild(lbl0);
  const lbl12 = svgEl('text', { x: padL + innerW / 2, y: h - 3, class: 'spark-axis-lbl', 'text-anchor': 'middle' });
  lbl12.textContent = '+12H';
  svg.appendChild(lbl12);
  const lbl24 = svgEl('text', { x: w - padR, y: h - 3, class: 'spark-axis-lbl', 'text-anchor': 'end' });
  lbl24.textContent = '+24H';
  svg.appendChild(lbl24);

  const safeSamples = altitudeCurve24h.length >= 2 ? altitudeCurve24h : new Array<number>(25).fill(0);
  const pts: string[] = [];
  for (let i = 0; i < safeSamples.length; i++) {
    const x = padL + (i / (safeSamples.length - 1)) * innerW;
    const y = yOfAlt(safeSamples[i]);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  svg.appendChild(svgEl('polyline', { points: pts.join(' '), class: 'spark-curve' }));

  // Current hour marker
  const clampedH = Math.max(0, Math.min(24, currentHour));
  const idx = Math.min(safeSamples.length - 1, Math.round((clampedH / 24) * (safeSamples.length - 1)));
  const mx = padL + (clampedH / 24) * innerW;
  const my = yOfAlt(safeSamples[idx]);
  svg.appendChild(svgEl('line', { x1: mx.toFixed(1), y1: padT, x2: mx.toFixed(1), y2: padT + innerH, class: 'spark-now-line' }));
  svg.appendChild(svgEl('circle', { cx: mx.toFixed(1), cy: my.toFixed(1), r: 3.2, class: 'spark-now-dot' }));

  return svg;
}

/**
 * Builds a clean geometric SVG lunar phase diagram from phase angle [0, 360) and illumination [0, 1].
 */
export function renderMoonPhaseSvg(
  phaseAngleDeg: number,
  phaseFraction: number,
): SVGSVGElement {
  const size = 44;
  const cx = size / 2;
  const cy = size / 2;
  const r = 18;
  const normAngle = ((phaseAngleDeg % 360) + 360) % 360;
  const frac = Math.max(0, Math.min(1, phaseFraction));

  const svg = svgEl('svg', {
    viewBox: `0 0 ${size} ${size}`,
    class: 'moon-phase-svg',
    role: 'img',
    'aria-label': `Fase lunar ${Math.round(frac * 100)}% iluminada`,
  });

  // Dark disk
  svg.appendChild(svgEl('circle', { cx, cy, r, class: 'moon-disk-dark' }));

  if (frac > 0.015 && frac < 0.985) {
    // Waxing (0..180): right limb lit; Waning (180..360): left limb lit
    const waxing = normAngle <= 180;
    const sweepOuter = waxing ? 1 : 0;
    const termRx = Math.abs(Math.cos((normAngle * Math.PI) / 180)) * r;
    const gibbous = frac > 0.5;
    const sweepInner = waxing ? (gibbous ? 1 : 0) : gibbous ? 0 : 1;
    const d = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepOuter} ${cx} ${cy + r} A ${termRx.toFixed(2)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z`;
    svg.appendChild(svgEl('path', { d, class: 'moon-disk-lit' }));
  } else if (frac >= 0.985) {
    svg.appendChild(svgEl('circle', { cx, cy, r, class: 'moon-disk-lit' }));
  }

  // Outer reticle ring
  svg.appendChild(svgEl('circle', { cx, cy, r, class: 'moon-disk-ring' }));

  return svg;
}
