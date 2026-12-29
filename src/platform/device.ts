import { ObserverLocation } from '../astronomy/skyMath';

/**
 * Platform adapter isolating device sensors & PWA lifecycle.
 * Keeps browser APIs separate so mobile wrappers (e.g., Capacitor) can plug in cleanly.
 */
export function isGeolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

/**
 * Reads device position strictly into local in-memory state.
 * Never persists coordinates or sends them to any external server.
 */
export function requestDevicePosition(): Promise<ObserverLocation> {
  return new Promise((resolve, reject) => {
    if (!isGeolocationSupported()) {
      reject(new Error('Geolocalização indisponível neste dispositivo.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          name: `Minha Posição (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          elevation: pos.coords.altitude ?? 0,
        });
      },
      (err) => {
        reject(new Error(err.message || 'Permissão de localização negada.'));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  });
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function registerAppServiceWorker(): void {
  if (
    import.meta.env.PROD &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Non-fatal if offline or blocked by host environment
      });
    });
  }
}

export interface SkyCompassSample {
  /** Heading in degrees [0, 360), measured clockwise from North (N -> E -> S -> W). */
  headingDeg: number;
  /** Pitch / elevation angle in degrees [-90, 90]. */
  pitchDeg: number;
  /** Whether the heading comes from an absolute compass reference. */
  isAbsolute: boolean;
}

export interface SkyCompassOptions {
  /** Exponential smoothing factor in (0, 1]. Lower = smoother. Default: 0.2. */
  smoothing?: number;
  onUpdate: (sample: SkyCompassSample) => void;
}

interface DeviceOrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationEventStatic {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/** Checks whether the runtime exposes DeviceOrientation events. */
export function isDeviceOrientationSupported(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

/**
 * Requests motion/orientation permission on iOS 13+ Safari.
 * Resolves to true on platforms that do not require an explicit prompt.
 */
export async function requestSkyCompassPermission(): Promise<boolean> {
  if (!isDeviceOrientationSupported()) return false;
  const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventStatic;
  if (typeof ctor.requestPermission === 'function') {
    try {
      const state = await ctor.requestPermission();
      return state === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === 'number' && Number.isFinite(angle)) return angle;
  const legacy = (window as Window & { orientation?: number }).orientation;
  return typeof legacy === 'number' && Number.isFinite(legacy) ? legacy : 0;
}

function normalizeDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function smoothAngleDeg(prev: number, next: number, alpha: number): number {
  let delta = normalizeDeg360(next - prev);
  if (delta > 180) delta -= 360;
  return normalizeDeg360(prev + delta * alpha);
}

/**
 * Controller subscribing to deviceorientationabsolute / deviceorientation
 * with webkitCompassHeading support, screen rotation compensation, and exponential smoothing.
 */
export class SkyCompassController {
  private readonly smoothing: number;
  private readonly onUpdate: (sample: SkyCompassSample) => void;
  private running = false;
  private hasSample = false;
  private smoothedHeading = 0;
  private smoothedPitch = 0;
  private boundHandler: ((e: Event) => void) | null = null;
  private usingAbsoluteEvent = false;

  constructor(options: SkyCompassOptions) {
    const raw = options.smoothing ?? 0.2;
    this.smoothing = Number.isFinite(raw) ? Math.max(0.05, Math.min(1, raw)) : 0.2;
    this.onUpdate = options.onUpdate;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): boolean {
    if (this.running || !isDeviceOrientationSupported()) return false;
    this.boundHandler = (ev: Event) => this.handleOrientation(ev as DeviceOrientationEventWithWebkit);
    this.usingAbsoluteEvent = 'ondeviceorientationabsolute' in window;
    if (this.usingAbsoluteEvent) {
      window.addEventListener('deviceorientationabsolute', this.boundHandler, true);
    } else {
      window.addEventListener('deviceorientation', this.boundHandler, true);
    }
    this.running = true;
    return true;
  }

  stop(): void {
    if (!this.running || typeof window === 'undefined') return;
    if (this.boundHandler) {
      if (this.usingAbsoluteEvent) {
        window.removeEventListener('deviceorientationabsolute', this.boundHandler, true);
      } else {
        window.removeEventListener('deviceorientation', this.boundHandler, true);
      }
    }
    this.boundHandler = null;
    this.running = false;
    this.hasSample = false;
  }

  private handleOrientation(event: DeviceOrientationEventWithWebkit): void {
    const screenAngle = getScreenOrientationAngle();
    let heading: number | null = null;
    let isAbsolute = Boolean(event.absolute);

    if (typeof event.webkitCompassHeading === 'number' && Number.isFinite(event.webkitCompassHeading)) {
      heading = normalizeDeg360(event.webkitCompassHeading + screenAngle);
      isAbsolute = true;
    } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
      heading = normalizeDeg360(360 - event.alpha + screenAngle);
    }

    if (heading === null) return;

    const beta = typeof event.beta === 'number' && Number.isFinite(event.beta) ? event.beta : 0;
    const rawPitch = Math.max(-90, Math.min(90, beta - 90));

    if (!this.hasSample) {
      this.smoothedHeading = heading;
      this.smoothedPitch = rawPitch;
      this.hasSample = true;
    } else {
      this.smoothedHeading = smoothAngleDeg(this.smoothedHeading, heading, this.smoothing);
      this.smoothedPitch =
        this.smoothedPitch + (rawPitch - this.smoothedPitch) * this.smoothing;
    }

    this.onUpdate({
      headingDeg: this.smoothedHeading,
      pitchDeg: this.smoothedPitch,
      isAbsolute,
    });
  }
}
