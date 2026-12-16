# Sky Radar — 3D Browser Planetarium & Space Explorer

A lightweight, 100% static 3D/2.5D browser planetarium and space explorer built with Three.js, TypeScript, Vite, and `astronomy-engine`.
Open the live build on GitHub Pages at [sena-mp4.github.io/sky-radar](https://sena-mp4.github.io/sky-radar/).

## What it includes

Sky Radar runs fully client-side as a static bundle designed for modest hardware, GitHub Pages hosting, PWA installation, and optional mobile packaging.

- Three camera modes: Orbit (3D Earth globe with solar terminator, Natural Earth 110m coastlines, asteroids, and solar system), Free Flight (`WASD`, `Q`/`E`, `Shift`, and Pointer Lock with `Esc` release), and Surface (360-degree horizon view aligned to `+Y` zenith, `-Z` North, `+X` East, `+Z` South, and `-X` West).
- Astronomical catalog: 5,044 stars (`public/data/stars.json`, 134 KB), 89 constellations, deep-sky objects (`src/astronomy/deepSkyCatalog.ts`), the Sun, real Moon phase, and planets from Mercury to Neptune computed with `astronomy-engine`.
- Live ISS tracking: polls `api.wheretheiss.at` at intervals of at least 15 seconds (automatically paused when the tab is hidden) and calculates WGS-84 topocentric elevation, azimuth, and slant range.
- Near-Earth asteroids: reads `public/data/asteroids.json`, refreshed daily by GitHub Actions (`.github/workflows/update-asteroids.yml`) via NASA NeoWs with fallback to the NASA/JPL CAD API and offline handling.
- Low-overhead rendering and HUD: dark and light NASA-Punk themes with no `backdrop-filter` and no `ctx.shadowBlur`, on-demand dirty-flag rendering, `devicePixelRatio` capped at `1.5`, PBR textures at 512 px or smaller, multi-touch controls, keyboard shortcuts (`V`, `R`, `C`, `G`, `L`, `N`, `X`, `H`, `F`, `T`, `Esc`), and an installable PWA using relative `./` asset paths.

## Project structure

```text
sky-radar/
├── .github/workflows/
│   ├── deploy.yml              # Type-check, tests, build, and GitHub Pages deploy
│   └── update-asteroids.yml    # Daily NASA NeoWs / JPL CAD refresh using secrets.NASA_API_KEY
├── public/
│   ├── data/                   # stars.json, constellations.json, coastlines.json, asteroids.json
│   ├── icons/icon.svg
│   ├── textures/               # PBR textures <= 512 px and manifest.json
│   ├── manifest.webmanifest
│   └── sw.js
├── scripts/
│   ├── fetch-asteroids.mjs     # Daily asteroid catalog updater for GitHub Actions
│   └── generate-textures.mjs   # Local PBR texture generator (<= 512 px)
├── src/
│   ├── astronomy/              # skyMath, globeMath, flightMath, asteroidMath, satelliteMath, projection, deepSkyCatalog
│   ├── config/constants.ts
│   ├── platform/device.ts      # Sensor, PWA, and mobile lifecycle adapter
│   ├── renderer/               # Three.js layer: globeRenderer, celestialMeshes, cockpitGeometry, proceduralTextures, texturePack
│   ├── services/spaceFeeds.ts
│   ├── ui/hud.ts
│   ├── style.css
│   └── main.ts
└── tests/                      # Unit, integration, static security, and stress tests (Vitest)
```

## Security and privacy

- No API keys or `VITE_*` secrets are included in the frontend bundle. `NASA_API_KEY` is read only inside `.github/workflows/update-asteroids.yml` via `${{ secrets.NASA_API_KEY }}` and is enforced out of `src/` by automated Vitest checks.
- Production builds inject a strict Content Security Policy via `vite.config.ts` (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `connect-src 'self' https://api.wheretheiss.at`).
- No cookies, no `localStorage` or `sessionStorage`, and no file uploads. Geolocation stays in memory only, with a default fallback to Teresina, PI (`-5.09, -42.80`).
- External feed values are sanitized and rendered with `textContent` rather than dynamic `innerHTML`.

## Local development

```bash
npm install
npm run dev      # Start local dev server (http://localhost:5173/)
npm run test     # Run Vitest unit, security, and stress suites
npm run verify   # Run tsc --noEmit, vitest run, and vite build
```

## GitHub Pages and scheduled data updates

1. Under **Settings > Secrets and variables > Actions**, add `NASA_API_KEY` (from NASA Open Data). If omitted, `scripts/fetch-asteroids.mjs` falls back to the keyless NASA/JPL CAD API.
2. Under **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Pushes to `main` trigger [deploy.yml](.github/workflows/deploy.yml), which runs `npm run verify` and deploys `dist/`.
4. [update-asteroids.yml](.github/workflows/update-asteroids.yml) refreshes `public/data/asteroids.json` once per day and can also be triggered manually from the Actions tab.

## Packaging for Android or iOS (Capacitor)

Device sensors and lifecycle hooks are isolated in [src/platform/device.ts](src/platform/device.ts), so `dist/` can be wrapped directly with Capacitor:

```bash
npm run build
npm install @capacitor/core @capacitor/cli
npx cap init "Sky Radar" com.skyradar.app --web-dir dist
npx cap add android
npx cap sync
npx cap open android
```

## Credits and third-party data

- 3D rendering: [Three.js](https://threejs.org/) (MIT License)
- Astronomical calculations: [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT License)
- Star and constellation catalogs: derived from public HYG, Yale Bright Star, and d3-celestial data (CC BY-SA 4.0)
- Coastlines: [Natural Earth](https://www.naturalearthdata.com/) 110m Coastline (Public Domain)
- Near-Earth asteroid data: NASA NeoWs and JPL CAD APIs. This is an independent project and is not affiliated with or endorsed by NASA.
- ISS orbital telemetry: public feed from `api.wheretheiss.at`
