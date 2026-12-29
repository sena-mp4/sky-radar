export interface CityPreset {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
}

export const DEFAULT_LOCATION: CityPreset = {
  name: 'Teresina, PI',
  lat: -5.09,
  lon: -42.80,
  elevation: 72,
};

export const PRESET_CITIES: CityPreset[] = [
  DEFAULT_LOCATION,
  { name: 'São Paulo, SP', lat: -23.55, lon: -46.63, elevation: 760 },
  { name: 'Rio de Janeiro, RJ', lat: -22.91, lon: -43.17, elevation: 11 },
  { name: 'Brasília, DF', lat: -15.79, lon: -47.88, elevation: 1172 },
  { name: 'Manaus, AM', lat: -3.12, lon: -60.02, elevation: 92 },
  { name: 'Salvador, BA', lat: -12.97, lon: -38.50, elevation: 8 },
  { name: 'Porto Alegre, RS', lat: -30.03, lon: -51.23, elevation: 10 },
  { name: 'Lisboa, PT', lat: 38.72, lon: -9.14, elevation: 2 },
  { name: 'Paranal / Atacama, CL', lat: -24.63, lon: -70.40, elevation: 2635 },
  { name: 'Mauna Kea, HI', lat: 19.82, lon: -155.47, elevation: 4207 },
  { name: 'Cape Canaveral, FL', lat: 28.39, lon: -80.60, elevation: 3 },
  { name: 'Tóquio, JP', lat: 35.68, lon: 139.65, elevation: 40 },
  { name: 'Londres, UK', lat: 51.51, lon: -0.13, elevation: 11 },
  { name: 'Sydney, AU', lat: -33.87, lon: 151.21, elevation: 58 },
];

export const MAX_DPR = 1.5;
export const REALTIME_REFRESH_MS = 3000;
export const MIN_ZOOM = 0.85;
export const MAX_ZOOM = 6.0;

/** Reference concentric scale rings (light-years) in Living Galaxy mode. */
export const GALAXY_SCALE_RINGS_LY: readonly number[] = [15_000, 30_000, 50_000];
/** Scene-to-reality scale for the Milky Way disk (~180 units ≈ 54,000 ly radius). */
export const GALAXY_LY_PER_UNIT = 300;
/** Progressive orbital-distance reveal ceilings for Earth landmarks. */
export const EARTH_LANDMARK_TIERS = {
  majorMaxDist: 78,
  observatoryMaxDist: 42,
  regionalMaxDist: 26,
} as const;

export interface SolarBodyMeta {
  id: string;
  name: string;
  color: string;
  radius: number;
  kind: 'star' | 'moon' | 'planet';
}

export const SOLAR_BODY_META: Record<string, SolarBodyMeta> = {
  Sun: { id: 'Sun', name: 'Sol', color: '#ffd966', radius: 11, kind: 'star' },
  Moon: { id: 'Moon', name: 'Lua', color: '#e8ecf4', radius: 10, kind: 'moon' },
  Mercury: { id: 'Mercury', name: 'Mercúrio', color: '#c4b8a6', radius: 3.4, kind: 'planet' },
  Venus: { id: 'Venus', name: 'Vênus', color: '#fff1c9', radius: 5.0, kind: 'planet' },
  Mars: { id: 'Mars', name: 'Marte', color: '#e66e4c', radius: 4.3, kind: 'planet' },
  Jupiter: { id: 'Jupiter', name: 'Júpiter', color: '#f0cfa0', radius: 5.8, kind: 'planet' },
  Saturn: { id: 'Saturn', name: 'Saturno', color: '#e7d29b', radius: 5.0, kind: 'planet' },
  Uranus: { id: 'Uranus', name: 'Urano', color: '#8be2e6', radius: 3.8, kind: 'planet' },
  Neptune: { id: 'Neptune', name: 'Netuno', color: '#5c8cff', radius: 3.8, kind: 'planet' },
};

export interface PlanetPhysicalFacts {
  radiusKm: number;
  massEarth: number;
  orbitalPeriodDays: number;
  rotationHours: number;
  moonsCount: number;
  tempC: string;
  gravityMs2: number;
  atmosphere: string;
  classification: string;
  highlight: string;
}

export const PLANET_PHYSICAL_FACTS: Record<string, PlanetPhysicalFacts> = {
  Sun: {
    radiusKm: 696_340,
    massEarth: 333_000,
    orbitalPeriodDays: 0,
    rotationHours: 609.12,
    moonsCount: 0,
    tempC: '5.500 °C (fotosfera)',
    gravityMs2: 274.0,
    atmosphere: 'Hidrogênio (~73%), Hélio (~25%)',
    classification: 'Estrela Anã Amarela (G2V)',
    highlight: 'Concentra 99,86% de toda a massa do Sistema Solar.',
  },
  Earth: {
    radiusKm: 6_371,
    massEarth: 1.0,
    orbitalPeriodDays: 365.256,
    rotationHours: 23.93,
    moonsCount: 1,
    tempC: '15 °C (média)',
    gravityMs2: 9.81,
    atmosphere: 'Nitrogênio (78%), Oxigênio (21%)',
    classification: 'Planeta Rochoso',
    highlight: 'Único mundo conhecido com água líquida estável na superfície e biosfera.',
  },
  Moon: {
    radiusKm: 1_737.4,
    massEarth: 0.0123,
    orbitalPeriodDays: 27.322,
    rotationHours: 655.72,
    moonsCount: 0,
    tempC: '-173 °C a 127 °C',
    gravityMs2: 1.62,
    atmosphere: 'Exosfera tênue',
    classification: 'Satélite Natural',
    highlight: 'Estabiliza a inclinação axial da Terra e governa as marés oceânicas.',
  },
  Mercury: {
    radiusKm: 2_439.7,
    massEarth: 0.055,
    orbitalPeriodDays: 87.969,
    rotationHours: 1407.6,
    moonsCount: 0,
    tempC: '-180 °C a 430 °C',
    gravityMs2: 3.7,
    atmosphere: 'Exosfera mínima (O₂, Na, H₂)',
    classification: 'Planeta Rochoso',
    highlight: 'Menor e mais rápido planeta; orbita o Sol em apenas 88 dias.',
  },
  Venus: {
    radiusKm: 6_051.8,
    massEarth: 0.815,
    orbitalPeriodDays: 224.701,
    rotationHours: -5832.5,
    moonsCount: 0,
    tempC: '465 °C (média)',
    gravityMs2: 8.87,
    atmosphere: 'CO₂ (96,5%), N₂ (3,5%), nuvens de H₂SO₄',
    classification: 'Planeta Rochoso',
    highlight: 'Efeito estufa extremo e rotação retrógrada mais lenta que seu ano.',
  },
  Mars: {
    radiusKm: 3_389.5,
    massEarth: 0.107,
    orbitalPeriodDays: 686.98,
    rotationHours: 24.62,
    moonsCount: 2,
    tempC: '-65 °C (média)',
    gravityMs2: 3.72,
    atmosphere: 'CO₂ (95,3%), N₂ (2,6%), Ar (1,9%)',
    classification: 'Planeta Rochoso',
    highlight: 'Abriga o Monte Olimpo, o maior vulcão do Sistema Solar.',
  },
  Jupiter: {
    radiusKm: 69_911,
    massEarth: 317.8,
    orbitalPeriodDays: 4_332.59,
    rotationHours: 9.93,
    moonsCount: 95,
    tempC: '-110 °C (topo das nuvens)',
    gravityMs2: 24.79,
    atmosphere: 'Hidrogênio (90%), Hélio (10%)',
    classification: 'Gigante Gasoso',
    highlight: 'Maior planeta do Sistema Solar; a Grande Mancha Vermelha dura há séculos.',
  },
  Saturn: {
    radiusKm: 58_232,
    massEarth: 95.16,
    orbitalPeriodDays: 10_759.22,
    rotationHours: 10.7,
    moonsCount: 146,
    tempC: '-140 °C (topo das nuvens)',
    gravityMs2: 10.44,
    atmosphere: 'Hidrogênio (96%), Hélio (3%)',
    classification: 'Gigante Gasoso',
    highlight: 'Sistema de anéis de gelo e poeira mais extenso e brilhante conhecido.',
  },
  Uranus: {
    radiusKm: 25_362,
    massEarth: 14.54,
    orbitalPeriodDays: 30_688.5,
    rotationHours: -17.24,
    moonsCount: 28,
    tempC: '-195 °C (topo das nuvens)',
    gravityMs2: 8.69,
    atmosphere: 'H₂ (83%), He (15%), CH₄ (2%)',
    classification: 'Gigante de Gelo',
    highlight: 'Inclinação axial de 97,8° faz o planeta girar praticamente de lado.',
  },
  Neptune: {
    radiusKm: 24_622,
    massEarth: 17.15,
    orbitalPeriodDays: 60_195.0,
    rotationHours: 16.11,
    moonsCount: 16,
    tempC: '-200 °C (topo das nuvens)',
    gravityMs2: 11.15,
    atmosphere: 'H₂ (80%), He (19%), CH₄ (1,5%)',
    classification: 'Gigante de Gelo',
    highlight: 'Ventos supersônicos de até 2.100 km/h, os mais rápidos do Sistema Solar.',
  },
};
