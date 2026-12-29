import type { CameraMode, Vec3 } from './globeMath';

const DEG2RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

export type GalaxyLandmarkKind =
  | 'core'
  | 'system'
  | 'nebula'
  | 'pulsar'
  | 'cluster'
  | 'satellite';

export interface GalaxyLandmark {
  id: string;
  name: string;
  category: string;
  region: string;
  position: Vec3;
  distanceLy: number;
  description: string;
  colorHex: string;
  kind: GalaxyLandmarkKind;
  diveMode?: CameraMode;
  radiusScene: number;
}

export interface GalaxyStarBuffers {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  omegas: Float32Array;
  phases: Float32Array;
  count: number;
}

export interface GalaxyNebulaCloud {
  position: Vec3;
  colorHex: string;
  size: number;
  alpha: number;
  omega: number;
  phase: number;
  kind: 'emission' | 'reflection' | 'dust';
}

export interface GalaxyCameraState {
  yawDeg: number;
  pitchDeg: number;
  distance: number;
  target: Vec3;
}

/** Disk radius in scene units (1 unit ~ 300 ly => ~54,000 ly radius). */
export const GALAXY_DISK_RADIUS = 180;

/** Approximate Milky Way differential rotation constants (flat-ish curve). */
const ROTATION_VELOCITY = 1.65;
const ROTATION_CORE_RADIUS = 22;

/** Tilted central bar angle (radians), ~27° off the Sol–Sgr A* axis. */
const BAR_ANGLE_RAD = 0.44;
const BAR_HALF_LENGTH = 44;
const BAR_HALF_WIDTH = 13;

/**
 * Curated real landmarks mapped into Milky Way scene coordinates
 * (Sgr A* at origin, Sol on the Orion Spur at (-88, 2.2, 16), 1 unit ~ 300 ly).
 * Extragalactic satellites (LMC, SMC, M31) are placed scenically beyond the disk
 * while preserving their true distanceLy values.
 */
export const GALAXY_LANDMARKS: GalaxyLandmark[] = [
  {
    id: 'sgr-a',
    name: 'Sagittarius A*',
    category: 'Buraco Negro Supermassivo',
    region: 'Núcleo Galáctico',
    position: { x: 0, y: 0, z: 0 },
    distanceLy: 26_670,
    description:
      'Buraco negro central com ~4,3 milhões de massas solares ancorando a dinâmica da Via Láctea.',
    colorHex: '#ffbe66',
    kind: 'core',
    radiusScene: 7.5,
  },
  {
    id: 'sol',
    name: 'Sistema Solar (Sol)',
    category: 'Estrela G2V · Nosso Endereço',
    region: 'Esporão de Órion',
    position: { x: -88, y: 2.2, z: 16 },
    distanceLy: 0,
    description:
      'Nossa estrela na borda interna do Esporão de Órion, a ~26.700 anos-luz do centro galáctico.',
    colorHex: '#ffd966',
    kind: 'system',
    diveMode: 'solar',
    radiusScene: 4.5,
  },
  {
    id: 'orion-nebula',
    name: 'Nebulosa de Órion (M42)',
    category: 'Nebulosa de Emissão · Berçário Estelar',
    region: 'Esporão de Órion',
    position: { x: -91.8, y: 0.7, z: 18.8 },
    distanceLy: 1_344,
    description:
      'Região H II mais próxima com formação massiva de estrelas, visível a olho nu na espada de Órion.',
    colorHex: '#ff6ba8',
    kind: 'nebula',
    radiusScene: 3.4,
  },
  {
    id: 'carina-nebula',
    name: 'Nebulosa de Carina (NGC 3372)',
    category: 'Nebulosa Difusa Gigante',
    region: 'Braço de Carina-Sagitário',
    position: { x: -74.8, y: 1.9, z: 41.0 },
    distanceLy: 8_500,
    description:
      'Berçário colossal quatro vezes maior que Órion, lar da hiper-gigante instável Eta Carinae.',
    colorHex: '#ff5f8a',
    kind: 'nebula',
    radiusScene: 4.0,
  },
  {
    id: 'eagle-nebula',
    name: 'Nebulosa da Águia (M16)',
    category: 'Nebulosa de Emissão · Pilares da Criação',
    region: 'Braço de Sagitário',
    position: { x: -67.3, y: 2.5, z: 5.3 },
    distanceLy: 7_000,
    description:
      'Famosa pelas colunas de gás molecular e poeira esculpidas por estrelas jovens massivas.',
    colorHex: '#e87860',
    kind: 'nebula',
    radiusScene: 3.5,
  },
  {
    id: 'crab-pulsar',
    name: 'Pulsar do Caranguejo (M1)',
    category: 'Remanescente de Supernova · Pulsar',
    region: 'Braço de Perseu',
    position: { x: -108.9, y: 0.0, z: 21.6 },
    distanceLy: 6_500,
    description:
      'Estrela de nêutrons girando 30 vezes por segundo no coração da supernova observada em 1054 d.C.',
    colorHex: '#48e5ff',
    kind: 'pulsar',
    radiusScene: 3.2,
  },
  {
    id: 'cygnus-x1',
    name: 'Cygnus X-1',
    category: 'Buraco Negro Estelar Binário',
    region: 'Esporão de Órion / Cisne',
    position: { x: -84.5, y: 3.5, z: -7.7 },
    distanceLy: 7_200,
    description:
      'Primeiro candidato confirmado a buraco negro (~21 massas solares) acretando gás de uma supergigante azul.',
    colorHex: '#63b8ff',
    kind: 'pulsar',
    radiusScene: 3.2,
  },
  {
    id: 'pleiades',
    name: 'Plêiades (M45)',
    category: 'Aglomerado Estelar Aberto',
    region: 'Esporão de Órion',
    position: { x: -91.4, y: 0.6, z: 14.5 },
    distanceLy: 444,
    description:
      'Jovens estrelas azuis de tipo B imersas em uma tênue nebulosa de reflexão de poeira interestelar.',
    colorHex: '#8fd0ff',
    kind: 'cluster',
    radiusScene: 2.8,
  },
  {
    id: 'lagoon-nebula',
    name: 'Nebulosa da Lagoa (M8)',
    category: 'Nebulosa de Emissão H II',
    region: 'Braço de Sagitário',
    position: { x: -74.9, y: 1.9, z: 12.2 },
    distanceLy: 4_100,
    description:
      'Extensa nuvem de hidrogênio ionizado na direção do centro galáctico, brilhante nos céus do sul.',
    colorHex: '#ff789e',
    kind: 'nebula',
    radiusScene: 3.3,
  },
  {
    id: 'omega-centauri',
    name: 'Ômega Centauri (NGC 5139)',
    category: 'Aglomerado Globular Gigante',
    region: 'Halo Galáctico Sul',
    position: { x: -46.2, y: 17.0, z: 51.8 },
    distanceLy: 17_090,
    description:
      'Maior aglomerado globular da Via Láctea (~10 milhões de estrelas), provável núcleo de uma galáxia anã capturada.',
    colorHex: '#ffdca2',
    kind: 'cluster',
    radiusScene: 4.4,
  },
  {
    id: 'westerlund-1',
    name: 'Westerlund 1',
    category: 'Superaglomerado Estelar',
    region: 'Braço de Escudo-Centauro',
    position: { x: -42.7, y: 1.9, z: 24.1 },
    distanceLy: 13_800,
    description:
      'O aglomerado estelar jovem mais massivo conhecido na galáxia, repleto de hipergigantes e magnetares.',
    colorHex: '#a5dbff',
    kind: 'cluster',
    radiusScene: 3.6,
  },
  {
    id: 'lmc',
    name: 'Grande Nuvem de Magalhães',
    category: 'Galáxia Satélite Irregular',
    region: 'Halo Extragaláctico Sul',
    position: { x: -42, y: -96, z: 162 },
    distanceLy: 163_000,
    description:
      'Maior galáxia satélite ativa da Via Láctea, abrigando a Nebulosa da Tarântula.',
    colorHex: '#94c0ff',
    kind: 'satellite',
    radiusScene: 14,
  },
  {
    id: 'smc',
    name: 'Pequena Nuvem de Magalhães',
    category: 'Galáxia Satélite Anã',
    region: 'Halo Extragaláctico Sul',
    position: { x: 18, y: -128, z: 172 },
    distanceLy: 206_000,
    description:
      'Galáxia anã irregular ligada gravitacionalmente à Grande Nuvem e à Via Láctea.',
    colorHex: '#a6c8ff',
    kind: 'satellite',
    radiusScene: 9.5,
  },
  {
    id: 'andromeda',
    name: 'Galáxia de Andrômeda (M31)',
    category: 'Galáxia Espiral Gigante',
    region: 'Grupo Local',
    position: { x: -245, y: -98, z: -225 },
    distanceLy: 2_537_000,
    description:
      'Nossa maior vizinha espiral (~1 trilhão de estrelas), em aproximação gradual com a Via Láctea.',
    colorHex: '#cadbff',
    kind: 'satellite',
    radiusScene: 24,
  },
];

/**
 * Default oblique view framing Sgr A*, the barred 4-arm disk, Sol in the
 * foreground-left Orion Spur, LMC/SMC in the lower foreground, and M31 beyond.
 */
export const DEFAULT_GALAXY_CAMERA: GalaxyCameraState = {
  yawDeg: -28,
  pitchDeg: 34,
  distance: 335,
  target: { x: -16, y: 0, z: 4 },
};

/**
 * Computes flat-ish differential angular velocity omega(r) = v / (r + rCore).
 * Inner stars orbit faster than outer spiral arms.
 */
export function computeGalacticOmega(radius: number): number {
  const safeR = Number.isFinite(radius) ? Math.max(0, radius) : 0;
  return ROTATION_VELOCITY / (safeR + ROTATION_CORE_RADIUS);
}

/** Deterministic PRNG (Mulberry32). */
function createRng(seed: number): () => number {
  let state = (seed | 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller standard normal sample. */
function gaussian(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(TWO_PI * u2);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  if (!Number.isFinite(num) || clean.length !== 6) {
    return [1, 1, 1];
  }
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

// Arm phase offsets (anchored from the tilted bar ends, winding clockwise seen from +Y)
const ARM_OFFSETS = [
  BAR_ANGLE_RAD,
  BAR_ANGLE_RAD + Math.PI,
  BAR_ANGLE_RAD + Math.PI * 0.52,
  BAR_ANGLE_RAD + Math.PI * 1.52,
];
const ARM_WEIGHTS = [0.32, 0.32, 0.18, 0.18];
const ARM_SPREAD_SCALE = [1.0, 1.0, 1.25, 1.25];
const SPIRAL_TWIST = 2.35;
const SPIRAL_INNER_R = 26;

function pickArmIndex(rng: () => number): number {
  const u = rng();
  let acc = 0;
  for (let i = 0; i < ARM_WEIGHTS.length; i++) {
    acc += ARM_WEIGHTS[i];
    if (u <= acc) return i;
  }
  return 0;
}

function sampleArmPosition(
  armIdx: number,
  radius: number,
  rng: () => number,
  spreadMult = 1,
): Vec3 {
  const twistAngle = SPIRAL_TWIST * Math.log(1 + Math.max(0, radius - 14) / 26);
  const armCenterAngle = ARM_OFFSETS[armIdx] + twistAngle;
  const angularScatter =
    (0.085 + 0.16 * (radius / GALAXY_DISK_RADIUS)) *
    ARM_SPREAD_SCALE[armIdx] *
    spreadMult;
  const angle = armCenterAngle + gaussian(rng) * angularScatter;
  const radialJitter = gaussian(rng) * (2.6 + 0.045 * radius) * spreadMult;
  const r = Math.max(10, radius + radialJitter);
  const scaleHeight = 1.4 + 0.026 * r;
  return {
    x: r * Math.cos(angle),
    y: gaussian(rng) * scaleHeight,
    z: r * Math.sin(angle),
  };
}

const COL_CORE_HOT: [number, number, number] = [1.0, 0.94, 0.78];
const COL_BULGE_GOLD: [number, number, number] = [1.0, 0.76, 0.46];
const COL_BULGE_AMBER: [number, number, number] = [0.92, 0.56, 0.34];
const COL_OB_BLUE: [number, number, number] = [0.64, 0.82, 1.0];
const COL_OB_WHITE: [number, number, number] = [0.87, 0.93, 1.0];
const COL_HII_ROSE: [number, number, number] = [1.0, 0.38, 0.64];
const COL_HII_MAGENTA: [number, number, number] = [0.92, 0.34, 0.76];
const COL_FGK_CREAM: [number, number, number] = [1.0, 0.93, 0.82];
const COL_FGK_GOLD: [number, number, number] = [0.98, 0.82, 0.58];
const COL_HALO_PALE: [number, number, number] = [0.76, 0.83, 0.96];

/**
 * Generates typed GPU-ready buffers for a barred 4-arm spiral Milky Way
 * with Orion Spur, H-II emission knots, golden bulge/bar, O/B arm stars,
 * F/G/K disk population, and globular halo stars.
 */
export function generateLivingGalaxyBuffers(
  starCount: number,
  seed = 20261229,
): GalaxyStarBuffers {
  const count =
    Number.isFinite(starCount) && starCount > 0 ? Math.floor(starCount) : 0;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const omegas = new Float32Array(count);
  const phases = new Float32Array(count);

  if (count === 0) {
    return { positions, colors, sizes, omegas, phases, count };
  }

  const rng = createRng(seed);
  const cosBar = Math.cos(BAR_ANGLE_RAD);
  const sinBar = Math.sin(BAR_ANGLE_RAD);

  for (let i = 0; i < count; i++) {
    const p = rng();
    let x = 0;
    let y = 0;
    let z = 0;
    let rgb: [number, number, number] = COL_FGK_CREAM;
    let size = 1.1;

    if (p < 0.16) {
      // Warm golden-cream galactic bulge / core
      const r = Math.pow(rng(), 1.85) * 34;
      const theta = rng() * TWO_PI;
      const yScale = 0.42 * (1 - r / 68);
      x = r * Math.cos(theta);
      z = r * Math.sin(theta);
      y = gaussian(rng) * (1.8 + r * yScale);
      const t = clamp01(r / 30);
      rgb =
        t < 0.5
          ? lerpRgb(COL_CORE_HOT, COL_BULGE_GOLD, t * 2)
          : lerpRgb(COL_BULGE_GOLD, COL_BULGE_AMBER, (t - 0.5) * 2);
      size = r < 8 ? 1.5 + rng() * 1.9 : 0.9 + rng() * 1.4;
    } else if (p < 0.26) {
      // Elongated central stellar bar tilted ~27° off Sol–Sgr A* axis
      const along = gaussian(rng) * (BAR_HALF_LENGTH * 0.56);
      const across = gaussian(rng) * (BAR_HALF_WIDTH * 0.48);
      const clampedAlong = Math.max(-BAR_HALF_LENGTH, Math.min(BAR_HALF_LENGTH, along));
      x = clampedAlong * cosBar - across * sinBar;
      z = clampedAlong * sinBar + across * cosBar;
      y = gaussian(rng) * (3.8 * (1 - Math.abs(clampedAlong) / 72));
      const t = clamp01(Math.abs(clampedAlong) / BAR_HALF_LENGTH);
      rgb = lerpRgb(COL_CORE_HOT, COL_BULGE_GOLD, 0.35 + 0.55 * t);
      size = 0.95 + rng() * 1.25;
    } else if (p < 0.76) {
      // 4 major logarithmic spiral arms (O/B blue-white, H-II rose knots, F/G/K disk)
      const armIdx = pickArmIndex(rng);
      const rNorm = Math.pow(rng(), 0.78);
      const radius = SPIRAL_INNER_R + rNorm * (GALAXY_DISK_RADIUS - SPIRAL_INNER_R);
      const pos = sampleArmPosition(armIdx, radius, rng, 1.0);
      x = pos.x;
      y = pos.y;
      z = pos.z;

      const kindRoll = rng();
      if (kindRoll < 0.12) {
        // H-II emission knot
        rgb = lerpRgb(COL_HII_ROSE, COL_HII_MAGENTA, rng());
        size = 1.6 + rng() * 2.1;
      } else if (kindRoll < 0.52) {
        // Young O/B blue-white arm star
        rgb = lerpRgb(COL_OB_BLUE, COL_OB_WHITE, rng());
        size = 1.0 + rng() * 1.5;
      } else {
        // F/G/K disk star
        rgb = lerpRgb(COL_FGK_CREAM, COL_FGK_GOLD, rng());
        size = 0.75 + rng() * 1.15;
      }
      // Subtle fade near outer rim
      const rimFade = 1 - 0.32 * clamp01((radius - 135) / 55);
      rgb = [rgb[0] * rimFade, rgb[1] * rimFade, rgb[2] * rimFade];
    } else if (p < 0.82) {
      // Orion Spur sweeping cleanly through Sol (-88, 2.2, 16)
      const s = (rng() - 0.48) * 56;
      const spineAngle = Math.atan2(16, -88) + s * 0.0095;
      const spineR = 89.5 + s * 0.34;
      const lateral = gaussian(rng) * 3.8;
      x = (spineR + lateral) * Math.cos(spineAngle);
      z = (spineR + lateral) * Math.sin(spineAngle);
      y = 1.6 + gaussian(rng) * 2.1;

      const kindRoll = rng();
      if (kindRoll < 0.16) {
        rgb = lerpRgb(COL_HII_ROSE, COL_HII_MAGENTA, rng());
        size = 1.5 + rng() * 1.8;
      } else if (kindRoll < 0.65) {
        rgb = lerpRgb(COL_OB_BLUE, COL_OB_WHITE, rng());
        size = 1.05 + rng() * 1.4;
      } else {
        rgb = lerpRgb(COL_FGK_CREAM, COL_FGK_GOLD, rng());
        size = 0.85 + rng() * 1.15;
      }
    } else {
      // Extended disk & globular halo for rich 3D volume
      const isHalo = rng() < 0.38;
      if (isHalo) {
        const r = Math.pow(rng(), 0.72) * (GALAXY_DISK_RADIUS * 0.96);
        const theta = rng() * TWO_PI;
        const elev = gaussian(rng) * (20 + 0.12 * r);
        x = r * Math.cos(theta);
        z = r * Math.sin(theta);
        y = Math.max(-52, Math.min(52, elev));
        rgb = lerpRgb(COL_HALO_PALE, COL_FGK_GOLD, rng() * 0.55);
        size = 0.65 + rng() * 0.95;
      } else {
        const r = 12 + Math.pow(rng(), 0.7) * (GALAXY_DISK_RADIUS * 1.02);
        const theta = rng() * TWO_PI;
        x = r * Math.cos(theta);
        z = r * Math.sin(theta);
        y = gaussian(rng) * (2.6 + 0.045 * r);
        rgb = lerpRgb(COL_FGK_GOLD, COL_BULGE_AMBER, rng() * 0.45);
        size = 0.65 + rng() * 0.9;
      }
    }

    // Rare foreground supergiant accents
    if (rng() < 0.018) {
      size = Math.min(4.6, size * 1.85 + 0.6);
    }

    const idx3 = i * 3;
    positions[idx3] = x;
    positions[idx3 + 1] = y;
    positions[idx3 + 2] = z;

    colors[idx3] = clamp01(rgb[0]);
    colors[idx3 + 1] = clamp01(rgb[1]);
    colors[idx3 + 2] = clamp01(rgb[2]);

    sizes[i] = size;
    const planarRadius = Math.hypot(x, z);
    omegas[i] = computeGalacticOmega(planarRadius);
    phases[i] = rng() * TWO_PI;
  }

  return { positions, colors, sizes, omegas, phases, count };
}

const EMISSION_COLORS = ['#ff5f8f', '#e85d88', '#ff8260', '#e84fa8'];
const REFLECTION_COLORS = ['#5fa8ff', '#70c4ff', '#8fb8ff'];
const DUST_COLORS = ['#c47a42', '#9c5935', '#d49a5a'];

/**
 * Generates volumetric emission, reflection, and warm dust clouds distributed
 * along the spiral arms, Orion Spur, and central bar edges.
 */
export function generateGalaxyNebulaClouds(
  count: number,
  seed = 20261230,
): GalaxyNebulaCloud[] {
  const safeCount =
    Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (safeCount === 0) return [];

  const rng = createRng(seed);
  const clouds: GalaxyNebulaCloud[] = new Array(safeCount);
  const cosBar = Math.cos(BAR_ANGLE_RAD);
  const sinBar = Math.sin(BAR_ANGLE_RAD);

  for (let i = 0; i < safeCount; i++) {
    const k = rng();
    let kind: GalaxyNebulaCloud['kind'];
    let colorHex: string;
    let size: number;
    let alpha: number;
    let pos: Vec3;

    if (k < 0.45) {
      kind = 'emission';
      colorHex = EMISSION_COLORS[Math.floor(rng() * EMISSION_COLORS.length)];
      const armIdx = pickArmIndex(rng);
      const radius = 32 + Math.pow(rng(), 0.85) * (GALAXY_DISK_RADIUS - 44);
      pos = sampleArmPosition(armIdx, radius, rng, 0.72);
      pos.y *= 0.65;
      size = 16 + rng() * 24;
      alpha = 0.14 + rng() * 0.14;
    } else if (k < 0.75) {
      kind = 'reflection';
      colorHex = REFLECTION_COLORS[Math.floor(rng() * REFLECTION_COLORS.length)];
      if (rng() < 0.2) {
        // Orion Spur reflection glow near Sol
        const s = (rng() - 0.5) * 44;
        const a = Math.atan2(16, -88) + s * 0.009;
        const r = 89.5 + s * 0.3;
        pos = {
          x: r * Math.cos(a),
          y: 1.8 + gaussian(rng) * 1.4,
          z: r * Math.sin(a),
        };
      } else {
        const armIdx = pickArmIndex(rng);
        const radius = 40 + rng() * (GALAXY_DISK_RADIUS - 52);
        pos = sampleArmPosition(armIdx, radius, rng, 0.9);
      }
      size = 20 + rng() * 24;
      alpha = 0.11 + rng() * 0.11;
    } else {
      kind = 'dust';
      colorHex = DUST_COLORS[Math.floor(rng() * DUST_COLORS.length)];
      if (rng() < 0.45) {
        const along = (rng() - 0.5) * 68;
        const across = gaussian(rng) * 8;
        pos = {
          x: along * cosBar - across * sinBar,
          y: gaussian(rng) * 2.2,
          z: along * sinBar + across * cosBar,
        };
      } else {
        const armIdx = pickArmIndex(rng);
        const radius = 28 + rng() * (GALAXY_DISK_RADIUS - 65);
        pos = sampleArmPosition(armIdx, radius, rng, 1.05);
      }
      size = 24 + rng() * 22;
      alpha = 0.08 + rng() * 0.1;
    }

    // Ensure colorHex is valid 6-digit hex (guaranteed by tables above)
    void hexToRgb01(colorHex);
    const planarRadius = Math.hypot(pos.x, pos.z);
    clouds[i] = {
      position: pos,
      colorHex,
      size,
      alpha,
      omega: computeGalacticOmega(planarRadius),
      phase: rng() * TWO_PI,
      kind,
    };
  }

  return clouds;
}

/** Converts galactic orbit camera state into a 3D world-space camera position. */
export function computeGalaxyCameraPosition(cam: GalaxyCameraState): Vec3 {
  const safeYaw = Number.isFinite(cam.yawDeg)
    ? cam.yawDeg
    : DEFAULT_GALAXY_CAMERA.yawDeg;
  const safePitch = Number.isFinite(cam.pitchDeg)
    ? Math.max(-85, Math.min(85, cam.pitchDeg))
    : DEFAULT_GALAXY_CAMERA.pitchDeg;
  const safeDist = Number.isFinite(cam.distance)
    ? Math.max(20, cam.distance)
    : DEFAULT_GALAXY_CAMERA.distance;
  const tx = Number.isFinite(cam.target?.x)
    ? cam.target.x
    : DEFAULT_GALAXY_CAMERA.target.x;
  const ty = Number.isFinite(cam.target?.y)
    ? cam.target.y
    : DEFAULT_GALAXY_CAMERA.target.y;
  const tz = Number.isFinite(cam.target?.z)
    ? cam.target.z
    : DEFAULT_GALAXY_CAMERA.target.z;

  const yawRad = safeYaw * DEG2RAD;
  const pitchRad = safePitch * DEG2RAD;
  const cosPitch = Math.cos(pitchRad);

  return {
    x: tx + safeDist * cosPitch * Math.sin(yawRad),
    y: ty + safeDist * Math.sin(pitchRad),
    z: tz + safeDist * cosPitch * Math.cos(yawRad),
  };
}
