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
];

export const MAX_DPR = 1.5;
export const REALTIME_REFRESH_MS = 3000;
export const MIN_ZOOM = 0.85;
export const MAX_ZOOM = 6.0;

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
