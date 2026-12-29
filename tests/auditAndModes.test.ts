import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeApproachCameraState,
  createFlightStateFromOrbit,
  stepFlightCamera,
} from '../src/astronomy/flightMath';
import { requestDevicePosition } from '../src/platform/device';
import { fetchAsteroidsFeed } from '../src/services/spaceFeeds';

function collectSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSrcFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

describe('Static Performance, Relative Paths & Workflow Audit', () => {
  it('enforces tiered quality CSS (no backdrop-filter on low), 3 themes, and no shadowBlur in src/', () => {
    const css = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
    expect(css).toContain(":root[data-quality='low']");
    const lowBlock = /:root\[data-quality='low'\][\s\S]*?\}/.exec(css)?.[0] ?? '';
    expect(lowBlock).toMatch(/backdrop-filter\s*:\s*none/i);
    expect(css).toContain(":root[data-theme='light']");
    expect(css).toContain(":root[data-theme='night']");

    for (const file of collectSrcFiles(path.resolve('src'))) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\.shadowBlur\b/);
    }
  });

  it('uses strictly relative (./) asset paths for GitHub Pages subpath compatibility', () => {
    const webmanifest = JSON.parse(
      fs.readFileSync(path.resolve('public/manifest.webmanifest'), 'utf8'),
    ) as { start_url: string; scope: string; icons: { src: string }[] };
    expect(webmanifest.start_url).toBe('./');
    expect(webmanifest.scope).toBe('./');
    for (const icon of webmanifest.icons) {
      expect(icon.src.startsWith('./')).toBe(true);
    }

    const sw = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
    expect(sw).toContain("'./data/stars.json'");
    expect(sw).toContain("'./textures/manifest.json'");
    const staticBlock = /STATIC_ASSETS\s*=\s*\[([\s\S]*?)\];/.exec(sw)?.[1] ?? '';
    expect(staticBlock).not.toMatch(/['"]\/(data|textures|icons)\//);

    const texManifest = JSON.parse(
      fs.readFileSync(path.resolve('public/textures/manifest.json'), 'utf8'),
    ) as { textures: Record<string, Record<string, string>>; overlays: Record<string, string> };
    for (const slot of Object.values(texManifest.textures)) {
      for (const p of Object.values(slot)) {
        expect(p.startsWith('./')).toBe(true);
      }
    }
    for (const p of Object.values(texManifest.overlays)) {
      expect(p.startsWith('./')).toBe(true);
    }

    for (const file of collectSrcFiles(path.resolve('src'))) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/['"]\/(data|textures|icons)\//);
    }
  });

  it('keeps GitHub Actions workflows intact and secrets isolated from front-end', () => {
    const deployYml = fs.readFileSync(
      path.resolve('.github/workflows/deploy.yml'),
      'utf8',
    );
    expect(deployYml).toContain('npm run verify');
    expect(deployYml).toContain('actions/deploy-pages');

    const updateYml = fs.readFileSync(
      path.resolve('.github/workflows/update-asteroids.yml'),
      'utf8',
    );
    expect(updateYml).toContain('secrets.NASA_API_KEY');
    expect(updateYml).toContain('node scripts/fetch-asteroids.mjs');
    expect(updateYml).not.toContain('VITE_');
  });
});

describe('Extreme Edge Cases: Geolocation, Offline Feeds & Flight Transitions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects cleanly when navigator.geolocation is unavailable or denied', async () => {
    vi.stubGlobal('navigator', {});
    await expect(requestDevicePosition()).rejects.toThrow(/indisponível/i);

    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: (_ok: unknown, err: (e: { message: string }) => void) => {
          err({ message: 'User denied Geolocation' });
        },
      },
    });
    await expect(requestDevicePosition()).rejects.toThrow(/User denied Geolocation/);
  });

  it('returns clean fallback feed on HTTP 404, malformed JSON, or network error', async () => {
    vi.stubGlobal('fetch', async () => new Response('Not Found', { status: 404 }));
    const res404 = await fetchAsteroidsFeed('./data/asteroids.json');
    expect(res404).toEqual({ updatedAt: null, source: 'fallback', count: 0, items: [] });

    vi.stubGlobal('fetch', async () => new Response('{invalid-json', { status: 200 }));
    const resBadJson = await fetchAsteroidsFeed('./data/asteroids.json');
    expect(resBadJson).toEqual({ updatedAt: null, source: 'fallback', count: 0, items: [] });

    vi.stubGlobal('fetch', async () => {
      throw new Error('Network offline');
    });
    const resNetErr = await fetchAsteroidsFeed('./data/asteroids.json');
    expect(resNetErr).toEqual({ updatedAt: null, source: 'fallback', count: 0, items: [] });
  });

  it('handles rapid flight transitions and extreme dt values with 100% finite state', () => {
    let flight = createFlightStateFromOrbit(82, -179.9, 68);
    const inputs = [
      { forward: 1, right: 1, up: 1, boost: true },
      { forward: -1, right: -1, up: -1, boost: true },
      { forward: 0, right: 1, up: -1, boost: false },
      { forward: 0, right: 0, up: 0, boost: false },
    ];

    for (let i = 0; i < 60; i++) {
      const dt = i % 2 === 0 ? 0.05 : 0.001;
      const step = stepFlightCamera(flight, inputs[i % inputs.length], dt);
      flight = step.state;
      expect(Number.isFinite(flight.pos.x)).toBe(true);
      expect(Number.isFinite(flight.pos.y)).toBe(true);
      expect(Number.isFinite(flight.pos.z)).toBe(true);
      expect(Number.isFinite(flight.vel.x)).toBe(true);
      expect(Number.isFinite(flight.yawRad)).toBe(true);
      expect(Number.isFinite(flight.pitchRad)).toBe(true);
    }

    const approached = computeApproachCameraState(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
      2.4,
    );
    expect(Number.isFinite(approached.pos.x)).toBe(true);
    expect(Number.isFinite(approached.yawRad)).toBe(true);
    expect(Number.isFinite(approached.pitchRad)).toBe(true);
  });
});
