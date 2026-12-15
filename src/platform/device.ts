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
