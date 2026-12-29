# Sky Radar — 3D Planetarium & Orbital Telemetry

Sky Radar is a 100% static, mobile-first 3D planetarium and space observatory built with Three.js, TypeScript, Vite, and `astronomy-engine`. It runs completely client-side and deploys directly to GitHub Pages: [sena-mp4.github.io/sky-radar](https://sena-mp4.github.io/sky-radar/).

## Overview

The interface combines matte obsidian instrument chrome (`#0B0D12` / `#131720`) with warm archival ivory field dossiers (`#F4EFE6` / `#EAE3D5`), a 4-band ARC spectrum stripe (`#00B4D8`, `#2EC4B6`, `#FFC400`, `#E85A24`), and a 5-tab mobile bottom dock that scales up to a mission-control layout on desktop. Three themes (`dark`, `light`, and `night` for dark-adapted stargazing) are built in.

## Features

- **Three view modes:** Orbit (3D Earth globe with Natural Earth coastlines, clouds, night lights, solar terminator, ISS, and near-Earth asteroids), Solar System (heliocentric planets with compressed orbital radii, major moons, and Saturn ring shadows), and Surface (360-degree sky dome aligned to `+Y` zenith, `-Z` North, `+X` East, `+Z` South, and `-X` West).
- **Astronomical catalog:** 5,044 stars (`public/data/stars.json`, under 200 KB), 89 constellations, deep-sky Messier/NGC objects (`src/astronomy/deepSkyCatalog.ts`), the Sun, Moon phase, and planets Mercury through Neptune calculated with `astronomy-engine`.
- **Live ISS tracking:** polls `api.wheretheiss.at` at intervals of at least 15 seconds (paused when the tab is hidden) and computes topocentric elevation, azimuth, and slant range.
- **Near-Earth asteroids:** reads `public/data/asteroids.json`, updated daily by GitHub Actions (`.github/workflows/update-asteroids.yml`) using NASA NeoWs with a keyless NASA/JPL CAD API fallback.
- **Mobile-first controls:** 5-tab thumb dock (`Explorar`, `Catálogo`, `Radar`, `Tempo`, `Sistema`), multi-touch pan/pinch, safe-area inset support, optional device compass orientation (`src/platform/device.ts`), and keyboard shortcuts (`1/2/3`, `/`, `Space`, `Q`, `T`, `V`, `R`, `C`, `G`, `L`, `N`, `X`, `H`, `F`, `Esc`).
- **Offline PWA:** relative `./` asset paths, `manifest.webmanifest`, and service worker caching (`public/sw.js`).

## Graphics Quality Tiers

Users can switch between three presets in the System panel (`data-quality="low" | "medium" | "high"`):

| Tier | Rendering & DPR | Textures | Key Visual Features | CSS Glass (`backdrop-filter`) |
| :--- | :--- | :--- | :--- | :--- |
| **LOW** | Dirty-flag only (0 FPS idle), `antialias: false`, `maxDpr <= 1.25` | Earth `512×256`, planets `256×128` | Solid low-poly meshes, simplified shading, basic starfield | Disabled (`none`) |
| **MEDIUM** | Up to 30 FPS animated, `maxDpr <= 1.5` | Earth `1024×512`, planets `512×256` | Clouds, city lights, atmosphere Fresnel, smoother planet spheres | Disabled (`none`, matte) |
| **HIGH** | Up to 60 FPS smooth, `antialias: true`, `maxDpr <= 2.0` | Earth `2048×1024`, planets `1024×512` | Full GLSL shaders: Sun plasma & corona, Saturn ring shadows, star scintillation | Refined translucent glass |

`ctx.shadowBlur` is avoided across Canvas 2D rendering in every tier.

## 3D Asset Pipeline (wrong-nebula / Sculta)

Static spacecraft and observatory `.glb` models are authored locally as Sculta-Pipe scripts in `scripts/models/` using the `wrong-nebula` toolchain (`Sculta` for parametric CAD modeling and glTF 2.0 export, with `Hullyeah` and `Planner` available for mesh conditioning and orchestration) and stored in `public/models/`.

- Registered in `public/models/manifest.json` using strictly relative `./models/*.glb` paths.
- Loaded through `GLTFLoader` in `src/renderer/modelPack.ts` with caching and clean `dispose()`.
- Backed by articulated procedural Three.js fallbacks in `src/renderer/spacecraftModels.ts` when offline or if a `.glb` fails to load.

## Security and Privacy

- **No frontend secrets:** `NASA_API_KEY` is never stored in `src/` or `VITE_*` variables. It is read only inside `.github/workflows/update-asteroids.yml` via `${{ secrets.NASA_API_KEY }}`.
- **Content Security Policy:** production builds inject a strict CSP in `vite.config.ts` (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `connect-src 'self' https://api.wheretheiss.at`).
- **Local-only privacy:** no cookies, no `localStorage` or `sessionStorage`, and no tracking. Geolocation and compass sensors stay strictly in browser memory, with fallback to Teresina, PI (`-5.09, -42.80`) and manual city presets.
- **Safe rendering:** external feed fields are sanitized and written via `textContent`, with zero `eval` or `document.write`.

## Local Development

```bash
npm install
npm run dev      # Local dev server (http://localhost:5173/)
npm run test     # Vitest unit, security, and asset checks
npm run verify   # tsc --noEmit && vitest run && vite build
```

## GitHub Pages Deploy

1. In **Settings > Secrets and variables > Actions**, add `NASA_API_KEY` (optional; if omitted, `scripts/fetch-asteroids.mjs` falls back to the keyless NASA/JPL CAD API).
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Pushes to `main` run [deploy.yml](.github/workflows/deploy.yml), executing `npm run verify` and deploying `dist/`.
4. [update-asteroids.yml](.github/workflows/update-asteroids.yml) refreshes `public/data/asteroids.json` daily.

## Mobile Packaging (Capacitor)

Device sensors, geolocation, and lifecycle hooks live in [src/platform/device.ts](src/platform/device.ts), so `dist/` can be packaged with Capacitor:

```bash
npm run build
npm install @capacitor/core @capacitor/cli
npx cap init "Sky Radar" com.skyradar.app --web-dir dist
npx cap add android
npx cap sync
npx cap open android
```

## Credits and Licenses

- **3D Rendering:** [Three.js](https://threejs.org/) (MIT License)
- **Astronomy Engine:** [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT License)
- **3D CAD Toolchain:** [wrong-nebula](https://github.com/wrong-nebula) (Sculta, Clipen, Hullyeah, BoneDry, Jolteon, Planner)
- **Star & Constellation Catalogs:** derived from public HYG, Yale Bright Star, and d3-celestial datasets (CC BY-SA 4.0)
- **Coastlines:** [Natural Earth](https://www.naturalearthdata.com/) 110m Coastline (Public Domain)
- **Asteroid Data:** NASA NeoWs and JPL CAD APIs. Sky Radar is an independent project and is not affiliated with or endorsed by NASA.
- **ISS Telemetry:** public API from `api.wheretheiss.at`
