import {
  CanvasTexture,
  ClampToEdgeWrapping,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

export type TextureQualityTier = 'low' | 'medium' | 'high';

export interface ProceduralTextureBank {
  earthSurface: CanvasTexture;
  earthSpecular: CanvasTexture;
  earthNightLights: CanvasTexture;
  earthClouds: CanvasTexture;
  sun: CanvasTexture;
  moon: CanvasTexture;
  moonBump: CanvasTexture;
  planets: Record<string, CanvasTexture>;
  saturnRing: CanvasTexture;
  uranusRing: CanvasTexture;
  asteroidRock: CanvasTexture;
  supernovaRemnant: CanvasTexture;
  nebulaCloud: CanvasTexture;
  galaxySpiral: CanvasTexture;
  starDiffraction: CanvasTexture;
}

interface TierResolution {
  earthW: number;
  earthH: number;
  planetW: number;
  planetH: number;
  ringW: number;
}

const TIER_RES: Record<TextureQualityTier, TierResolution> = {
  low: { earthW: 512, earthH: 256, planetW: 256, planetH: 128, ringW: 256 },
  medium: { earthW: 1024, earthH: 512, planetW: 512, planetH: 256, ringW: 512 },
  high: { earthW: 2048, earthH: 1024, planetW: 1024, planetH: 512, ringW: 1024 },
};

function resolveTier(tier?: TextureQualityTier): TextureQualityTier {
  if (tier === 'low' || tier === 'high' || tier === 'medium') return tier;
  return 'medium';
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Deterministic integer hash returning [0, 1]. Seam-free when wrapping x by periodX. */
function hash2Wrap(ix: number, iy: number, periodX: number, seed: number): number {
  const wx = ((ix % periodX) + periodX) % periodX;
  let n = Math.imul(wx, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth horizontally periodic 2D value noise (zero seam at u=0 / u=1). */
function valueNoiseWrap(x: number, y: number, periodX: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash2Wrap(ix, iy, periodX, seed);
  const n10 = hash2Wrap(ix + 1, iy, periodX, seed);
  const n01 = hash2Wrap(ix, iy + 1, periodX, seed);
  const n11 = hash2Wrap(ix + 1, iy + 1, periodX, seed);

  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

/** Seam-free equirectangular FBM returning [0, 1]. */
function fbmWrap(
  u: number,
  v: number,
  freqX: number,
  freqY: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = Math.max(1, Math.round(freqX));
  let fy = freqY;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoiseWrap(u * fx, v * fy, fx, seed + i * 131) * amp;
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function createCanvasElement(width: number, height: number): HTMLCanvasElement {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return {
    width,
    height,
    getContext: () => null,
  } as unknown as HTMLCanvasElement;
}

function makeCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = true,
  isLinear = false,
): CanvasTexture {
  const canvas = createCanvasElement(width, height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = isLinear ? NoColorSpace : SRGBColorSpace;
  tex.wrapS = repeatX ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fallback simplified continental outlines ([lon0, lat0, lon1, lat1, ...]) used
 * whenever real Natural Earth coastlines are not supplied.
 */
export function buildFallbackCoastlines(): number[][] {
  return [
    // North America
    [
      -166, 65, -155, 71, -135, 69, -110, 68, -94, 62, -78, 61, -64, 58, -56, 51,
      -68, 44, -75, 36, -80, 26, -84, 30, -96, 28, -97, 22, -88, 21, -83, 10,
      -92, 14, -105, 20, -113, 30, -118, 34, -124, 42, -126, 50, -138, 58, -154, 59,
      -164, 55, -166, 65,
    ],
    // South America
    [
      -81, 9, -76, 11, -62, 10, -50, 1, -35, -6, -38, -14, -41, -22, -48, -28,
      -54, -34, -64, -42, -68, -54, -74, -52, -72, -38, -71, -22, -81, -6, -81, 9,
    ],
    // Greenland
    [-56, 60, -42, 60, -20, 70, -18, 81, -48, 83, -64, 78, -56, 68, -56, 60],
    // Europe
    [
      -9, 37, -9, 43, -2, 43, -4, 48, 4, 52, 8, 55, 11, 58, 18, 60, 24, 65,
      14, 68, 28, 71, 42, 67, 56, 66, 58, 50, 40, 46, 32, 44, 26, 40, 18, 40,
      12, 44, 5, 43, 0, 38, -9, 37,
    ],
    // Africa
    [
      -17, 15, -13, 28, -5, 36, 10, 37, 25, 32, 34, 31, 42, 12, 51, 11,
      42, -2, 40, -16, 34, -26, 20, -35, 15, -24, 12, -8, 8, 4, -4, 5, -14, 10, -17, 15,
    ],
    // Asia
    [
      28, 41, 40, 46, 56, 66, 80, 72, 115, 74, 150, 70, 178, 66, 162, 56,
      142, 54, 134, 44, 122, 38, 122, 30, 116, 22, 104, 12, 100, 18, 92, 22,
      82, 10, 72, 18, 64, 25, 52, 22, 44, 14, 36, 32, 28, 41,
    ],
    // Australia
    [
      114, -22, 124, -15, 136, -12, 142, -11, 148, -20, 154, -28, 148, -37,
      138, -35, 128, -32, 116, -34, 114, -22,
    ],
    // Antarctica
    [
      -180, -72, -120, -74, -62, -66, -30, -74, 0, -71, 45, -69, 95, -68,
      145, -67, 180, -72, 180, -90, -180, -90, -180, -72,
    ],
  ];
}

/**
 * Pure equirectangular coastline mask rasterizer (works without DOM using scanline fill).
 * Returns a Uint8Array of size `width * height` where 1 = land, 0 = ocean.
 */
export function rasterizeCoastlinesMask(
  width: number,
  height: number,
  coastlines?: number[][],
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const polys = coastlines && coastlines.length > 0 ? coastlines : buildFallbackCoastlines();
  const crossings: number[] = [];

  for (let p = 0; p < polys.length; p++) {
    const poly = polys[p];
    if (!poly || poly.length < 6) continue;
    const vertCount = Math.floor(poly.length / 2);

    let minY = height;
    let maxY = 0;
    for (let i = 0; i < vertCount; i++) {
      const y = ((90 - poly[i * 2 + 1]) / 180) * height;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const rowStart = Math.max(0, Math.floor(minY));
    const rowEnd = Math.min(height - 1, Math.ceil(maxY));

    for (let y = rowStart; y <= rowEnd; y++) {
      crossings.length = 0;
      const sy = y + 0.5;
      for (let i = 0, j = vertCount - 1; i < vertCount; j = i++) {
        const lonI = poly[i * 2];
        const latI = poly[i * 2 + 1];
        const lonJ = poly[j * 2];
        const latJ = poly[j * 2 + 1];

        // Skip edges jumping across the antimeridian to prevent horizontal tears
        if (Math.abs(lonI - lonJ) > 180) continue;

        const yi = ((90 - latI) / 180) * height;
        const yj = ((90 - latJ) / 180) * height;

        if ((yi > sy) !== (yj > sy)) {
          const xi = ((lonI + 180) / 360) * width;
          const xj = ((lonJ + 180) / 360) * width;
          const t = (sy - yi) / (yj - yi);
          crossings.push(xi + t * (xj - xi));
        }
      }

      if (crossings.length < 2) continue;
      crossings.sort((a, b) => a - b);

      const rowOffset = y * width;
      for (let c = 0; c < crossings.length - 1; c += 2) {
        const x0 = Math.max(0, Math.floor(crossings[c]));
        const x1 = Math.min(width - 1, Math.ceil(crossings[c + 1]));
        for (let x = x0; x <= x1; x++) {
          mask[rowOffset + x] ^= 1;
        }
      }
    }
  }

  return mask;
}

/** Draws closed equirectangular polygons onto a Canvas 2D context, safely skipping antimeridian jumps. */
function traceCoastlinePaths(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  polys: number[][],
): void {
  ctx.beginPath();
  for (let p = 0; p < polys.length; p++) {
    const poly = polys[p];
    if (!poly || poly.length < 6) continue;
    let prevLon = poly[0];
    ctx.moveTo(((prevLon + 180) / 360) * w, ((90 - poly[1]) / 180) * h);
    for (let i = 2; i < poly.length; i += 2) {
      const lon = poly[i];
      const lat = poly[i + 1];
      const x = ((lon + 180) / 360) * w;
      const y = ((90 - lat) / 180) * h;
      if (Math.abs(lon - prevLon) > 180) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
      prevLon = lon;
    }
    ctx.closePath();
  }
}

const MAJOR_CITY_COORDS: readonly [number, number, number][] = [
  // [lon, lat, intensity]
  [-74.0, 40.7, 1.0], // New York
  [-118.2, 34.0, 0.9], // Los Angeles
  [-87.6, 41.9, 0.8], // Chicago
  [-99.1, 19.4, 0.9], // Mexico City
  [-46.6, -23.5, 1.0], // Sao Paulo
  [-43.2, -22.9, 0.85], // Rio de Janeiro
  [-42.8, -5.1, 0.75], // Teresina
  [-38.5, -3.7, 0.7], // Fortaleza
  [-34.9, -8.0, 0.7], // Recife
  [-47.9, -15.8, 0.7], // Brasilia
  [-58.4, -34.6, 0.9], // Buenos Aires
  [-77.0, -12.0, 0.65], // Lima
  [-74.1, 4.7, 0.65], // Bogota
  [-0.1, 51.5, 1.0], // London
  [2.3, 48.9, 0.95], // Paris
  [-3.7, 40.4, 0.8], // Madrid
  [12.5, 41.9, 0.85], // Rome
  [13.4, 52.5, 0.85], // Berlin
  [37.6, 55.8, 0.9], // Moscow
  [28.9, 41.0, 0.85], // Istanbul
  [31.2, 30.0, 0.9], // Cairo
  [3.4, 6.5, 0.75], // Lagos
  [28.0, -26.2, 0.7], // Johannesburg
  [55.3, 25.2, 0.85], // Dubai
  [72.9, 19.1, 0.95], // Mumbai
  [77.2, 28.6, 1.0], // Delhi
  [88.4, 22.6, 0.8], // Kolkata
  [100.5, 13.8, 0.8], // Bangkok
  [103.8, 1.3, 0.85], // Singapore
  [106.8, -6.2, 0.85], // Jakarta
  [114.2, 22.3, 0.95], // Hong Kong
  [121.5, 31.2, 1.0], // Shanghai
  [116.4, 39.9, 1.0], // Beijing
  [127.0, 37.6, 0.9], // Seoul
  [139.7, 35.7, 1.0], // Tokyo
  [151.2, -33.9, 0.8], // Sydney
  [145.0, -37.8, 0.7], // Melbourne
];

interface EarthTextures {
  day: CanvasTexture;
  specular: CanvasTexture;
  night: CanvasTexture;
  clouds: CanvasTexture;
}

function createEarthTextureSet(
  w: number,
  h: number,
  coastlines?: number[][],
): EarthTextures {
  const polys = coastlines && coastlines.length > 0 ? coastlines : buildFallbackCoastlines();
  const mask = rasterizeCoastlinesMask(w, h, polys);

  const dayCanvas = createCanvasElement(w, h);
  const specCanvas = createCanvasElement(w, h);
  const nightCanvas = createCanvasElement(w, h);
  const cloudCanvas = createCanvasElement(w, h);

  const dayCtx = dayCanvas.getContext('2d');
  const specCtx = specCanvas.getContext('2d');
  const nightCtx = nightCanvas.getContext('2d');
  const cloudCtx = cloudCanvas.getContext('2d');

  // Generate lower-res noise grid once for speed on mobile
  const nw = Math.min(w, 512);
  const nh = Math.min(h, 256);
  const reliefGrid = new Float32Array(nw * nh);
  const moistureGrid = new Float32Array(nw * nh);
  for (let gy = 0; gy < nh; gy++) {
    const v = gy / nh;
    for (let gx = 0; gx < nw; gx++) {
      const u = gx / nw;
      reliefGrid[gy * nw + gx] = fbmWrap(u, v, 8, 4, 4, 17);
      moistureGrid[gy * nw + gx] = fbmWrap(u + 0.31, v + 0.17, 6, 3, 3, 53);
    }
  }

  const sampleGrid = (grid: Float32Array, u: number, v: number): number => {
    const fx = u * nw;
    const fy = v * nh;
    const x0 = Math.floor(fx) % nw;
    const x1 = (x0 + 1) % nw;
    const y0 = Math.min(nh - 1, Math.max(0, Math.floor(fy)));
    const y1 = Math.min(nh - 1, y0 + 1);
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const a = grid[y0 * nw + x0];
    const b = grid[y0 * nw + x1];
    const c = grid[y1 * nw + x0];
    const d = grid[y1 * nw + x1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  };

  if (dayCtx && specCtx && typeof ImageData !== 'undefined') {
    const dayImg = dayCtx.createImageData(w, h);
    const specImg = specCtx.createImageData(w, h);
    const dData = dayImg.data;
    const sData = specImg.data;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      const lat = 90 - v * 180;
      const absLat = Math.abs(lat);
      const rowOff = y * w;

      for (let x = 0; x < w; x++) {
        const u = x / w;
        const idx = rowOff + x;
        const p = idx * 4;
        const isLand = mask[idx] === 1;
        const relief = sampleGrid(reliefGrid, u, v);
        const moisture = sampleGrid(moistureGrid, u, v);

        // Quick coastal proximity check for shallow ocean shelf
        let nearCoast = false;
        if (!isLand) {
          const left = mask[rowOff + ((x - 3 + w) % w)];
          const right = mask[rowOff + ((x + 3) % w)];
          const up = y > 3 ? mask[(y - 3) * w + x] : 0;
          const down = y < h - 4 ? mask[(y + 3) * w + x] : 0;
          nearCoast = (left | right | up | down) === 1;
        }

        if (!isLand) {
          // Ocean bathymetry
          const shelfBoost = nearCoast ? 0.5 : 0;
          const depth = clamp01(relief * 0.65 + (absLat > 65 ? 0.25 : 0));
          let r = lerp(8, 22, depth) + shelfBoost * 18;
          let g = lerp(26, 68, depth) + shelfBoost * 46;
          let b = lerp(62, 128, depth) + shelfBoost * 38;

          // Sea ice near poles
          if (absLat > 74 + relief * 8) {
            r = 212;
            g = 224;
            b = 234;
            sData[p] = sData[p + 1] = sData[p + 2] = 75;
          } else {
            sData[p] = sData[p + 1] = sData[p + 2] = 220;
          }
          dData[p] = Math.min(255, r);
          dData[p + 1] = Math.min(255, g);
          dData[p + 2] = Math.min(255, b);
          dData[p + 3] = 255;
          sData[p + 3] = 255;
        } else {
          // Smoothly blended continental biome colors by jittered latitude + moisture + relief
          const jitterLat = absLat + (relief - 0.5) * 9.0 + (moisture - 0.5) * 5.0;

          // Base biome colors
          const tropR = lerp(28, 62, relief);
          const tropG = lerp(76, 122, moisture * 0.65 + relief * 0.35);
          const tropB = lerp(34, 52, relief);

          const tempR = lerp(54, 116, relief);
          const tempG = lerp(92, 134, moisture * 0.5 + relief * 0.5);
          const tempB = lerp(48, 72, relief);

          // Blend tropical rainforest smoothly into temperate plains (no sharp seam around 15°S/N)
          const tTropTemp = smoothstep(10, 24, jitterLat);
          let r = lerp(tropR, tempR, tTropTemp);
          let g = lerp(tropG, tempG, tTropTemp);
          let b = lerp(tropB, tempB, tTropTemp);

          // Blend subtropical arid/desert belt smoothly (peaks around 18°-32° when dry)
          const desertLat = smoothstep(11, 20, jitterLat) * (1 - smoothstep(28, 40, jitterLat));
          const desertArid = smoothstep(0.58, 0.24, moisture);
          const desertWeight = desertLat * desertArid;
          r = lerp(r, 198 + (relief - 0.5) * 26, desertWeight);
          g = lerp(g, 168 + (relief - 0.5) * 22, desertWeight);
          b = lerp(b, 112 + (relief - 0.5) * 16, desertWeight);

          // Blend tundra / boreal forest smoothly at high latitudes
          const tundraWeight = smoothstep(46, 58, jitterLat);
          r = lerp(r, lerp(52, 108, relief), tundraWeight);
          g = lerp(g, lerp(74, 114, relief * 0.7 + moisture * 0.3), tundraWeight);
          b = lerp(b, lerp(54, 82, relief), tundraWeight);

          // Blend polar ice caps / Antarctica / Greenland smoothly
          const iceWeight = smoothstep(63, 73, jitterLat);
          const shade = lerp(208, 240, relief);
          r = lerp(r, shade * 0.96, iceWeight);
          g = lerp(g, shade * 0.98, iceWeight);
          b = lerp(b, shade, iceWeight);

          // Subtle mountain highlights below polar ice
          const m = smoothstep(0.72, 0.92, relief) * (1 - iceWeight);
          r = lerp(r, 178, m);
          g = lerp(g, 172, m);
          b = lerp(b, 162, m);

          dData[p] = clamp01(r / 255) * 255;
          dData[p + 1] = clamp01(g / 255) * 255;
          dData[p + 2] = clamp01(b / 255) * 255;
          dData[p + 3] = 255;

          // Land is matte, polar ice slightly brighter
          const spec = Math.round(lerp(20, 60, iceWeight));
          sData[p] = sData[p + 1] = sData[p + 2] = spec;
          sData[p + 3] = 255;
        }
      }
    }

    dayCtx.putImageData(dayImg, 0, 0);
    specCtx.putImageData(specImg, 0, 0);

    // Subtle crisp coastline edge highlight
    dayCtx.strokeStyle = 'rgba(130, 198, 214, 0.22)';
    dayCtx.lineWidth = Math.max(0.75, w / 1024);
    traceCoastlinePaths(dayCtx, w, h, polys);
    dayCtx.stroke();
  }

  // Night city lights
  if (nightCtx) {
    nightCtx.fillStyle = '#000000';
    nightCtx.fillRect(0, 0, w, h);

    const rand = mulberry32(8080);
    const scale = w / 1024;

    // Major metropolitan clusters
    for (const [lon, lat, power] of MAJOR_CITY_COORDS) {
      const cx = ((lon + 180) / 360) * w;
      const cy = ((90 - lat) / 180) * h;
      const rad = (7 + power * 10) * scale;
      const grad = nightCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      grad.addColorStop(0, `rgba(255, 224, 152, ${0.95 * power})`);
      grad.addColorStop(0.28, `rgba(255, 178, 86, ${0.52 * power})`);
      grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
      nightCtx.fillStyle = grad;
      nightCtx.beginPath();
      nightCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      nightCtx.fill();

      // Scattered satellite towns
      const dots = Math.floor(8 + power * 14);
      for (let i = 0; i < dots; i++) {
        const ang = rand() * Math.PI * 2;
        const dist = (0.2 + rand() * 1.9) * rad * 0.65;
        const dx = cx + Math.cos(ang) * dist;
        const dy = cy + Math.sin(ang) * dist;
        nightCtx.fillStyle = `rgba(255, 210, 128, ${0.35 + rand() * 0.55})`;
        nightCtx.fillRect(dx, dy, Math.max(1, 1.2 * scale), Math.max(1, 1.2 * scale));
      }
    }

    // Subtle coastline urban ribbons
    nightCtx.strokeStyle = 'rgba(255, 186, 98, 0.22)';
    nightCtx.lineWidth = Math.max(0.8, 1.1 * scale);
    traceCoastlinePaths(nightCtx, w, h, polys);
    nightCtx.stroke();
  }

  // Earth Clouds (multi-octave FBM cyclone & trade-wind layer)
  if (cloudCtx && typeof ImageData !== 'undefined') {
    const cImg = cloudCtx.createImageData(w, h);
    const cd = cImg.data;
    const cw = Math.min(w, 512);
    const ch = Math.min(h, 256);
    const cGrid = new Float32Array(cw * ch);

    for (let gy = 0; gy < ch; gy++) {
      const v = gy / ch;
      const latBand = Math.sin(v * Math.PI);
      const tradeWind = Math.sin(v * Math.PI * 6) * 0.06;
      for (let gx = 0; gx < cw; gx++) {
        const u = gx / cw;
        const warp = fbmWrap(u, v, 4, 2, 2, 97) * 0.09;
        const n = fbmWrap(u + warp + tradeWind, v, 8, 5, 4, 211);
        const density = smoothstep(0.54, 0.88, n + (1 - latBand) * 0.06);
        cGrid[gy * cw + gx] = density;
      }
    }

    for (let y = 0; y < h; y++) {
      const fy = (y / h) * ch;
      const y0 = Math.min(ch - 1, Math.floor(fy));
      const y1 = Math.min(ch - 1, y0 + 1);
      const ty = fy - y0;
      const row = y * w;
      const gRow0 = y0 * cw;
      const gRow1 = y1 * cw;
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cw;
        const x0 = Math.floor(fx) % cw;
        const x1 = (x0 + 1) % cw;
        const tx = fx - Math.floor(fx);
        const a = lerp(
          lerp(cGrid[gRow0 + x0], cGrid[gRow0 + x1], tx),
          lerp(cGrid[gRow1 + x0], cGrid[gRow1 + x1], tx),
          ty,
        );
        const p = (row + x) * 4;
        cd[p] = 246;
        cd[p + 1] = 249;
        cd[p + 2] = 255;
        cd[p + 3] = Math.round(a * 118);
      }
    }
    cloudCtx.putImageData(cImg, 0, 0);
  }

  const day = new CanvasTexture(dayCanvas);
  day.colorSpace = SRGBColorSpace;
  day.wrapS = RepeatWrapping;
  day.wrapT = ClampToEdgeWrapping;
  day.needsUpdate = true;

  const specular = new CanvasTexture(specCanvas);
  specular.colorSpace = NoColorSpace;
  specular.wrapS = RepeatWrapping;
  specular.wrapT = ClampToEdgeWrapping;
  specular.needsUpdate = true;

  const night = new CanvasTexture(nightCanvas);
  night.colorSpace = SRGBColorSpace;
  night.wrapS = RepeatWrapping;
  night.wrapT = ClampToEdgeWrapping;
  night.needsUpdate = true;

  const clouds = new CanvasTexture(cloudCanvas);
  clouds.colorSpace = SRGBColorSpace;
  clouds.wrapS = RepeatWrapping;
  clouds.wrapT = ClampToEdgeWrapping;
  clouds.needsUpdate = true;

  return { day, specular, night, clouds };
}

function drawCraters(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  seed: number,
  rimColor: string,
  pitColor: string,
): void {
  const rand = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = (0.08 + rand() * 0.84) * h;
    const r = Math.max(1.2, (0.004 + Math.pow(rand(), 2.2) * 0.042) * w);

    ctx.fillStyle = rimColor;
    ctx.beginPath();
    ctx.arc(x - r * 0.06, y - r * 0.06, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pitColor;
    ctx.beginPath();
    ctx.arc(x + r * 0.05, y + r * 0.05, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function createSunTexture(w: number, h: number): CanvasTexture {
  return makeCanvas(w, h, (ctx, cw, ch) => {
    if (typeof ImageData !== 'undefined') {
      const nw = Math.min(cw, 256);
      const nh = Math.min(ch, 128);
      const tmp = createCanvasElement(nw, nh);
      const tCtx = tmp.getContext('2d');
      if (tCtx) {
        const img = tCtx.createImageData(nw, nh);
        const d = img.data;
        for (let y = 0; y < nh; y++) {
          const v = y / nh;
          for (let x = 0; x < nw; x++) {
            const u = x / nw;
            const g1 = fbmWrap(u, v, 14, 7, 4, 101);
            const g2 = fbmWrap(u * 2, v * 2, 24, 12, 3, 223);
            const heat = clamp01(g1 * 0.65 + g2 * 0.35);
            const p = (y * nw + x) * 4;
            d[p] = Math.round(lerp(218, 255, smoothstep(0.2, 0.85, heat)));
            d[p + 1] = Math.round(lerp(82, 238, smoothstep(0.25, 0.92, heat)));
            d[p + 2] = Math.round(lerp(14, 152, smoothstep(0.55, 1.0, heat)));
            d[p + 3] = 255;
          }
        }
        tCtx.putImageData(img, 0, 0);
        ctx.drawImage(tmp, 0, 0, cw, ch);
      }
    } else {
      ctx.fillStyle = '#ffa62b';
      ctx.fillRect(0, 0, cw, ch);
    }

    // Faculae & sunspots
    const rand = mulberry32(107);
    for (let i = 0; i < 24; i++) {
      const x = rand() * cw;
      const y = (0.2 + rand() * 0.6) * ch;
      const r = (0.01 + rand() * 0.025) * cw;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255, 250, 220, 0.55)');
      g.addColorStop(1, 'rgba(255, 200, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      const x = (0.08 + rand() * 0.84) * cw;
      const y = (0.28 + rand() * 0.44) * ch;
      const r = (0.006 + rand() * 0.012) * cw;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(92, 22, 4, 0.85)');
      g.addColorStop(0.55, 'rgba(168, 56, 12, 0.52)');
      g.addColorStop(1, 'rgba(232, 92, 22, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createMoonTextureSet(w: number, h: number): { color: CanvasTexture; bump: CanvasTexture } {
  const color = makeCanvas(w, h, (ctx, cw, ch) => {
    ctx.fillStyle = '#c8c4bc';
    ctx.fillRect(0, 0, cw, ch);

    // Basalt maria
    const rand = mulberry32(404);
    for (let i = 0; i < 32; i++) {
      const x = rand() * cw;
      const y = (0.14 + rand() * 0.72) * ch;
      const r = (0.04 + rand() * 0.11) * cw;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(72, 74, 82, 0.62)');
      g.addColorStop(0.7, 'rgba(84, 86, 94, 0.28)');
      g.addColorStop(1, 'rgba(84, 86, 94, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawCraters(ctx, cw, ch, 120, 405, 'rgba(242, 238, 230, 0.58)', 'rgba(68, 70, 78, 0.52)');
    drawCraters(ctx, cw, ch, 60, 409, 'rgba(232, 228, 220, 0.35)', 'rgba(92, 94, 102, 0.35)');
  });

  const bump = makeCanvas(
    w,
    h,
    (ctx, cw, ch) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, cw, ch);
      const rand = mulberry32(404);
      for (let i = 0; i < 32; i++) {
        const x = rand() * cw;
        const y = (0.14 + rand() * 0.72) * ch;
        const r = (0.04 + rand() * 0.11) * cw;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(55, 55, 55, 0.5)');
        g.addColorStop(1, 'rgba(128, 128, 128, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      drawCraters(ctx, cw, ch, 120, 405, 'rgba(220, 220, 220, 0.7)', 'rgba(30, 30, 30, 0.72)');
    },
    true,
    true,
  );

  return { color, bump };
}

function drawBandedNoisePlanet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: [number, number, number][],
  turbulence: number,
  seed: number,
  waveFreq = 5,
): void {
  if (typeof ImageData === 'undefined') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i < palette.length; i++) {
      const [r, g, b] = palette[i];
      grad.addColorStop(i / Math.max(1, palette.length - 1), `rgb(${r},${g},${b})`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const nw = Math.min(w, 384);
  const nh = Math.min(h, 192);
  const tmp = createCanvasElement(nw, nh);
  const tCtx = tmp.getContext('2d');
  if (!tCtx) return;

  const img = tCtx.createImageData(nw, nh);
  const d = img.data;
  const maxIdx = palette.length - 1;

  for (let y = 0; y < nh; y++) {
    const v = y / nh;
    for (let x = 0; x < nw; x++) {
      const u = x / nw;
      const n = fbmWrap(u, v, waveFreq, 6, 4, seed);
      const eddy = fbmWrap(u + n * 0.08, v, waveFreq * 2, 10, 3, seed + 41);
      const bandCoord = clamp01(v + (n - 0.5) * turbulence + (eddy - 0.5) * turbulence * 0.45);
      const scaled = bandCoord * maxIdx;
      const i0 = Math.floor(scaled);
      const i1 = Math.min(maxIdx, i0 + 1);
      const f = scaled - i0;
      const p = (y * nw + x) * 4;
      d[p] = Math.round(lerp(palette[i0][0], palette[i1][0], f));
      d[p + 1] = Math.round(lerp(palette[i0][1], palette[i1][1], f));
      d[p + 2] = Math.round(lerp(palette[i0][2], palette[i1][2], f));
      d[p + 3] = 255;
    }
  }

  tCtx.putImageData(img, 0, 0);
  ctx.drawImage(tmp, 0, 0, w, h);
}

function createPlanetTextures(w: number, h: number): Record<string, CanvasTexture> {
  const Mercury = makeCanvas(w, h, (ctx, cw, ch) => {
    ctx.fillStyle = '#9c9489';
    ctx.fillRect(0, 0, cw, ch);
    const rand = mulberry32(110);
    for (let i = 0; i < 28; i++) {
      const x = rand() * cw;
      const y = rand() * ch;
      const r = (0.04 + rand() * 0.08) * cw;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(116, 108, 98, 0.48)' : 'rgba(178, 170, 158, 0.36)');
      g.addColorStop(1, 'rgba(156, 148, 137, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    drawCraters(ctx, cw, ch, 110, 111, 'rgba(218, 210, 198, 0.5)', 'rgba(66, 62, 56, 0.55)');
  });

  const Venus = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [208, 184, 140],
        [236, 214, 168],
        [248, 232, 194],
        [222, 188, 134],
        [244, 224, 182],
        [202, 166, 118],
      ],
      0.16,
      202,
      4,
    );
    // Subtle sulfuric chevron waves
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.22)';
    ctx.lineWidth = Math.max(2, ch * 0.03);
    for (let i = 0; i < 4; i++) {
      const y0 = ch * (0.28 + i * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.quadraticCurveTo(cw * 0.25, y0 - ch * 0.05, cw * 0.5, y0);
      ctx.quadraticCurveTo(cw * 0.75, y0 + ch * 0.05, cw, y0);
      ctx.stroke();
    }
  });

  const Mars = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [234, 228, 220], // north ice
        [176, 92, 58],
        [206, 104, 62],
        [142, 62, 36], // basalt belt
        [198, 96, 56],
        [164, 76, 44],
        [232, 226, 218], // south ice
      ],
      0.22,
      303,
      6,
    );

    // Syrtis Major / Tharsis dark basalt patches
    const patches = [
      [0.32, 0.48, 0.08, 0.12],
      [0.64, 0.56, 0.11, 0.1],
      [0.78, 0.42, 0.07, 0.09],
    ];
    for (const [px, py, rx, ry] of patches) {
      const g = ctx.createRadialGradient(px * cw, py * ch, 0, px * cw, py * ch, rx * cw);
      g.addColorStop(0, 'rgba(72, 28, 16, 0.62)');
      g.addColorStop(1, 'rgba(72, 28, 16, 0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(px * cw, py * ch);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx * cw, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Valles Marineris canyon rift
    ctx.strokeStyle = 'rgba(66, 22, 12, 0.72)';
    ctx.lineWidth = Math.max(1.8, ch * 0.012);
    ctx.beginPath();
    ctx.moveTo(cw * 0.42, ch * 0.54);
    ctx.quadraticCurveTo(cw * 0.5, ch * 0.56, cw * 0.58, ch * 0.53);
    ctx.stroke();

    drawCraters(ctx, cw, ch, 42, 304, 'rgba(236, 164, 118, 0.34)', 'rgba(84, 32, 18, 0.42)');

    // Crisp polar ice caps
    ctx.fillStyle = '#ece8e0';
    ctx.fillRect(0, 0, cw, Math.max(4, ch * 0.04));
    ctx.fillRect(0, ch - Math.max(4, ch * 0.04), cw, Math.max(4, ch * 0.04));
  });

  const Jupiter = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [136, 122, 108],
        [226, 206, 178],
        [176, 106, 66],
        [244, 228, 202],
        [192, 118, 74],
        [240, 224, 198],
        [164, 92, 54],
        [224, 202, 172],
        [132, 114, 98],
      ],
      0.085,
      505,
      8,
    );

    // Blue-grey equatorial festoons
    ctx.fillStyle = 'rgba(116, 134, 152, 0.42)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(cw * (0.08 + i * 0.16), ch * 0.46, cw * 0.035, ch * 0.018, 0.12, 0, Math.PI * 2);
      ctx.fill();
    }

    // Detailed Great Red Spot
    const gx = cw * 0.62;
    const gy = ch * 0.63;
    const rx = cw * 0.056;
    const ry = ch * 0.058;
    const spotGrad = ctx.createRadialGradient(gx, gy, ry * 0.1, gx, gy, rx);
    spotGrad.addColorStop(0, '#a8361c');
    spotGrad.addColorStop(0.55, '#cf5230');
    spotGrad.addColorStop(0.85, '#df8458');
    spotGrad.addColorStop(1, 'rgba(244, 226, 198, 0)');
    ctx.fillStyle = spotGrad;
    ctx.beginPath();
    ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(246, 232, 208, 0.68)';
    ctx.lineWidth = Math.max(1.2, ch * 0.008);
    ctx.beginPath();
    ctx.ellipse(gx, gy, rx * 0.96, ry * 0.96, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  const Saturn = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [152, 138, 108],
        [218, 198, 152],
        [236, 218, 174],
        [206, 182, 134],
        [244, 228, 188],
        [222, 198, 148],
        [188, 168, 126],
        [146, 132, 102],
      ],
      0.04,
      606,
      5,
    );
  });

  const Uranus = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [104, 192, 206],
        [136, 218, 226],
        [162, 234, 240],
        [134, 216, 224],
        [102, 186, 200],
      ],
      0.03,
      707,
      3,
    );
  });

  const Neptune = makeCanvas(w, h, (ctx, cw, ch) => {
    drawBandedNoisePlanet(
      ctx,
      cw,
      ch,
      [
        [36, 68, 138],
        [52, 98, 194],
        [72, 124, 224],
        [44, 82, 172],
        [64, 114, 214],
        [32, 58, 122],
      ],
      0.06,
      808,
      5,
    );

    // Great Dark Spot
    const gx = cw * 0.42;
    const gy = ch * 0.58;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, cw * 0.05);
    g.addColorStop(0, 'rgba(18, 34, 82, 0.8)');
    g.addColorStop(1, 'rgba(18, 34, 82, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(gx, gy, cw * 0.05, ch * 0.052, 0, 0, Math.PI * 2);
    ctx.fill();

    // High-altitude white methane cirrus streaks
    ctx.fillStyle = 'rgba(220, 238, 255, 0.72)';
    ctx.fillRect(cw * 0.24, ch * 0.34, cw * 0.09, Math.max(1.5, ch * 0.01));
    ctx.fillRect(cw * 0.64, ch * 0.66, cw * 0.07, Math.max(1.5, ch * 0.009));
    ctx.fillRect(cw * 0.48, ch * 0.55, cw * 0.06, Math.max(1.2, ch * 0.008));
  });

  return { Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune };
}

/**
 * Horizontal radial ring strip (u=0 inner edge -> u=1 outer edge) for Saturn's rings.
 * Includes D, C, B rings, sharp Cassini Division, A ring, Encke Gap, and F ring.
 */
function createSaturnRingTexture(w: number): CanvasTexture {
  return makeCanvas(
    w,
    32,
    (ctx, cw, ch) => {
      const rand = mulberry32(919);
      for (let x = 0; x < cw; x++) {
        const t = x / (cw - 1);
        const fine = 0.82 + 0.18 * Math.sin(t * 210) * Math.cos(t * 97) + (rand() - 0.5) * 0.08;
        let alpha = 0;
        let r = 216;
        let g = 198;
        let b = 160;

        if (t >= 0.02 && t < 0.1) {
          // D ring (faint inner)
          alpha = 0.18 * fine;
          r = 166;
          g = 152;
          b = 128;
        } else if (t >= 0.1 && t < 0.25) {
          // C ring (crepe ring)
          alpha = 0.42 * fine;
          r = 186;
          g = 168;
          b = 136;
        } else if (t >= 0.25 && t < 0.62) {
          // B ring (brightest & densest)
          alpha = 0.92 * clamp01(fine);
          r = 238;
          g = 218;
          b = 176;
        } else if (t >= 0.62 && t < 0.685) {
          // Cassini Division
          alpha = 0.04;
        } else if (t >= 0.685 && t < 0.91) {
          // Encke Gap around 0.855..0.868
          if (t >= 0.855 && t < 0.868) {
            alpha = 0.05;
          } else {
            alpha = 0.72 * fine;
            r = 214;
            g = 196;
            b = 162;
          }
        } else if (t >= 0.94 && t < 0.962) {
          // F ring (narrow shepherd strand)
          alpha = 0.48;
          r = 228;
          g = 212;
          b = 180;
        }

        ctx.fillStyle = `rgba(${r},${g},${b},${clamp01(alpha).toFixed(3)})`;
        ctx.fillRect(x, 0, 1, ch);
      }
    },
    false,
  );
}

/** Delicate icy-cyan radial ring strip for Uranus. */
function createUranusRingTexture(w: number): CanvasTexture {
  return makeCanvas(
    w,
    16,
    (ctx, cw, ch) => {
      const bands: [number, number, number][] = [
        [0.14, 0.014, 0.22],
        [0.32, 0.012, 0.28],
        [0.48, 0.018, 0.34],
        [0.64, 0.014, 0.26],
        [0.86, 0.032, 0.56], // Epsilon ring
      ];
      for (const [pos, width, alpha] of bands) {
        const x0 = Math.floor((pos - width * 0.5) * cw);
        const bw = Math.max(1, Math.ceil(width * cw));
        ctx.fillStyle = `rgba(176, 232, 240, ${alpha})`;
        ctx.fillRect(x0, 0, bw, ch);
      }
    },
    false,
  );
}

function createAsteroidRockTexture(): CanvasTexture {
  return makeCanvas(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c8c2b8';
    ctx.fillRect(0, 0, w, h);

    const rand = mulberry32(1212);
    for (let i = 0; i < 48; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 4 + rand() * 14;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(60, 56, 52, 0.35)' : 'rgba(242, 236, 224, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawCraters(ctx, w, h, 26, 1313, 'rgba(248, 244, 236, 0.45)', 'rgba(42, 38, 36, 0.55)');
  });
}

function createSupernovaRemnantTexture(): CanvasTexture {
  return makeCanvas(
    128,
    128,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;

      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 56);
      core.addColorStop(0, 'rgba(255, 255, 255, 1)');
      core.addColorStop(0.16, 'rgba(255, 255, 255, 0.72)');
      core.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
      core.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a0 = i * 1.05;
        ctx.beginPath();
        ctx.arc(cx, cy, 26 + (i % 3) * 8, a0, a0 + 0.75);
        ctx.stroke();
      }
    },
    false,
  );
}

function createNebulaCloudTexture(): CanvasTexture {
  return makeCanvas(
    128,
    128,
    (ctx, w, h) => {
      const blobs = [
        [64, 64, 54, 0.55],
        [46, 54, 34, 0.42],
        [82, 72, 32, 0.42],
        [58, 82, 28, 0.34],
      ];
      for (const [x, y, r, alpha] of blobs) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        g.addColorStop(0.55, `rgba(255, 255, 255, ${alpha * 0.35})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.fillStyle = '#ffffff';
      for (const [sx, sy] of [
        [62, 62],
        [68, 58],
        [56, 68],
      ]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    false,
  );
}

function createGalaxySpiralTexture(): CanvasTexture {
  return makeCanvas(
    128,
    128,
    (ctx, w, h) => {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.48);
      ctx.scale(1.0, 0.44);

      const disk = ctx.createRadialGradient(0, 0, 0, 0, 0, 56);
      disk.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      disk.addColorStop(0.24, 'rgba(255, 255, 255, 0.58)');
      disk.addColorStop(0.65, 'rgba(255, 255, 255, 0.16)');
      disk.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = disk;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0.2, 2.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 32, Math.PI + 0.2, Math.PI + 2.5);
      ctx.stroke();

      ctx.restore();
    },
    false,
  );
}

/** Crisp bright core + 4-point diffraction spikes (pure radial/linear gradients). */
function createStarDiffractionTexture(): CanvasTexture {
  return makeCanvas(
    128,
    128,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;

      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 60);
      glow.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      glow.addColorStop(0.1, 'rgba(255, 255, 255, 0.82)');
      glow.addColorStop(0.28, 'rgba(255, 255, 255, 0.26)');
      glow.addColorStop(0.65, 'rgba(255, 255, 255, 0.05)');
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // 4-point diffraction spikes
      const hSpike = ctx.createLinearGradient(0, cy, w, cy);
      hSpike.addColorStop(0, 'rgba(255,255,255,0)');
      hSpike.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      hSpike.addColorStop(0.5, 'rgba(255,255,255,0.92)');
      hSpike.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      hSpike.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hSpike;
      ctx.fillRect(0, cy - 1.5, w, 3);

      const vSpike = ctx.createLinearGradient(cx, 0, cx, h);
      vSpike.addColorStop(0, 'rgba(255,255,255,0)');
      vSpike.addColorStop(0.45, 'rgba(255,255,255,0.45)');
      vSpike.addColorStop(0.5, 'rgba(255,255,255,0.92)');
      vSpike.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      vSpike.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = vSpike;
      ctx.fillRect(cx - 1.5, 0, 3, h);
    },
    false,
  );
}

/**
 * Generates all procedural 3D textures scaled to the requested quality tier (pure Canvas 2D gradients).
 */
export function createProceduralTextureBank(
  tier: TextureQualityTier = 'medium',
  coastlines?: number[][],
): ProceduralTextureBank {
  const res = TIER_RES[resolveTier(tier)];
  const earth = createEarthTextureSet(res.earthW, res.earthH, coastlines);
  const moon = createMoonTextureSet(res.planetW, res.planetH);

  return {
    earthSurface: earth.day,
    earthSpecular: earth.specular,
    earthNightLights: earth.night,
    earthClouds: earth.clouds,
    sun: createSunTexture(res.planetW, res.planetH),
    moon: moon.color,
    moonBump: moon.bump,
    planets: createPlanetTextures(res.planetW, res.planetH),
    saturnRing: createSaturnRingTexture(res.ringW),
    uranusRing: createUranusRingTexture(Math.max(128, Math.floor(res.ringW * 0.5))),
    asteroidRock: createAsteroidRockTexture(),
    supernovaRemnant: createSupernovaRemnantTexture(),
    nebulaCloud: createNebulaCloudTexture(),
    galaxySpiral: createGalaxySpiralTexture(),
    starDiffraction: createStarDiffractionTexture(),
  };
}

export function disposeTextureBank(bank: ProceduralTextureBank): void {
  bank.earthSurface.dispose();
  bank.earthSpecular.dispose();
  bank.earthNightLights.dispose();
  bank.earthClouds.dispose();
  bank.sun.dispose();
  bank.moon.dispose();
  bank.moonBump.dispose();
  bank.saturnRing.dispose();
  bank.uranusRing.dispose();
  bank.asteroidRock.dispose();
  bank.supernovaRemnant.dispose();
  bank.nebulaCloud.dispose();
  bank.galaxySpiral.dispose();
  bank.starDiffraction.dispose();
  for (const tex of Object.values(bank.planets)) {
    tex.dispose();
  }
}
