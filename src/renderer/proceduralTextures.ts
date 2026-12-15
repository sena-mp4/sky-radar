import {
  CanvasTexture,
  ClampToEdgeWrapping,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';

export interface ProceduralTextureBank {
  earthSurface: CanvasTexture;
  sun: CanvasTexture;
  moon: CanvasTexture;
  planets: Record<string, CanvasTexture>;
  saturnRing: CanvasTexture;
  asteroidRock: CanvasTexture;
  supernovaRemnant: CanvasTexture;
  nebulaCloud: CanvasTexture;
  galaxySpiral: CanvasTexture;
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

function makeCanvas(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = true,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = repeatX ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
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
    const y = (0.1 + rand() * 0.8) * h;
    const r = 2 + rand() * (w * 0.045);

    ctx.fillStyle = rimColor;
    ctx.beginPath();
    ctx.arc(x - 0.6, y - 0.6, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pitColor;
    ctx.beginPath();
    ctx.arc(x + 0.5, y + 0.5, r * 0.82, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBandedTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseStops: [number, string][],
  bands: { y: number; h: number; color: string; alpha: number }[],
  seed: number,
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of baseStops) {
    grad.addColorStop(stop, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(seed);
  for (const band of bands) {
    ctx.globalAlpha = band.alpha;
    ctx.fillStyle = band.color;
    ctx.fillRect(0, band.y * h, w, band.h * h);
    // Subtle zonal eddies
    for (let i = 0; i < 6; i++) {
      const ex = rand() * w;
      const ey = (band.y + band.h * 0.5) * h;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 14 + rand() * 26, Math.max(1.5, band.h * h * 0.4), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function createEarthSurfaceTexture(): CanvasTexture {
  return makeCanvas(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c8d8e0');
    grad.addColorStop(0.08, '#17364c');
    grad.addColorStop(0.5, '#0c2236');
    grad.addColorStop(0.92, '#17364c');
    grad.addColorStop(1, '#c8d8e0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle oceanic bathymetry & tectonic bands
    const rand = mulberry32(9001);
    for (let i = 0; i < 70; i++) {
      const x = rand() * w;
      const y = (0.14 + rand() * 0.72) * h;
      const rx = 18 + rand() * 55;
      const ry = 8 + rand() * 22;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(31, 200, 212, 0.10)' : 'rgba(6, 13, 22, 0.28)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fine tactical scan micro-grain
    ctx.fillStyle = 'rgba(234, 230, 220, 0.03)';
    for (let y = 16; y < h - 16; y += 8) {
      ctx.fillRect(0, y, w, 1);
    }
  });
}

function createSunTexture(): CanvasTexture {
  return makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffa62b';
    ctx.fillRect(0, 0, w, h);

    const rand = mulberry32(101);
    for (let i = 0; i < 180; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 3 + rand() * 14;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 3 === 0 ? 'rgba(255, 244, 194, 0.45)' : 'rgba(232, 90, 36, 0.35)');
      g.addColorStop(1, 'rgba(255, 166, 43, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sunspots
    for (let i = 0; i < 6; i++) {
      const x = (0.15 + rand() * 0.7) * w;
      const y = (0.3 + rand() * 0.4) * h;
      ctx.fillStyle = 'rgba(130, 38, 8, 0.65)';
      ctx.beginPath();
      ctx.arc(x, y, 2.5 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createMoonTexture(): CanvasTexture {
  return makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#cfcbc2';
    ctx.fillRect(0, 0, w, h);

    // Basalt maria
    const rand = mulberry32(404);
    for (let i = 0; i < 22; i++) {
      const x = rand() * w;
      const y = (0.15 + rand() * 0.7) * h;
      const r = 10 + rand() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(92, 96, 104, 0.55)');
      g.addColorStop(1, 'rgba(92, 96, 104, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawCraters(ctx, w, h, 46, 405, 'rgba(244, 240, 232, 0.55)', 'rgba(84, 88, 96, 0.45)');
  });
}

function createPlanetTextures(): Record<string, CanvasTexture> {
  const Mercury = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9c9489';
    ctx.fillRect(0, 0, w, h);
    drawCraters(ctx, w, h, 55, 111, 'rgba(214, 206, 194, 0.48)', 'rgba(72, 68, 62, 0.5)');
  });

  const Venus = makeCanvas(256, 128, (ctx, w, h) => {
    drawBandedTexture(
      ctx,
      w,
      h,
      [
        [0, '#d8c298'],
        [0.5, '#f0deb8'],
        [1, '#cfa974'],
      ],
      [
        { y: 0.18, h: 0.14, color: '#e6ca96', alpha: 0.45 },
        { y: 0.42, h: 0.18, color: '#fff0cc', alpha: 0.38 },
        { y: 0.68, h: 0.12, color: '#c49b63', alpha: 0.4 },
      ],
      202,
    );
  });

  const Mars = makeCanvas(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c45b39';
    ctx.fillRect(0, 0, w, h);

    // Dark volcanic basalt basins
    const rand = mulberry32(303);
    for (let i = 0; i < 20; i++) {
      const x = rand() * w;
      const y = (0.18 + rand() * 0.64) * h;
      const r = 10 + rand() * 28;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(92, 34, 18, 0.58)' : 'rgba(226, 134, 84, 0.38)');
      g.addColorStop(1, 'rgba(196, 91, 57, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawCraters(ctx, w, h, 24, 304, 'rgba(235, 162, 118, 0.35)', 'rgba(84, 32, 18, 0.4)');

    // Polar ice caps
    ctx.fillStyle = '#eae6dc';
    ctx.fillRect(0, 0, w, 7);
    ctx.fillRect(0, h - 7, w, 7);
  });

  const Jupiter = makeCanvas(256, 128, (ctx, w, h) => {
    drawBandedTexture(
      ctx,
      w,
      h,
      [
        [0, '#96826c'],
        [0.2, '#e2cdb0'],
        [0.36, '#b86e44'],
        [0.5, '#f2e0c4'],
        [0.64, '#ad6840'],
        [0.82, '#dbc4a2'],
        [1, '#857360'],
      ],
      [
        { y: 0.25, h: 0.08, color: '#fff3de', alpha: 0.45 },
        { y: 0.38, h: 0.07, color: '#9c4e28', alpha: 0.55 },
        { y: 0.58, h: 0.09, color: '#a85a32', alpha: 0.5 },
        { y: 0.74, h: 0.06, color: '#efe0c8', alpha: 0.45 },
      ],
      505,
    );

    // Great Red Spot
    ctx.fillStyle = '#c85032';
    ctx.beginPath();
    ctx.ellipse(w * 0.62, h * 0.63, 14, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 228, 200, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  const Saturn = makeCanvas(256, 128, (ctx, w, h) => {
    drawBandedTexture(
      ctx,
      w,
      h,
      [
        [0, '#b09d78'],
        [0.25, '#e6d3a6'],
        [0.5, '#f2e2bc'],
        [0.75, '#d9c290'],
        [1, '#a6926e'],
      ],
      [
        { y: 0.22, h: 0.1, color: '#cdb484', alpha: 0.35 },
        { y: 0.52, h: 0.12, color: '#faeccb', alpha: 0.4 },
        { y: 0.72, h: 0.08, color: '#bfa678', alpha: 0.35 },
      ],
      606,
    );
  });

  const Uranus = makeCanvas(256, 128, (ctx, w, h) => {
    drawBandedTexture(
      ctx,
      w,
      h,
      [
        [0, '#6dc6d1'],
        [0.5, '#96e4ea'],
        [1, '#66b8c4'],
      ],
      [{ y: 0.42, h: 0.14, color: '#b7f0f5', alpha: 0.3 }],
      707,
    );
  });

  const Neptune = makeCanvas(256, 128, (ctx, w, h) => {
    drawBandedTexture(
      ctx,
      w,
      h,
      [
        [0, '#2a4a8a'],
        [0.5, '#3b6cd4'],
        [1, '#223d74'],
      ],
      [
        { y: 0.3, h: 0.08, color: '#588cf0', alpha: 0.42 },
        { y: 0.64, h: 0.06, color: '#8bb8ff', alpha: 0.35 },
      ],
      808,
    );

    // High-altitude white methane streaks
    ctx.fillStyle = 'rgba(220, 236, 255, 0.7)';
    ctx.fillRect(w * 0.24, h * 0.34, 24, 2.5);
    ctx.fillRect(w * 0.65, h * 0.66, 18, 2);
  });

  return { Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune };
}

function createSaturnRingTexture(): CanvasTexture {
  return makeCanvas(
    128,
    128,
    (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const maxR = w / 2;
      const innerR = maxR * (1.45 / 2.35);

      const drawRingBand = (
        r0Frac: number,
        r1Frac: number,
        color: string,
        alpha: number,
      ) => {
        const r0 = innerR + (maxR - innerR) * r0Frac;
        const r1 = innerR + (maxR - innerR) * r1Frac;
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1, r1 - r0);
        ctx.beginPath();
        ctx.arc(cx, cy, (r0 + r1) / 2, 0, Math.PI * 2);
        ctx.stroke();
      };

      drawRingBand(0.02, 0.25, '#c4b08b', 0.42);
      drawRingBand(0.27, 0.62, '#edd8ad', 0.85);
      // Cassini Division gap around 0.64..0.72
      drawRingBand(0.73, 0.96, '#d6c198', 0.68);
      ctx.globalAlpha = 1;
    },
    false,
  );
}

function createAsteroidRockTexture(): CanvasTexture {
  return makeCanvas(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c8c2b8';
    ctx.fillRect(0, 0, w, h);

    const rand = mulberry32(1212);
    // Mineral fractures & regolith tone variation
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

      // Shockwave filament arcs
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
      // Embedded young star cluster pinpoints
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

/** Generates all lightweight procedural 3D textures (<= 512px, zero shadowBlur). */
export function createProceduralTextureBank(): ProceduralTextureBank {
  return {
    earthSurface: createEarthSurfaceTexture(),
    sun: createSunTexture(),
    moon: createMoonTexture(),
    planets: createPlanetTextures(),
    saturnRing: createSaturnRingTexture(),
    asteroidRock: createAsteroidRockTexture(),
    supernovaRemnant: createSupernovaRemnantTexture(),
    nebulaCloud: createNebulaCloudTexture(),
    galaxySpiral: createGalaxySpiralTexture(),
  };
}

export function disposeTextureBank(bank: ProceduralTextureBank): void {
  bank.earthSurface.dispose();
  bank.sun.dispose();
  bank.moon.dispose();
  bank.saturnRing.dispose();
  bank.asteroidRock.dispose();
  bank.supernovaRemnant.dispose();
  bank.nebulaCloud.dispose();
  bank.galaxySpiral.dispose();
  for (const tex of Object.values(bank.planets)) {
    tex.dispose();
  }
}
