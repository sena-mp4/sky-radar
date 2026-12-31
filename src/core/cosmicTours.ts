/**
 * Pure Cosmic Tour itineraries and curated iconic Earth landmarks for Spotlight Search
 * and hands-free cinematic autopilot (zero Three.js / DOM imports).
 */

export interface EarthLandmark {
  id: string;
  name: string;
  region: string;
  latDeg: number;
  lonDeg: number;
  altitudeKm: number;
}

export interface TourStop {
  targetId: string;
  label: string;
  altitudeKm?: number;
  altitudeFactor?: number;
  holdSec: number;
  flySec: number;
  landmarkId?: string;
}

export interface CosmicTourDef {
  id: string;
  name: string;
  description: string;
  stops: readonly TourStop[];
}

export const EARTH_LANDMARKS: readonly EarthLandmark[] = [
  { id: 'lm-andes', name: 'Andes Cordillera', region: 'South America', latDeg: -22.6, lonDeg: -67.8, altitudeKm: 320 },
  { id: 'lm-himalayas', name: 'Himalayas (Everest)', region: 'Asia', latDeg: 27.988, lonDeg: 86.925, altitudeKm: 280 },
  { id: 'lm-alps', name: 'Swiss Alps', region: 'Europe', latDeg: 46.542, lonDeg: 7.982, altitudeKm: 260 },
  { id: 'lm-rio', name: 'Rio de Janeiro', region: 'Brazil', latDeg: -22.907, lonDeg: -43.173, altitudeKm: 210 },
  { id: 'lm-tokyo', name: 'Tokyo Bay', region: 'Japan', latDeg: 35.676, lonDeg: 139.65, altitudeKm: 220 },
  { id: 'lm-sahara', name: 'Sahara (Richat)', region: 'Africa', latDeg: 21.124, lonDeg: -11.402, altitudeKm: 360 },
  { id: 'lm-iceland', name: 'Iceland Highlands', region: 'North Atlantic', latDeg: 64.963, lonDeg: -19.021, altitudeKm: 290 },
  { id: 'lm-nyc', name: 'New York City', region: 'North America', latDeg: 40.713, lonDeg: -74.006, altitudeKm: 210 },
  { id: 'lm-reef', name: 'Great Barrier Reef', region: 'Australia', latDeg: -18.287, lonDeg: 147.699, altitudeKm: 340 },
  { id: 'lm-giza', name: 'Giza Plateau & Nile', region: 'Egypt', latDeg: 29.979, lonDeg: 31.134, altitudeKm: 240 },
];

export const COSMIC_TOURS: readonly CosmicTourDef[] = [
  {
    id: 'galactic-odyssey',
    name: 'Grand Galactic Odyssey',
    description: 'Earth atmospheric dive → Saturn rings → Orion Nebula → Gargantua Sgr A* → Milky Way pull-back.',
    stops: [
      { targetId: 'earth', label: 'Earth Dive · Rio de Janeiro', landmarkId: 'lm-rio', altitudeKm: 480, holdSec: 5.5, flySec: 2.2 },
      { targetId: 'saturn', label: 'Saturn Rings', altitudeFactor: 3.1, holdSec: 6.0, flySec: 2.6 },
      { targetId: 'orion-nebula', label: 'Orion Nebula (M42)', altitudeFactor: 0.68, holdSec: 6.5, flySec: 3.0 },
      { targetId: 'sgr-a', label: 'Gargantua · Sagittarius A*', altitudeFactor: 16.0, holdSec: 8.5, flySec: 3.2 },
      { targetId: 'sgr-a', label: 'Milky Way Pull-Back', altitudeKm: 1.55e12, holdSec: 8.0, flySec: 3.4 },
    ],
  },
  {
    id: 'solar-grand-tour',
    name: 'Solar System Grand Tour',
    description: 'Sun corona → Mars canyons → Jupiter → Saturn → Neptune.',
    stops: [
      { targetId: 'sun', label: 'Solar Corona', altitudeFactor: 4.5, holdSec: 5.5, flySec: 2.2 },
      { targetId: 'mars', label: 'Mars Horizon', altitudeFactor: 2.5, holdSec: 5.5, flySec: 2.2 },
      { targetId: 'jupiter', label: 'Jupiter & Galilean Moons', altitudeFactor: 3.0, holdSec: 5.5, flySec: 2.5 },
      { targetId: 'saturn', label: 'Saturn Ice Divisions', altitudeFactor: 3.2, holdSec: 6.5, flySec: 2.5 },
      { targetId: 'neptune', label: 'Neptune Blue Abyss', altitudeFactor: 3.1, holdSec: 5.5, flySec: 2.6 },
    ],
  },
];

export function findEarthLandmark(id: string): EarthLandmark | undefined {
  return EARTH_LANDMARKS.find((lm) => lm.id === id);
}
