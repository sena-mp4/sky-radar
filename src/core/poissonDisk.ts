/**
 * Deterministic CPU Bridson Poisson-Disk Sampler (zero Three.js/DOM, zero runtime FPS cost).
 * Used once at initialization to organically distribute rocks across the Main Asteroid Belt,
 * Kuiper Belt, and star clusters without artificial clumping.
 */

export interface PoissonPoint2D {
  readonly x: number;
  readonly y: number;
}

/** Fast deterministic 32-bit seeded PRNG returning [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleBridsonRegion(
  outerR: number,
  innerR: number,
  minDist: number,
  maxSamples: number,
  seed: number,
  kAttempts = 24,
): PoissonPoint2D[] {
  if (
    !Number.isFinite(outerR) ||
    !Number.isFinite(innerR) ||
    !Number.isFinite(minDist) ||
    outerR <= 0 ||
    innerR < 0 ||
    innerR >= outerR ||
    minDist <= 0 ||
    maxSamples <= 0
  ) {
    return [];
  }

  const rand = mulberry32(seed);
  const cellSize = minDist / Math.SQRT2;
  const gridSpan = Math.ceil((outerR * 2) / cellSize) + 1;
  const origin = -outerR;
  const grid = new Int32Array(gridSpan * gridSpan);
  grid.fill(-1);

  const minDistSq = minDist * minDist;
  const innerRSq = innerR * innerR;
  const outerRSq = outerR * outerR;
  const points: PoissonPoint2D[] = [];
  const active: number[] = [];

  const toGrid = (x: number, y: number): [number, number] => [
    Math.floor((x - origin) / cellSize),
    Math.floor((y - origin) / cellSize),
  ];

  const fitsRegion = (x: number, y: number): boolean => {
    const rSq = x * x + y * y;
    return rSq >= innerRSq && rSq <= outerRSq;
  };

  const hasNeighborTooClose = (x: number, y: number): boolean => {
    const [gx, gy] = toGrid(x, y);
    const minX = Math.max(0, gx - 2);
    const maxX = Math.min(gridSpan - 1, gx + 2);
    const minY = Math.max(0, gy - 2);
    const maxY = Math.min(gridSpan - 1, gy + 2);
    for (let cy = minY; cy <= maxY; cy++) {
      const rowOffset = cy * gridSpan;
      for (let cx = minX; cx <= maxX; cx++) {
        const idx = grid[rowOffset + cx];
        if (idx < 0) continue;
        const p = points[idx];
        const dx = p.x - x;
        const dy = p.y - y;
        if (dx * dx + dy * dy < minDistSq) return true;
      }
    }
    return false;
  };

  const insertPoint = (x: number, y: number): void => {
    const [gx, gy] = toGrid(x, y);
    if (gx < 0 || gy < 0 || gx >= gridSpan || gy >= gridSpan) return;
    const idx = points.length;
    points.push({ x, y });
    active.push(idx);
    grid[gy * gridSpan + gx] = idx;
  };

  // Seed angularly around annulus/disk so narrow rings populate evenly without empty sectors
  const seedCount = innerR > 0 ? Math.min(16, Math.max(4, Math.floor(maxSamples / 40))) : 1;
  for (let s = 0; s < seedCount && points.length < maxSamples; s++) {
    const ang = ((s + rand() * 0.6) / seedCount) * Math.PI * 2;
    const r =
      innerR > 0
        ? Math.sqrt(innerRSq + rand() * (outerRSq - innerRSq))
        : Math.sqrt(rand()) * outerR * 0.35;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (fitsRegion(x, y) && !hasNeighborTooClose(x, y)) {
      insertPoint(x, y);
    }
  }

  while (active.length > 0 && points.length < maxSamples) {
    const pickIdx = Math.floor(rand() * active.length);
    const base = points[active[pickIdx]];
    let placed = false;

    for (let k = 0; k < kAttempts; k++) {
      const ang = rand() * Math.PI * 2;
      const dist = minDist * (1 + rand());
      const nx = base.x + Math.cos(ang) * dist;
      const ny = base.y + Math.sin(ang) * dist;
      if (!fitsRegion(nx, ny)) continue;
      if (hasNeighborTooClose(nx, ny)) continue;
      insertPoint(nx, ny);
      placed = true;
      break;
    }

    if (!placed) {
      active[pickIdx] = active[active.length - 1];
      active.pop();
    }
  }

  return points;
}

/** Organic Bridson Poisson-disk distribution inside a filled circle of radius `radius`. */
export function sampleDiskPoissonPoints(
  radius: number,
  minDist: number,
  maxSamples: number,
  seed = 1337,
): PoissonPoint2D[] {
  return sampleBridsonRegion(radius, 0, minDist, maxSamples, seed);
}

/** Organic Bridson Poisson-disk distribution inside an annulus `[innerR, outerR]`. */
export function sampleAnnularPoissonDisk(
  innerR: number,
  outerR: number,
  minDist: number,
  maxSamples: number,
  seed = 4242,
): PoissonPoint2D[] {
  return sampleBridsonRegion(outerR, innerR, minDist, maxSamples, seed);
}
