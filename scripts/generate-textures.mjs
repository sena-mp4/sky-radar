import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const WIDTH = 512;
const HEIGHT = 512;
const OUT_DIR = path.resolve('public/textures');

const SQRT3 = Math.sqrt(3);
const TWO_PI = Math.PI * 2;

// ---------------------------------------------------------------------------
// PNG Encoder (Pure Node built-ins: Paeth scanline filter + zlib level 9 + CRC32)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = data.length;
  const out = Buffer.allocUnsafe(12 + len);
  out.writeUInt32BE(len, 0);
  typeBytes.copy(out, 4);
  if (len > 0) {
    data.copy(out, 8);
  }
  const crc = crc32(out.subarray(4, 8 + len));
  out.writeUInt32BE(crc, 8 + len);
  return out;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Encodes an 8-bit RGB (channels=3) or RGBA (channels=4) buffer into a valid
 * 512x512 PNG using PNG Paeth (type 4) scanline filtering and zlib level 9.
 */
function encodePng(width, height, pixels, channels) {
  if (channels !== 3 && channels !== 4) {
    throw new Error(`Unsupported channel count: ${channels}`);
  }
  const colorType = channels === 4 ? 6 : 2;
  const stride = width * channels;
  const raw = Buffer.allocUnsafe(height * (1 + stride));

  for (let y = 0; y < height; y++) {
    const srcRow = y * stride;
    const prevRow = (y - 1) * stride;
    const dstRow = y * (1 + stride);
    raw[dstRow] = 4; // PNG Paeth scanline filter

    for (let x = 0; x < stride; x++) {
      const orig = pixels[srcRow + x];
      const a = x >= channels ? pixels[srcRow + x - channels] : 0;
      const b = y > 0 ? pixels[prevRow + x] : 0;
      const c = y > 0 && x >= channels ? pixels[prevRow + x - channels] : 0;
      raw[dstRow + 1 + x] = (orig - paethPredictor(a, b, c)) & 0xff;
    }
  }

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0; // compression method: deflate
  ihdr[11] = 0; // filter method: adaptive
  ihdr[12] = 0; // interlace: none

  const idatData = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idatData),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Deterministic Seeded PRNG, Periodic Gradient Noise & Anti-Aliased SDFs
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy, seed) {
  let h =
    (Math.imul(ix, 374761393) +
      Math.imul(iy, 668265263) +
      Math.imul(seed, 1442695041)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return h >>> 0;
}

const GRAD_COUNT = 256;
const GRAD_X = new Float64Array(GRAD_COUNT);
const GRAD_Y = new Float64Array(GRAD_COUNT);
for (let i = 0; i < GRAD_COUNT; i++) {
  const angle = (i / GRAD_COUNT) * TWO_PI;
  GRAD_X[i] = Math.cos(angle);
  GRAD_Y[i] = Math.sin(angle);
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function clampByte(x) {
  const r = Math.round(x);
  return r < 0 ? 0 : r > 255 ? 255 : r;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function fadeQuintic(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function wrapInt(i, period) {
  const m = i % period;
  return m < 0 ? m + period : m;
}

/**
 * Periodic 2D gradient noise over normalized UV [0, 1)^2.
 * Returns signed value approximately in [-1, 1] with exact C^2 tile continuity.
 */
function periodicGradNoise(u, v, periodX, periodY, seed) {
  const px = u * periodX;
  const py = v * periodY;
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const fx = px - x0;
  const fy = py - y0;

  const ix0 = wrapInt(x0, periodX);
  const iy0 = wrapInt(y0, periodY);
  const ix1 = ix0 + 1 >= periodX ? 0 : ix0 + 1;
  const iy1 = iy0 + 1 >= periodY ? 0 : iy0 + 1;

  const g00 = hash2D(ix0, iy0, seed) & 255;
  const g10 = hash2D(ix1, iy0, seed) & 255;
  const g01 = hash2D(ix0, iy1, seed) & 255;
  const g11 = hash2D(ix1, iy1, seed) & 255;

  const n00 = GRAD_X[g00] * fx + GRAD_Y[g00] * fy;
  const n10 = GRAD_X[g10] * (fx - 1) + GRAD_Y[g10] * fy;
  const n01 = GRAD_X[g01] * fx + GRAD_Y[g01] * (fy - 1);
  const n11 = GRAD_X[g11] * (fx - 1) + GRAD_Y[g11] * (fy - 1);

  const wx = fadeQuintic(fx);
  const wy = fadeQuintic(fy);
  const nx0 = n00 + wx * (n10 - n00);
  const nx1 = n01 + wx * (n11 - n01);
  return Math.max(-1, Math.min(1, (nx0 + wy * (nx1 - nx0)) * 1.41421356));
}

const OCTAVE_OFFSETS_U = [0.13, 0.41, 0.79, 0.27, 0.63, 0.91, 0.37];
const OCTAVE_OFFSETS_V = [0.59, 0.17, 0.33, 0.83, 0.47, 0.11, 0.71];

/**
 * Seamless multi-octave periodic FBM returning [0, 1].
 */
function fbmPeriodic(u, v, basePeriodX, basePeriodY, octaves, gain, seed) {
  let sum = 0;
  let amp = 1;
  let ampNorm = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let i = 0; i < octaves; i++) {
    const ou = OCTAVE_OFFSETS_U[i % OCTAVE_OFFSETS_U.length];
    const ov = OCTAVE_OFFSETS_V[i % OCTAVE_OFFSETS_V.length];
    sum += amp * periodicGradNoise(u + ou, v + ov, px, py, seed + i * 101);
    ampNorm += amp;
    amp *= gain;
    px *= 2;
    py *= 2;
  }

  return clamp01(0.5 + 0.5 * (sum / ampNorm));
}

/**
 * Smooth C^inf ridged FBM without sharp aliased cusps, returning [0, 1].
 */
function ridgedFbmPeriodic(u, v, basePeriodX, basePeriodY, octaves, gain, seed) {
  let sum = 0;
  let amp = 1;
  let ampNorm = 0;
  let px = basePeriodX;
  let py = basePeriodY;

  for (let i = 0; i < octaves; i++) {
    const ou = OCTAVE_OFFSETS_U[(i + 2) % OCTAVE_OFFSETS_U.length];
    const ov = OCTAVE_OFFSETS_V[(i + 3) % OCTAVE_OFFSETS_V.length];
    const n = periodicGradNoise(u + ou, v + ov, px, py, seed + i * 137);
    const ridge = Math.max(0, 1 - Math.sqrt(n * n + 0.015));
    sum += amp * ridge * ridge;
    ampNorm += amp;
    amp *= gain;
    px *= 2;
    py *= 2;
  }

  return clamp01(sum / ampNorm);
}

/**
 * Exact 2D signed distance to a rounded box centered at origin.
 */
function sdRoundedBox(px, py, halfW, halfH, radius) {
  const qx = Math.abs(px) - (halfW - radius);
  const qy = Math.abs(py) - (halfH - radius);
  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  return Math.hypot(outX, outY) + Math.min(Math.max(qx, qy), 0) - radius;
}

/**
 * Exact 2D signed distance to a capsule segment between (ax, ay) and (bx, by).
 */
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 0 ? clamp01((pax * bax + pay * bay) / denom) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Seamless beveled hexagonal field over normalized UV [0, 1)^2.
 * Chooses integer (cols, rows) near cols/rows = sqrt(3) so hexagons are
 * isotropic AND tile with zero seams across all 4 borders.
 */
const HEX_SCRATCH = { edgeDist: 0, centerDist: 0, bevel: 0, cellHash: 0 };

function hexField(x, y, scale, out = HEX_SCRATCH) {
  const rows = Math.max(2, Math.round(scale));
  const cols = Math.max(4, Math.round(rows * SQRT3));
  const px = x * cols;
  const py = y * rows * SQRT3;

  const ax = Math.round(px);
  const ayCell = Math.round(py / SQRT3);
  const ay = ayCell * SQRT3;
  const adx = px - ax;
  const ady = py - ay;
  const ad2 = adx * adx + ady * ady;

  const bx = Math.round(px - 0.5) + 0.5;
  const byCell = Math.round(py / SQRT3 - 0.5) + 0.5;
  const by = byCell * SQRT3;
  const bdx = px - bx;
  const bdy = py - by;
  const bd2 = bdx * bdx + bdy * bdy;

  let dx;
  let dy;
  let cellX;
  let cellY;
  if (ad2 <= bd2) {
    dx = Math.abs(adx);
    dy = Math.abs(ady);
    cellX = wrapInt(ax, cols);
    cellY = wrapInt(ayCell, rows) * 2;
  } else {
    dx = Math.abs(bdx);
    dy = Math.abs(bdy);
    cellX = wrapInt(Math.floor(bx), cols);
    cellY = wrapInt(Math.floor(byCell), rows) * 2 + 1;
  }

  const hexMetric = Math.max(dx, dx * 0.5 + dy * 0.8660254037844386);
  const edgeDist = Math.max(0, 0.5 - hexMetric);
  const centerDist = Math.hypot(dx, dy);

  out.edgeDist = edgeDist;
  out.centerDist = centerDist;
  out.bevel = smoothstep(0.0, 0.08, edgeDist);
  out.cellHash = (hash2D(cellX, cellY, 7103) & 0xffff) / 65535;
  return out;
}

/**
 * Generates Poisson-biased crater descriptors on a toroidal [0,1)^2 canvas.
 */
function createCraterList(count, minR, maxR, depthScale, seed) {
  const rand = mulberry32(seed);
  const craters = [];

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const radius = lerp(maxR, minR, Math.pow(t, 0.72)) * (0.85 + rand() * 0.3);
    let bestU = rand();
    let bestV = rand();

    for (let attempt = 0; attempt < 14; attempt++) {
      const cu = rand();
      const cv = rand();
      let minSep = Infinity;
      for (let j = 0; j < craters.length; j++) {
        const other = craters[j];
        let dx = cu - other.u;
        let dy = cv - other.v;
        if (dx > 0.5) dx -= 1;
        if (dx < -0.5) dx += 1;
        if (dy > 0.5) dy -= 1;
        if (dy < -0.5) dy += 1;
        const d = Math.hypot(dx, dy) - (radius + other.r) * 0.72;
        if (d < minSep) minSep = d;
      }
      if (minSep > 0 || attempt === 0) {
        bestU = cu;
        bestV = cv;
        if (minSep > 0) break;
      }
    }

    craters.push({
      u: bestU,
      v: bestV,
      r: radius,
      depth: depthScale * (0.65 + 0.65 * (radius / maxR)),
      rim: depthScale * 0.34 * (0.7 + 0.55 * rand()),
    });
  }

  return craters;
}

const CRATER_SCRATCH = { delta: 0, floorMask: 0, rimMask: 0 };

/**
 * Evaluates domain-warped organic cosine bowl + smoothstep raised rim
 * across periodic craters so craters integrate naturally into rock strata.
 */
function evaluateCraters(u, v, craters, warpU, warpV, out = CRATER_SCRATCH) {
  let delta = 0;
  let floorMask = 0;
  let rimMask = 0;

  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    let dx = u - c.u;
    let dy = v - c.v;
    if (dx > 0.5) dx -= 1;
    if (dx < -0.5) dx += 1;
    if (dy > 0.5) dy -= 1;
    if (dy < -0.5) dy += 1;

    const maxExtent = c.r * 1.85;
    if (Math.abs(dx) > maxExtent || Math.abs(dy) > maxExtent) continue;

    // Asymmetric organic deformation proportional to crater radius
    const wdx = dx + warpU * c.r * 0.34;
    const wdy = dy + warpV * c.r * 0.34;
    const d2 = wdx * wdx + wdy * wdy;
    if (d2 >= maxExtent * maxExtent) continue;

    const t = Math.sqrt(d2) / c.r;
    if (t >= 1.55) continue;

    if (t < 1.0) {
      const bowl = 0.5 + 0.5 * Math.cos(Math.PI * t);
      delta -= c.depth * bowl;
      floorMask = Math.max(floorMask, smoothstep(0.92, 0.18, t));
    }

    if (t > 0.64 && t < 1.55) {
      const rimProfile = smoothstep(0.64, 0.98, t) * (1 - smoothstep(0.98, 1.55, t));
      delta += c.rim * rimProfile;
      rimMask = Math.max(rimMask, rimProfile);
    }
  }

  out.delta = delta;
  out.floorMask = floorMask;
  out.rimMask = rimMask;
  return out;
}

// ---------------------------------------------------------------------------
// Tangent-Space Normal Map Computation (3x3 Toroidal Sobel Kernel)
// ---------------------------------------------------------------------------

function buildNormalMapFromHeight(height, width, heightPx, strength) {
  const out = new Uint8Array(width * heightPx * 3);

  for (let y = 0; y < heightPx; y++) {
    const ym1 = y === 0 ? heightPx - 1 : y - 1;
    const yp1 = y === heightPx - 1 ? 0 : y + 1;
    const rowM1 = ym1 * width;
    const row0 = y * width;
    const rowP1 = yp1 * width;

    for (let x = 0; x < width; x++) {
      const xm1 = x === 0 ? width - 1 : x - 1;
      const xp1 = x === width - 1 ? 0 : x + 1;

      const tl = height[rowM1 + xm1];
      const tc = height[rowM1 + x];
      const tr = height[rowM1 + xp1];
      const ml = height[row0 + xm1];
      const mr = height[row0 + xp1];
      const bl = height[rowP1 + xm1];
      const bc = height[rowP1 + x];
      const br = height[rowP1 + xp1];

      // 3x3 Sobel derivatives in OpenGL UV convention (+u right, +v up)
      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.125;
      const dy = (tl + 2 * tc + tr - (bl + 2 * bc + br)) * 0.125;

      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (row0 + x) * 3;
      out[idx] = clampByte((nx * invLen + 1) * 0.5 * 255);
      out[idx + 1] = clampByte((ny * invLen + 1) * 0.5 * 255);
      out[idx + 2] = clampByte((nz * invLen + 1) * 0.5 * 255);
    }
  }

  return out;
}

function buildGrayscaleRgb(roughness, width, heightPx) {
  const total = width * heightPx;
  const out = new Uint8Array(total * 3);
  for (let i = 0; i < total; i++) {
    const v = clampByte(roughness[i] * 255);
    const p = i * 3;
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Surface Material Generators
// ---------------------------------------------------------------------------

function generateAsteroidSilicate() {
  const total = WIDTH * HEIGHT;
  const albedo = new Uint8Array(total * 3);
  const height = new Float32Array(total);
  const rough = new Float32Array(total);
  const craters = createCraterList(24, 0.022, 0.095, 0.18, 1001);

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const idx = y * WIDTH + x;

      const warpU = periodicGradNoise(u + 0.11, v + 0.37, 6, 6, 1103) * 0.075;
      const warpV = periodicGradNoise(u + 0.67, v + 0.19, 6, 6, 1109) * 0.075;

      const macro = fbmPeriodic(u + warpU, v + warpV, 6, 6, 5, 0.54, 1201);
      const ridges = ridgedFbmPeriodic(u + warpU * 0.85, v + warpV * 0.85, 8, 8, 5, 0.52, 1307);
      const grit = fbmPeriodic(u, v, 48, 48, 3, 0.5, 1409);

      const cr = evaluateCraters(u, v, craters, warpU * 4.5, warpV * 4.5);
      const terrainH = clamp01(0.46 + (macro - 0.5) * 0.38 + (ridges - 0.45) * 0.34 + (grit - 0.5) * 0.16);
      const h = clamp01(terrainH + cr.delta);
      height[idx] = h;

      // Warm silicate ochre-gray regolith driven primarily by rock ridges & mineral blotches
      const mineralShift = fbmPeriodic(u + 0.31, v + 0.73, 10, 10, 4, 0.52, 1511);
      const colorBase = clamp01(terrainH * 0.8 + (mineralShift - 0.5) * 0.25);

      let r = lerp(92, 174, colorBase) + (grit - 0.5) * 20;
      let g = lerp(84, 154, colorBase) + (grit - 0.5) * 16;
      let b = lerp(74, 131, colorBase) + (grit - 0.5) * 12;

      // Subtle regolith dust darkening inside bowls + rocky broken rim highlights
      const dustMod = cr.floorMask * (0.45 + 0.55 * macro);
      const rimMod = cr.rimMask * (0.35 + 0.65 * ridges);
      r = lerp(r, r * 0.82, dustMod * 0.55);
      g = lerp(g, g * 0.82, dustMod * 0.55);
      b = lerp(b, b * 0.84, dustMod * 0.55);

      r = lerp(r, r + 16, rimMod * 0.5);
      g = lerp(g, g + 14, rimMod * 0.5);
      b = lerp(b, b + 11, rimMod * 0.5);

      const p = idx * 3;
      albedo[p] = clampByte(r);
      albedo[p + 1] = clampByte(g);
      albedo[p + 2] = clampByte(b);

      rough[idx] = clamp01(
        0.84 - (ridges - 0.5) * 0.18 + dustMod * 0.09 - rimMod * 0.07 + (grit - 0.5) * 0.08,
      );
    }
  }

  return {
    albedo,
    normal: buildNormalMapFromHeight(height, WIDTH, HEIGHT, 7.6),
    roughness: buildGrayscaleRgb(rough, WIDTH, HEIGHT),
  };
}

function generateAsteroidMetallic() {
  const total = WIDTH * HEIGHT;
  const albedo = new Uint8Array(total * 3);
  const height = new Float32Array(total);
  const rough = new Float32Array(total);
  const pits = createCraterList(26, 0.014, 0.048, 0.16, 2003);

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const idx = y * WIDTH + x;

      // Integer-sheared anisotropic flow coordinates guarantee exact tile periodicity
      const warpA = periodicGradNoise(u + 0.17, v + 0.43, 4, 4, 2111) * 0.065;
      const warpB = periodicGradNoise(u + 0.53, v + 0.29, 4, 4, 2113) * 0.065;
      const su = 2 * (u + warpA) + (v + warpB);
      const sv = -(u + warpA) + 2 * (v + warpB);

      const striation = fbmPeriodic(su, sv, 4, 18, 4, 0.54, 2207);
      const veins = ridgedFbmPeriodic(su, sv, 4, 12, 4, 0.5, 2309);
      const microGrain = fbmPeriodic(su, sv, 12, 36, 3, 0.5, 2411);

      const cr = evaluateCraters(u, v, pits, warpA * 4.0, warpB * 4.0);
      const veinMask = smoothstep(0.46, 0.78, veins);

      const h = clamp01(
        0.5 +
          (striation - 0.5) * 0.3 +
          veinMask * 0.18 +
          (microGrain - 0.5) * 0.1 +
          cr.delta,
      );
      height[idx] = h;

      // Nickel-iron gunmetal slate + warm oxidized bronze/troilite mineral veins
      const bronzeNoise = fbmPeriodic(u + 0.22, v + 0.61, 8, 8, 3, 0.5, 2503);
      let r = lerp(56, 130, h);
      let g = lerp(61, 136, h);
      let b = lerp(70, 148, h);

      // Metallic bronze-nickel vein tint
      const vr = lerp(142, 172, bronzeNoise);
      const vg = lerp(124, 142, bronzeNoise);
      const vb = lerp(104, 114, bronzeNoise);
      r = lerp(r, vr, veinMask * 0.68);
      g = lerp(g, vg, veinMask * 0.56);
      b = lerp(b, vb, veinMask * 0.44);

      // Subtle pit shading modulated by striations so pits blend organically
      const pitDark = cr.floorMask * (0.55 + 0.45 * striation);
      r = lerp(r, r * 0.76, pitDark * 0.58);
      g = lerp(g, g * 0.77, pitDark * 0.58);
      b = lerp(b, b * 0.8, pitDark * 0.58);

      const rimGlint = cr.rimMask * (0.35 + 0.65 * veins);
      r = lerp(r, r + 22, rimGlint * 0.55);
      g = lerp(g, g + 22, rimGlint * 0.55);
      b = lerp(b, b + 24, rimGlint * 0.55);

      const p = idx * 3;
      albedo[p] = clampByte(r);
      albedo[p + 1] = clampByte(g);
      albedo[p + 2] = clampByte(b);

      // Metallic veins noticeably smoother than oxidized pockets & impact pits
      rough[idx] = clamp01(
        0.65 - veinMask * 0.29 - rimGlint * 0.12 + pitDark * 0.2 + (microGrain - 0.5) * 0.1,
      );
    }
  }

  return {
    albedo,
    normal: buildNormalMapFromHeight(height, WIDTH, HEIGHT, 6.2),
    roughness: buildGrayscaleRgb(rough, WIDTH, HEIGHT),
  };
}

function generateAsteroidCarbon() {
  const total = WIDTH * HEIGHT;
  const albedo = new Uint8Array(total * 3);
  const height = new Float32Array(total);
  const rough = new Float32Array(total);
  const craters = createCraterList(26, 0.018, 0.085, 0.18, 3001);

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const idx = y * WIDTH + x;

      const warpU = periodicGradNoise(u + 0.41, v + 0.17, 6, 6, 3109) * 0.07;
      const warpV = periodicGradNoise(u + 0.13, v + 0.79, 6, 6, 3119) * 0.07;

      const clumpy = fbmPeriodic(u + warpU, v + warpV, 8, 8, 5, 0.55, 3203);
      const ridges = ridgedFbmPeriodic(u + warpU * 0.6, v + warpV * 0.6, 10, 10, 4, 0.5, 3307);
      const grain = fbmPeriodic(u, v, 48, 48, 3, 0.5, 3407);

      const cr = evaluateCraters(u, v, craters, warpU * 4.5, warpV * 4.5);
      const terrainH = clamp01(0.48 + (clumpy - 0.5) * 0.38 + (ridges - 0.45) * 0.28 + (grain - 0.5) * 0.16);
      const h = clamp01(terrainH + cr.delta);
      height[idx] = h;

      // Dark carbonaceous charcoal / slate regolith
      const coolShift = fbmPeriodic(u + 0.5, v + 0.2, 12, 12, 3, 0.5, 3511);
      const tone = clamp01(terrainH * 0.85 + (coolShift - 0.5) * 0.2);

      let r = lerp(34, 78, tone) + (grain - 0.5) * 10;
      let g = lerp(36, 81, tone) + (grain - 0.5) * 10;
      let b = lerp(41, 88, tone) + (grain - 0.5) * 12;

      const dustMod = cr.floorMask * (0.45 + 0.55 * clumpy);
      const rimMod = cr.rimMask * (0.35 + 0.65 * ridges);
      r = lerp(r, r * 0.78, dustMod * 0.55);
      g = lerp(g, g * 0.78, dustMod * 0.55);
      b = lerp(b, b * 0.8, dustMod * 0.55);

      r = lerp(r, r + 10, rimMod * 0.45);
      g = lerp(g, g + 10, rimMod * 0.45);
      b = lerp(b, b + 11, rimMod * 0.45);

      const p = idx * 3;
      albedo[p] = clampByte(r);
      albedo[p + 1] = clampByte(g);
      albedo[p + 2] = clampByte(b);

      rough[idx] = clamp01(0.89 + dustMod * 0.08 - rimMod * 0.05 + (grain - 0.5) * 0.08);
    }
  }

  return {
    albedo,
    normal: buildNormalMapFromHeight(height, WIDTH, HEIGHT, 7.2),
    roughness: buildGrayscaleRgb(rough, WIDTH, HEIGHT),
  };
}

// Staggered asymmetric aerospace hull panels (zero checkerboard!)
const HULL_PLATES = [
  { cx: 0.31, cy: 0.25, hw: 0.305, hh: 0.245, r: 0.022, tone: 1.0 },
  { cx: 0.81, cy: 0.25, hw: 0.185, hh: 0.245, r: 0.022, tone: 0.96 },
  { cx: 0.19, cy: 0.75, hw: 0.185, hh: 0.245, r: 0.022, tone: 0.97 },
  { cx: 0.69, cy: 0.75, hw: 0.305, hh: 0.245, r: 0.022, tone: 1.02 },
];

function generateCockpitHull() {
  const total = WIDTH * HEIGHT;
  const albedo = new Uint8Array(total * 3);
  const height = new Float32Array(total);
  const rough = new Float32Array(total);
  const aa = 1.6 / WIDTH;

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const idx = y * WIDTH + x;

      // Evaluate nearest rounded aerospace plate (toroidally wrapped)
      let minSd = Infinity;
      let plateTone = 1.0;
      let localX = 0;
      let localY = 0;
      let plateHw = 0.2;
      let plateHh = 0.2;

      for (let i = 0; i < HULL_PLATES.length; i++) {
        const pl = HULL_PLATES[i];
        let dx = u - pl.cx;
        let dy = v - pl.cy;
        if (dx > 0.5) dx -= 1;
        if (dx < -0.5) dx += 1;
        if (dy > 0.5) dy -= 1;
        if (dy < -0.5) dy += 1;

        const sd = sdRoundedBox(dx, dy, pl.hw, pl.hh, pl.r);
        if (sd < minSd) {
          minSd = sd;
          plateTone = pl.tone;
          localX = dx;
          localY = dy;
          plateHw = pl.hw;
          plateHh = pl.hh;
        }
      }

      // Smooth bevel profile from recessed groove (sd > 0) up onto matte hull plate (sd < 0)
      const plateMask = 1 - smoothstep(-0.0045, 0.0025, minSd);
      const bevelBand = smoothstep(-0.008, -0.001, minSd) * (1 - smoothstep(-0.001, 0.003, minSd));

      // Subtle inner inspection sub-hatch inside primary bay 0 & bay 3
      let subGroove = 0;
      if (plateHw > 0.25) {
        const innerSd = sdRoundedBox(localX - 0.08, localY, 0.11, 0.135, 0.015);
        subGroove = 1 - smoothstep(0.0, 0.0032, Math.abs(innerSd));
      }

      // Smooth flush countersunk fastener dimples near rounded corners
      const fx = Math.abs(localX) - (plateHw - 0.026);
      const fy = Math.abs(localY) - (plateHh - 0.026);
      const rivetDist = Math.hypot(fx, fy);
      const rivetDimple =
        plateMask > 0.5 && rivetDist < 0.0085
          ? Math.cos((rivetDist / 0.0085) * (Math.PI * 0.5)) * 0.045
          : 0;

      // Subtle precision-milled hexagonal micro-lattice
      const hex = hexField(u, v, 24);
      const hexRelief = (hex.bevel - 0.72) * 0.018 * plateMask;

      // Anisotropic brushed graphite grain (horizontal) + gentle surface tonal cloud
      const brush = fbmPeriodic(u, v, 10, 140, 3, 0.52, 4101);
      const macroGrain = fbmPeriodic(u, v, 6, 6, 3, 0.5, 4201);

      const h = clamp01(
        0.34 +
          plateMask * 0.44 +
          bevelBand * 0.04 -
          subGroove * 0.14 -
          rivetDimple +
          hexRelief +
          (brush - 0.5) * 0.055 * plateMask +
          (macroGrain - 0.5) * 0.03,
      );
      height[idx] = h;

      // Matte NASA-Punk brushed graphite hull (#1b222c base = 27, 34, 44)
      let r = 27 * plateTone + (brush - 0.5) * 6 + (macroGrain - 0.5) * 4;
      let g = 34 * plateTone + (brush - 0.5) * 7 + (macroGrain - 0.5) * 4;
      let b = 44 * plateTone + (brush - 0.5) * 8 + (macroGrain - 0.5) * 5;

      // Subtle hex micro-lattice darkening in hex grooves
      const hexTint = (1 - hex.bevel) * 3.8 * plateMask;
      r -= hexTint;
      g -= hexTint;
      b -= hexTint;

      // Crisp bevel edge highlight & deep recessed seams
      r = lerp(14, r, plateMask) + bevelBand * 9 - subGroove * 11 - rivetDimple * 90;
      g = lerp(18, g, plateMask) + bevelBand * 11 - subGroove * 12 - rivetDimple * 100;
      b = lerp(24, b, plateMask) + bevelBand * 13 - subGroove * 14 - rivetDimple * 110;

      // Muted aerospace teal & amber stencil ticks (clean anti-aliased SDF bars)
      const tealBarSd = sdRoundedBox(u - 0.725, v - 0.068, 0.052, 0.0065, 0.0025);
      const tealMask = 1 - smoothstep(-aa, aa, tealBarSd);
      if (tealMask > 0) {
        r = lerp(r, 29, tealMask * 0.85);
        g = lerp(g, 134, tealMask * 0.85);
        b = lerp(b, 145, tealMask * 0.85);
      }

      const amberBarSd = sdRoundedBox(u - 0.818, v - 0.068, 0.026, 0.0065, 0.0025);
      const amberMask = 1 - smoothstep(-aa, aa, amberBarSd);
      if (amberMask > 0) {
        r = lerp(r, 178, amberMask * 0.88);
        g = lerp(g, 132, amberMask * 0.88);
        b = lerp(b, 34, amberMask * 0.88);
      }

      // Subtle technical alignment tick marks on lower primary bay
      let tickMask = 0;
      for (let t = 0; t < 4; t++) {
        const tx = 0.44 + t * 0.022;
        const tickSd = sdSegment(u, v, tx, 0.924, tx, 0.938) - 0.0022;
        const m = 1 - smoothstep(-aa, aa, tickSd);
        if (m > tickMask) tickMask = m;
      }
      if (tickMask > 0) {
        const useAmber = u > 0.49;
        r = lerp(r, useAmber ? 168 : 148, tickMask * 0.65);
        g = lerp(g, useAmber ? 124 : 152, tickMask * 0.65);
        b = lerp(b, useAmber ? 36 : 150, tickMask * 0.65);
      }

      const p = idx * 3;
      albedo[p] = clampByte(r);
      albedo[p + 1] = clampByte(g);
      albedo[p + 2] = clampByte(b);

      // Matte graphite plating, slightly lower roughness on brushed bevels, rough seams
      rough[idx] = clamp01(
        lerp(0.89, 0.72, plateMask) -
          bevelBand * 0.14 +
          subGroove * 0.08 +
          (1 - hex.bevel) * 0.035 * plateMask -
          (brush - 0.5) * 0.08,
      );
    }
  }

  return {
    albedo,
    normal: buildNormalMapFromHeight(height, WIDTH, HEIGHT, 6.8),
    roughness: buildGrayscaleRgb(rough, WIDTH, HEIGHT),
  };
}

function generateCeramicPanel() {
  const total = WIDTH * HEIGHT;
  const albedo = new Uint8Array(total * 3);
  const height = new Float32Array(total);
  const rough = new Float32Array(total);

  const rows = 4;
  const cols = 3;
  const cellW = 1 / cols;
  const cellH = 1 / rows;
  const halfW = cellW * 0.5 - 0.0065;
  const halfH = cellH * 0.5 - 0.0065;
  const cornerR = 0.02;
  const aa = 1.6 / WIDTH;

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    const baseRow = Math.floor(v * rows);

    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const idx = y * WIDTH + x;

      // Exact toroidal 3x3 staggered ceramic tile search
      let minSd = Infinity;
      let tileHash = 0.5;
      let bestRow = 0;
      let bestCol = 0;
      let bestDx = 0;
      let bestDy = 0;

      for (let dr = -1; dr <= 1; dr++) {
        const rr = baseRow + dr;
        const wrappedRow = wrapInt(rr, rows);
        const shift = (wrappedRow & 1) * 0.5;
        const baseCol = Math.floor(u * cols - shift);

        for (let dc = -1; dc <= 1; dc++) {
          const cc = baseCol + dc;
          const wrappedCol = wrapInt(cc, cols);
          const centerU = (cc + 0.5 + shift) * cellW;
          const centerV = (rr + 0.5) * cellH;
          const dx = u - centerU;
          const dy = v - centerV;
          const sd = sdRoundedBox(dx, dy, halfW, halfH, cornerR);
          if (sd < minSd) {
            minSd = sd;
            tileHash = (hash2D(wrappedCol, wrappedRow, 5501) & 0xffff) / 65535;
            bestRow = wrappedRow;
            bestCol = wrappedCol;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }

      // Smooth rounded ceramic pillow profile
      const tileMask = 1 - smoothstep(-0.004, 0.002, minSd);
      const pillow = smoothstep(0.002, -0.028, minSd);

      // Subtle woven hex micro-texture on tile surface
      const hex = hexField(u, v, 26);
      const hexWeave = (hex.bevel - 0.68) * 0.018 * pillow;

      // Soft ceramic patina & thermal grain
      const patina = fbmPeriodic(u, v, 8, 8, 3, 0.5, 5209);
      const microPore = fbmPeriodic(u, v, 32, 32, 3, 0.5, 5303);

      const h = clamp01(
        0.24 +
          tileMask * 0.36 +
          pillow * 0.24 +
          hexWeave +
          (patina - 0.5) * 0.04 * tileMask +
          (microPore - 0.5) * 0.03,
      );
      height[idx] = h;

      // Warm ivory NASA thermal ceramic (#dfd8cb = 223, 216, 203)
      const tileVar = (tileHash - 0.5) * 11;
      const edgeWear = (1 - pillow) * tileMask;
      let r = 223 + tileVar + (patina - 0.5) * 12 - edgeWear * 14 + (hex.bevel - 0.72) * 4.5;
      let g = 216 + tileVar + (patina - 0.5) * 11 - edgeWear * 15 + (hex.bevel - 0.72) * 4.5;
      let b = 203 + tileVar + (patina - 0.5) * 10 - edgeWear * 16 + (hex.bevel - 0.72) * 4;

      // Dark thermal gap seal in seams
      r = lerp(88, r, tileMask);
      g = lerp(84, g, tileMask);
      b = lerp(78, b, tileMask);

      // Subtle aerospace inspection calibration tick on select tile
      if (bestRow === 1 && bestCol === 1) {
        const tickA = sdSegment(bestDx, bestDy, -0.105, -0.072, -0.075, -0.072) - 0.0022;
        const tickB = sdSegment(bestDx, bestDy, -0.105, -0.072, -0.105, -0.052) - 0.0022;
        const mark = 1 - smoothstep(-aa, aa, Math.min(tickA, tickB));
        if (mark > 0) {
          r = lerp(r, 178, mark * 0.72);
          g = lerp(g, 92, mark * 0.72);
          b = lerp(b, 48, mark * 0.72);
        }
      }

      const p = idx * 3;
      albedo[p] = clampByte(r);
      albedo[p + 1] = clampByte(g);
      albedo[p + 2] = clampByte(b);

      // Satin-matte glazed ceramic faces, rougher sintered seams & edge wear
      rough[idx] = clamp01(
        lerp(0.86, 0.48, tileMask) -
          pillow * 0.07 +
          edgeWear * 0.14 +
          (1 - hex.bevel) * 0.035 * tileMask +
          (microPore - 0.5) * 0.06,
      );
    }
  }

  return {
    albedo,
    normal: buildNormalMapFromHeight(height, WIDTH, HEIGHT, 6.4),
    roughness: buildGrayscaleRgb(rough, WIDTH, HEIGHT),
  };
}

function generateNebulaVeil() {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);

  for (let y = 0; y < HEIGHT; y++) {
    const v = y / HEIGHT;
    const ny = (v - 0.5) * 2;
    for (let x = 0; x < WIDTH; x++) {
      const u = x / WIDTH;
      const nx = (u - 0.5) * 2;

      // Tilted elliptical base coordinates break circular symmetry naturally
      const rx = nx * 0.86 + ny * 0.34;
      const ry = -nx * 0.34 + ny * 1.15;
      const rEllip = Math.hypot(rx, ry);
      const rEdge = Math.hypot(nx, ny);

      // Hard radial edge guard ensures alpha === 0 cleanly before sprite borders
      const edgeGuard = 1 - smoothstep(0.68, 0.94, rEdge);
      const p = (y * WIDTH + x) * 4;

      if (edgeGuard <= 0) {
        rgba[p] = 16;
        rgba[p + 1] = 48;
        rgba[p + 2] = 98;
        rgba[p + 3] = 0;
        continue;
      }

      // Multi-stage domain-warped organic cosmic clouds & ionized filaments
      const warpX = (fbmPeriodic(u + 0.19, v + 0.37, 4, 4, 3, 0.55, 6101) - 0.5) * 0.32;
      const warpY = (fbmPeriodic(u + 0.61, v + 0.11, 4, 4, 3, 0.55, 6113) - 0.5) * 0.32;

      const cloudA = fbmPeriodic(u + warpX, v + warpY, 4, 4, 5, 0.56, 6203);
      const cloudB = fbmPeriodic(u - warpY * 0.8, v + warpX * 0.8, 6, 6, 4, 0.52, 6301);
      const filaments = ridgedFbmPeriodic(u + warpX * 1.15, v + warpY * 1.15, 4, 4, 4, 0.54, 6421);

      const radialCore = 1 - smoothstep(0.08, 0.96, rEllip + (cloudA - 0.5) * 0.56);
      const wisps = smoothstep(0.24, 0.84, cloudA * 0.52 + cloudB * 0.28 + filaments * 0.34);
      const alpha = clamp01(radialCore * edgeGuard * (0.16 + wisps * 0.84) * 0.9);

      // Deep space sapphire -> luminous cyan-teal emission -> warm cosmic dust
      let cr = lerp(14, 28, cloudA);
      let cg = lerp(42, 128, cloudA);
      let cb = lerp(96, 174, cloudA);

      // Cyan-teal ionized filament blend
      const cyanMix = smoothstep(0.38, 0.82, filaments * 0.85 + cloudB * 0.3);
      cr = lerp(cr, 36, cyanMix);
      cg = lerp(cg, 208, cyanMix);
      cb = lerp(cb, 222, cyanMix);

      // Warm cosmic dust accents along secondary ridges
      const dustMix = smoothstep(0.56, 0.86, cloudB) * (1 - cyanMix * 0.55);
      cr = lerp(cr, 224, dustMix * 0.72);
      cg = lerp(cg, 146, dustMix * 0.6);
      cb = lerp(cb, 88, dustMix * 0.48);

      // Luminous inner nebular heart
      const coreGlow = (1 - smoothstep(0.0, 0.45, rEllip)) * smoothstep(0.4, 0.85, cloudA);
      cr = lerp(cr, 196, coreGlow * 0.48);
      cg = lerp(cg, 232, coreGlow * 0.48);
      cb = lerp(cb, 242, coreGlow * 0.48);

      rgba[p] = clampByte(cr);
      rgba[p + 1] = clampByte(cg);
      rgba[p + 2] = clampByte(cb);
      rgba[p + 3] = clampByte(alpha * 255);
    }
  }

  return rgba;
}

// ---------------------------------------------------------------------------
// Asset Writing & Manifest Generation
// ---------------------------------------------------------------------------

function writePngFile(fileName, pixels, channels) {
  const fullPath = path.join(OUT_DIR, fileName);
  const pngBuffer = encodePng(WIDTH, HEIGHT, pixels, channels);
  fs.writeFileSync(fullPath, pngBuffer);
  return { fileName, bytes: pngBuffer.length };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const surfaces = [
    { key: 'asteroidSilicate', base: 'asteroid-silicate', gen: generateAsteroidSilicate },
    { key: 'asteroidMetallic', base: 'asteroid-metallic', gen: generateAsteroidMetallic },
    { key: 'asteroidCarbon', base: 'asteroid-carbon', gen: generateAsteroidCarbon },
    { key: 'cockpitHull', base: 'cockpit-hull', gen: generateCockpitHull },
    { key: 'ceramicPanel', base: 'ceramic-panel', gen: generateCeramicPanel },
  ];

  const written = [];
  const texturesManifest = {};

  for (const surface of surfaces) {
    const maps = surface.gen();
    const mapFile = `${surface.base}.png`;
    const normalFile = `${surface.base}-normal.png`;
    const roughFile = `${surface.base}-roughness.png`;

    written.push(writePngFile(mapFile, maps.albedo, 3));
    written.push(writePngFile(normalFile, maps.normal, 3));
    written.push(writePngFile(roughFile, maps.roughness, 3));

    texturesManifest[surface.key] = {
      map: `./textures/${mapFile}`,
      normalMap: `./textures/${normalFile}`,
      roughnessMap: `./textures/${roughFile}`,
    };
  }

  const nebulaPixels = generateNebulaVeil();
  written.push(writePngFile('nebula-veil.png', nebulaPixels, 4));

  const manifest = {
    version: 1,
    size: WIDTH,
    filter: 'linear-mipmap',
    textures: texturesManifest,
    overlays: {
      nebulaVeil: './textures/nebula-veil.png',
    },
  };

  const manifestPath = path.join(OUT_DIR, 'manifest.json');
  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(manifestPath, manifestJson, 'utf8');
  written.push({ fileName: 'manifest.json', bytes: Buffer.byteLength(manifestJson, 'utf8') });

  const totalBytes = written.reduce((acc, item) => acc + item.bytes, 0);
  console.log(`Generated ${written.length} files in ${OUT_DIR} (${(totalBytes / 1024).toFixed(1)} KB total):`);
  for (const item of written) {
    console.log(`  - ${item.fileName}: ${item.bytes} bytes`);
  }
}

main();
