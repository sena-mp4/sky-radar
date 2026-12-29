const DEG2RAD = Math.PI / 180;

export interface Viewport {
  width: number;
  height: number;
  zoom: number;
  panX: number;
  panY: number;
  rotationDeg: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
  aboveHorizon: boolean;
}

export interface HitTarget {
  id: string;
  name: string;
  kind:
    | 'star'
    | 'moon'
    | 'planet'
    | 'iss'
    | 'asteroid'
    | 'deepsky'
    | 'constellation'
    | 'landmark'
    | 'galaxy';
  x: number;
  y: number;
  altitude: number;
  azimuth: number;
  magnitude: number;
  distanceAu?: number;
  distanceKm?: number;
  distanceLy?: number;
  category?: string;
  region?: string;
  country?: string;
  elevationM?: number;
  diveMode?: 'orbit' | 'solar' | 'galaxy' | 'surface';
  description?: string;
  worldPos?: { x: number; y: number; z: number };
  phaseName?: string;
  phaseFraction?: number;
  velocityKmh?: number;
  orbitalAltKm?: number;
  visibility?: string;
  subLatDeg?: number;
  subLonDeg?: number;
  closeApproachDate?: string;
  missDistanceLunar?: number;
  missDistanceKm?: number;
  diameterMinM?: number;
  diameterMaxM?: number;
  hazardous?: boolean;
  hoursFromClosestApproach?: number;
  simulatedTrack?: boolean;
}

/** Computes the base horizon pixel radius leaving margin for HUD bars & cardinals. */
export function getHorizonScale(vp: Viewport): number {
  const availW = Math.max(220, vp.width - 64);
  const availH = Math.max(220, vp.height - 250);
  const baseRadius = Math.min(availW, availH) * 0.48;
  return baseRadius * vp.zoom;
}

/**
 * Stereographic zenith-centered sky projection (looking up from the ground):
 * - North (0 deg) at top
 * - South (180 deg) at bottom
 * - East (90 deg) on the LEFT
 * - West (270 deg) on the RIGHT
 */
export function projectAltAz(
  altDeg: number,
  azDeg: number,
  vp: Viewport,
): ProjectedPoint {
  if (
    !Number.isFinite(altDeg) ||
    !Number.isFinite(azDeg) ||
    !Number.isFinite(vp.width) ||
    !Number.isFinite(vp.height) ||
    !Number.isFinite(vp.zoom) ||
    altDeg < -20
  ) {
    return { x: 0, y: 0, visible: false, aboveHorizon: false };
  }

  const clampedAlt = Math.max(-20, Math.min(90, altDeg));
  const zRad = (90 - clampedAlt) * DEG2RAD;
  const r = Math.tan(zRad / 2);
  const angleRad = (azDeg - vp.rotationDeg) * DEG2RAD;

  // East (+90°) -> -x (left); North (0°) -> -y (top)
  const nx = -r * Math.sin(angleRad);
  const ny = -r * Math.cos(angleRad);

  const scale = getHorizonScale(vp);
  const x = vp.width / 2 + (nx + vp.panX) * scale;
  const y = vp.height / 2 + (ny + vp.panY) * scale;
  const aboveHorizon = altDeg >= 0;

  return {
    x,
    y,
    visible: Number.isFinite(x) && Number.isFinite(y) && aboveHorizon,
    aboveHorizon,
  };
}

/** Finds the closest clickable sky object within maxDistance pixels. */
export function findClosestTarget(
  px: number,
  py: number,
  targets: HitTarget[],
  maxDistance = 24,
): HitTarget | null {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  let best: HitTarget | null = null;
  let bestDistSq = maxDistance * maxDistance;

  for (const t of targets) {
    const dx = t.x - px;
    const dy = t.y - py;
    const distSq = dx * dx + dy * dy;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = t;
    }
  }

  return best;
}
