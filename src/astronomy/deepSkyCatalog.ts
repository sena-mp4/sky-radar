import { normalizeAzimuthDeg, raDecToEquatorialVec3, Vec3 } from './globeMath';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

// J2000 Galactic coordinate transform constants
const NGP_RA_DEG = 192.85948;
const NGP_DEC_DEG = 27.12825;
const L_NCP_DEG = 122.93192;

export type DeepSkyStyle = 'snr' | 'nebula' | 'galaxy';

export interface DeepSkyObject {
  id: string;
  name: string;
  category: string;
  raHours: number;
  decDeg: number;
  distanceLy: number;
  magnitude: number;
  angularSize: number;
  colorPrimary: string;
  colorSecondary: string;
  style: DeepSkyStyle;
  description: string;
}

export interface MilkyWaySample {
  eqDir: Vec3;
  size: number;
  alpha: number;
  tintHex: string;
}

export const DEEP_SKY_OBJECTS: DeepSkyObject[] = [
  {
    id: 'm1',
    name: 'Nebulosa do Caranguejo (M1)',
    category: 'Remanescente de Supernova · SN 1054',
    raHours: 5.5755,
    decDeg: 22.0145,
    distanceLy: 6500,
    magnitude: 8.4,
    angularSize: 18,
    colorPrimary: '#1fc8d4',
    colorSecondary: '#e85a24',
    style: 'snr',
    description: 'Nuvem em expansão alimentada por um pulsar central da supernova registrada em 1054 d.C.',
  },
  {
    id: 'vela',
    name: 'Remanescente de Vela (SNR)',
    category: 'Remanescente de Supernova',
    raHours: 8.59,
    decDeg: -45.17,
    distanceLy: 815,
    magnitude: 12.0,
    angularSize: 22,
    colorPrimary: '#1fc8d4',
    colorSecondary: '#e8b024',
    style: 'snr',
    description: 'Frente de choque filamentar de supernova próxima no hemisfério sul celeste.',
  },
  {
    id: 'casa',
    name: 'Cassiopeia A (Cas A)',
    category: 'Remanescente de Supernova',
    raHours: 23.39,
    decDeg: 58.815,
    distanceLy: 11000,
    magnitude: 11.5,
    angularSize: 16,
    colorPrimary: '#e85a24',
    colorSecondary: '#e8b024',
    style: 'snr',
    description: 'Um dos remanescentes de supernova mais jovens e intensos da Via Láctea.',
  },
  {
    id: 'm42',
    name: 'Nebulosa de Órion (M42)',
    category: 'Nebulosa Difusa / Berçário Estelar',
    raHours: 5.5881,
    decDeg: -5.3911,
    distanceLy: 1344,
    magnitude: 4.0,
    angularSize: 24,
    colorPrimary: '#e88b5a',
    colorSecondary: '#1fc8d4',
    style: 'nebula',
    description: 'Região H II visível a olho nu no Cinturão de Órion, rica em formação estelar.',
  },
  {
    id: 'ngc3372',
    name: 'Nebulosa de Carina (NGC 3372)',
    category: 'Nebulosa de Emissão',
    raHours: 10.751,
    decDeg: -59.867,
    distanceLy: 8500,
    magnitude: 1.0,
    angularSize: 26,
    colorPrimary: '#e8b024',
    colorSecondary: '#1fc8d4',
    style: 'nebula',
    description: 'Complexo gigantesco do céu austral que abriga a estrela hipermassiva Eta Carinae.',
  },
  {
    id: 'm31',
    name: 'Galáxia de Andrômeda (M31)',
    category: 'Galáxia Espiral',
    raHours: 0.7123,
    decDeg: 41.2688,
    distanceLy: 2_537_000,
    magnitude: 3.44,
    angularSize: 28,
    colorPrimary: '#eae6dc',
    colorSecondary: '#7dc9d6',
    style: 'galaxy',
    description: 'Galáxia espiral gigante mais próxima da Via Láctea, visível sob céus escuros.',
  },
];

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

/** Converts galactic coordinates (l, b in degrees) to J2000 equatorial (raHours, decDeg). */
export function galacticToEquatorial(
  lDeg: number,
  bDeg: number,
): { raHours: number; decDeg: number } {
  const b = bDeg * DEG2RAD;
  const dG = NGP_DEC_DEG * DEG2RAD;
  const dl = (L_NCP_DEG - lDeg) * DEG2RAD;

  const sinDec =
    Math.sin(b) * Math.sin(dG) + Math.cos(b) * Math.cos(dG) * Math.cos(dl);
  const decDeg = Math.asin(Math.max(-1, Math.min(1, sinDec))) * RAD2DEG;

  const y = Math.cos(b) * Math.sin(dl);
  const x =
    Math.sin(b) * Math.cos(dG) - Math.cos(b) * Math.sin(dG) * Math.cos(dl);
  const raDeg = normalizeAzimuthDeg(NGP_RA_DEG + Math.atan2(y, x) * RAD2DEG);

  return {
    raHours: raDeg / 15,
    decDeg,
  };
}

/** Generates deterministic J2000 samples along the Milky Way galactic plane. */
export function generateMilkyWaySamples(count = 900): MilkyWaySample[] {
  const safeCount = Math.max(0, Math.min(2500, Math.floor(count)));
  const rand = mulberry32(20261215);
  const samples: MilkyWaySample[] = [];
  const palette = ['#c9d3dc', '#eae6dc', '#d8c7a6', '#9fc2d1'];

  for (let i = 0; i < safeCount; i++) {
    // Concentrate slightly more points near Galactic Center (l near 0° / 360°)
    const u = rand();
    const lDeg = u < 0.35 ? (rand() - 0.5) * 90 : rand() * 360;
    const gaussianB = ((rand() + rand() + rand()) / 3 - 0.5) * 26;
    const { raHours, decDeg } = galacticToEquatorial(lDeg, gaussianB);
    const eqDir = raDecToEquatorialVec3(raHours, decDeg, 1);

    const latFade = Math.max(0.2, 1 - Math.abs(gaussianB) / 16);
    samples.push({
      eqDir,
      size: 2.2 + rand() * 3.4,
      alpha: (0.09 + rand() * 0.16) * latFade,
      tintHex: palette[Math.floor(rand() * palette.length)],
    });
  }

  return samples;
}
