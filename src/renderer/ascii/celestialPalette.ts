/**
 * Unified "Obsidian & Starlight" nocturnal ASCII color palette for all planets,
 * dwarf planets, moons, exoplanets, rings, asteroids, clouds, beacons, and nebulae.
 */

export const NOCTURNAL_VOID_HEX = '#030508';
export const NOCTURNAL_VOID_RGB: readonly [number, number, number] = [0.0118, 0.0196, 0.0314];

export interface CelestialPalette {
  readonly shadowTint: string;
  readonly midTint: string;
  readonly highlightTint: string;
  readonly oceanMidTint?: string;
  readonly oceanHighlightTint?: string;
  readonly atmosphereColor?: string;
}

export interface NebulaPalette {
  readonly coreColor: string;
  readonly outerColor: string;
  readonly accentColor: string;
}

export const CELESTIAL_PALETTES: Readonly<Record<string, CelestialPalette>> = {
  earth: {
    shadowTint: '#19382b',
    midTint: '#5d8f75',
    highlightTint: '#d8e7dc',
    oceanMidTint: '#5a96b8',
    oceanHighlightTint: '#c9e9f8',
    atmosphereColor: '#569bc2',
  },
  'earth-clouds': {
    shadowTint: '#17232b',
    midTint: '#7f99a8',
    highlightTint: '#e6eff2',
  },
  moon: {
    shadowTint: '#232933',
    midTint: '#8b9aa8',
    highlightTint: '#e4edf5',
  },
  phobos: {
    shadowTint: '#24201c',
    midTint: '#7a6c60',
    highlightTint: '#cfc3b6',
  },
  deimos: {
    shadowTint: '#24201c',
    midTint: '#85776a',
    highlightTint: '#d9cdc0',
  },
  mercury: {
    shadowTint: '#232933',
    midTint: '#8b9aa8',
    highlightTint: '#e4edf5',
  },
  mars: {
    shadowTint: '#3a1d19',
    midTint: '#a8553b',
    highlightTint: '#e8c2a6',
    atmosphereColor: '#b56347',
  },
  venus: {
    shadowTint: '#33281d',
    midTint: '#9e825a',
    highlightTint: '#e8dcc2',
    atmosphereColor: '#bfa271',
  },
  jupiter: {
    shadowTint: '#2d2521',
    midTint: '#9c7a5b',
    highlightTint: '#ebe0cf',
    atmosphereColor: '#b39574',
  },
  saturn: {
    shadowTint: '#2b261e',
    midTint: '#a89368',
    highlightTint: '#ede4ce',
    atmosphereColor: '#bda77b',
  },
  'saturn-ring': {
    shadowTint: '#4d412d',
    midTint: '#ccb382',
    highlightTint: '#f5ecd4',
  },
  uranus: {
    shadowTint: '#102b36',
    midTint: '#4b8ea3',
    highlightTint: '#c4ebf5',
    atmosphereColor: '#6cb3c7',
  },
  'uranus-ring': {
    shadowTint: '#193b47',
    midTint: '#62a4b8',
    highlightTint: '#bfe8f2',
  },
  neptune: {
    shadowTint: '#121e3d',
    midTint: '#4d6fb5',
    highlightTint: '#bdd6f7',
    atmosphereColor: '#567bc2',
  },
  vesta: {
    shadowTint: '#262320',
    midTint: '#8a8278',
    highlightTint: '#dad2c6',
  },
  ceres: {
    shadowTint: '#20242c',
    midTint: '#788290',
    highlightTint: '#cfd8e3',
  },
  sedna: {
    shadowTint: '#361915',
    midTint: '#a64d3b',
    highlightTint: '#e8b3a0',
  },
  mimas: {
    shadowTint: '#242933',
    midTint: '#87919e',
    highlightTint: '#dfe7f0',
  },
  rhea: {
    shadowTint: '#222730',
    midTint: '#8894a3',
    highlightTint: '#e0e9f2',
  },
  iapetus: {
    shadowTint: '#1f1c1a',
    midTint: '#7c746c',
    highlightTint: '#dfd8d0',
  },
  miranda: {
    shadowTint: '#1f2833',
    midTint: '#8094a8',
    highlightTint: '#dce8f2',
  },
  titania: {
    shadowTint: '#222933',
    midTint: '#82909e',
    highlightTint: '#dde6f0',
  },
  oberon: {
    shadowTint: '#242024',
    midTint: '#787075',
    highlightTint: '#cfc8cc',
  },
  pluto: {
    shadowTint: '#2b2420',
    midTint: '#9e8a7a',
    highlightTint: '#e8dfd5',
  },
  haumea: {
    shadowTint: '#212933',
    midTint: '#8da1b5',
    highlightTint: '#e3edf7',
  },
  makemake: {
    shadowTint: '#362119',
    midTint: '#9e684f',
    highlightTint: '#e3bda6',
  },
  eris: {
    shadowTint: '#202733',
    midTint: '#8c9eb5',
    highlightTint: '#e1ebf5',
  },
  charon: {
    shadowTint: '#24262b',
    midTint: '#767e8a',
    highlightTint: '#cdd6e0',
  },
  io: {
    shadowTint: '#382c18',
    midTint: '#a88948',
    highlightTint: '#ebe0b8',
  },
  europa: {
    shadowTint: '#1e2a36',
    midTint: '#7a98ab',
    highlightTint: '#dfecf5',
  },
  ganymede: {
    shadowTint: '#25282e',
    midTint: '#7b8491',
    highlightTint: '#d8e0e8',
  },
  callisto: {
    shadowTint: '#202329',
    midTint: '#666f7d',
    highlightTint: '#c8d0da',
  },
  enceladus: {
    shadowTint: '#192b36',
    midTint: '#88b4c9',
    highlightTint: '#e8f6fc',
  },
  titan: {
    shadowTint: '#362614',
    midTint: '#b08245',
    highlightTint: '#ecd19c',
    atmosphereColor: '#c2904a',
  },
  triton: {
    shadowTint: '#1d2733',
    midTint: '#7c94ad',
    highlightTint: '#dce8f5',
  },
  // Confirmed Exoplanets
  'proxima-b': {
    shadowTint: '#361f1a',
    midTint: '#a3644d',
    highlightTint: '#e6c4b0',
    atmosphereColor: '#b56e52',
  },
  'trappist-1b': {
    shadowTint: '#381910',
    midTint: '#b85a35',
    highlightTint: '#f2b88a',
    atmosphereColor: '#c9683f',
  },
  'trappist-1d': {
    shadowTint: '#2b241d',
    midTint: '#91806d',
    highlightTint: '#dfd2c0',
    atmosphereColor: '#a38f78',
  },
  'trappist-1e': {
    shadowTint: '#122a3a',
    midTint: '#4888ab',
    highlightTint: '#cae8f5',
    oceanMidTint: '#3f7fa6',
    oceanHighlightTint: '#bce3f5',
    atmosphereColor: '#569ec2',
  },
  'trappist-1f': {
    shadowTint: '#1b2c3b',
    midTint: '#739eb8',
    highlightTint: '#e3f2fa',
    atmosphereColor: '#7eb2cf',
  },
  'kepler-22b': {
    shadowTint: '#0f283d',
    midTint: '#3f8bbd',
    highlightTint: '#bfe8fa',
    oceanMidTint: '#357eb3',
    oceanHighlightTint: '#b3e3f7',
    atmosphereColor: '#4ea1d4',
  },
  'wasp-12b': {
    shadowTint: '#2b0f0a',
    midTint: '#bd4520',
    highlightTint: '#ffb36b',
    atmosphereColor: '#d95526',
  },
  poltergeist: {
    shadowTint: '#142433',
    midTint: '#598cb0',
    highlightTint: '#d6ecfa',
    atmosphereColor: '#6ea8cc',
  },
  'kepler-186f': {
    shadowTint: '#361a19',
    midTint: '#9e4e40',
    highlightTint: '#e3b5a6',
    atmosphereColor: '#b35c49',
  },
  'kepler-452b': {
    shadowTint: '#16302a',
    midTint: '#569182',
    highlightTint: '#cfe8df',
    oceanMidTint: '#47849e',
    oceanHighlightTint: '#bfe3ed',
    atmosphereColor: '#5da696',
  },
  '55-cancri-e': {
    shadowTint: '#3b150e',
    midTint: '#cf5227',
    highlightTint: '#ffd08a',
    atmosphereColor: '#d9632b',
  },
  'hd-189733-b': {
    shadowTint: '#0d1d45',
    midTint: '#3165c4',
    highlightTint: '#a8cdfa',
    atmosphereColor: '#3f78db',
  },
  'k2-18-b': {
    shadowTint: '#102838',
    midTint: '#428aa6',
    highlightTint: '#c2e6f2',
    oceanMidTint: '#387e99',
    oceanHighlightTint: '#b8e0ed',
    atmosphereColor: '#4c9eb8',
  },
  '51-pegasi-b': {
    shadowTint: '#362314',
    midTint: '#b87f44',
    highlightTint: '#f0cfa0',
    atmosphereColor: '#c98e4e',
  },
  beacon: {
    shadowTint: '#161e29',
    midTint: '#8a7246',
    highlightTint: '#f2d394',
  },
  asteroid: {
    shadowTint: '#222730',
    midTint: '#7b8794',
    highlightTint: '#d6e0ea',
  },
  'asteroid-hazardous': {
    shadowTint: '#3a1f1c',
    midTint: '#a65a48',
    highlightTint: '#e6c2b5',
  },
};

export const NOCTURNAL_NEBULA_PALETTES: Readonly<Record<string, NebulaPalette>> = {
  'orion-nebula': {
    coreColor: '#b8768d',
    outerColor: '#283d5e',
    accentColor: '#7ebad1',
  },
  'carina-nebula': {
    coreColor: '#b88365',
    outerColor: '#253954',
    accentColor: '#d9be9f',
  },
  'eagle-nebula': {
    coreColor: '#ad946b',
    outerColor: '#21444e',
    accentColor: '#7eb8b2',
  },
  'crab-nebula': {
    coreColor: '#69a6bf',
    outerColor: '#6e3d35',
    accentColor: '#b5dce8',
  },
  'lagoon-nebula': {
    coreColor: '#d97898',
    outerColor: '#3f2c5c',
    accentColor: '#e8c4d1',
  },
  'helix-nebula': {
    coreColor: '#6dd8e8',
    outerColor: '#b34e3e',
    accentColor: '#e3f6ff',
  },
  'ring-nebula': {
    coreColor: '#6de8c0',
    outerColor: '#bf5640',
    accentColor: '#c9f2ff',
  },
  'rosette-nebula': {
    coreColor: '#e86884',
    outerColor: '#4f2848',
    accentColor: '#9be0ff',
  },
  pleiades: {
    coreColor: '#a8d8ff',
    outerColor: '#2e528c',
    accentColor: '#ebf6ff',
  },
  'omega-centauri': {
    coreColor: '#ffe8b3',
    outerColor: '#52688c',
    accentColor: '#fff5d6',
  },
  'hercules-m13': {
    coreColor: '#ffe0a8',
    outerColor: '#48608c',
    accentColor: '#d9ebff',
  },
  'andromeda-m31': {
    coreColor: '#ffdfa8',
    outerColor: '#42609e',
    accentColor: '#c4e0ff',
  },
  'triangulum-m33': {
    coreColor: '#d9ecff',
    outerColor: '#3f76c9',
    accentColor: '#9be0ff',
  },
  lmc: {
    coreColor: '#ffebf0',
    outerColor: '#4d73b8',
    accentColor: '#ff8cb8',
  },
  smc: {
    coreColor: '#e8efff',
    outerColor: '#46679e',
    accentColor: '#b8dcff',
  },
  'sombrero-m104': {
    coreColor: '#ffe7b3',
    outerColor: '#5c4b3a',
    accentColor: '#ffd28a',
  },
  'whirlpool-m51': {
    coreColor: '#ffdfb8',
    outerColor: '#486db5',
    accentColor: '#ff82ab',
  },
};

export function getCelestialPalette(bodyId: string): CelestialPalette {
  return CELESTIAL_PALETTES[bodyId] ?? CELESTIAL_PALETTES.asteroid;
}

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean.length === 6 ? clean : '7b8794', 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function gradeToCelestialPalette(
  rawRgb: readonly [number, number, number],
  palette: CelestialPalette,
  isOcean = false,
): [number, number, number] {
  const lum = clamp01(rawRgb[0] * 0.299 + rawRgb[1] * 0.587 + rawRgb[2] * 0.114);
  const sh = hexToRgbNormalized(isOcean ? '#122b3e' : palette.shadowTint);
  const mid = hexToRgbNormalized(
    isOcean && palette.oceanMidTint ? palette.oceanMidTint : palette.midTint,
  );
  const hi = hexToRgbNormalized(
    isOcean && palette.oceanHighlightTint ? palette.oceanHighlightTint : palette.highlightTint,
  );

  const graded: [number, number, number] =
    lum < 0.5
      ? [
          lerp(sh[0], mid[0], lum * 2.0),
          lerp(sh[1], mid[1], lum * 2.0),
          lerp(sh[2], mid[2], lum * 2.0),
        ]
      : [
          lerp(mid[0], hi[0], (lum - 0.5) * 2.0),
          lerp(mid[1], hi[1], (lum - 0.5) * 2.0),
          lerp(mid[2], hi[2], (lum - 0.5) * 2.0),
        ];

  const chromaKeep = isOcean ? 0.08 : 0.14;
  return [
    clamp01(lerp(graded[0], rawRgb[0] * 0.88 + graded[0] * 0.12, chromaKeep)),
    clamp01(lerp(graded[1], rawRgb[1] * 0.88 + graded[1] * 0.12, chromaKeep)),
    clamp01(lerp(graded[2], rawRgb[2] * 0.88 + graded[2] * 0.12, chromaKeep)),
  ];
}

export const CELESTIAL_PALETTE_GLSL = /* glsl */ `
vec3 gradeToCelestialPalette(
  vec3 rawColor,
  float texLum,
  float oceanMask,
  vec3 shadowTint,
  vec3 midTint,
  vec3 highlightTint,
  vec3 oceanShadowTint,
  vec3 oceanMidTint,
  vec3 oceanHighlightTint
) {
  float t = clamp(texLum, 0.0, 1.0);
  vec3 landCol = t < 0.5
    ? mix(shadowTint, midTint, t * 2.0)
    : mix(midTint, highlightTint, (t - 0.5) * 2.0);
  vec3 oceanCol = t < 0.5
    ? mix(oceanShadowTint, oceanMidTint, t * 2.0)
    : mix(oceanMidTint, oceanHighlightTint, (t - 0.5) * 2.0);
  vec3 ramp = mix(landCol, oceanCol, oceanMask);
  float keep = mix(0.14, 0.08, oceanMask);
  return mix(ramp, rawColor * 0.88 + ramp * 0.12, keep);
}
`;
