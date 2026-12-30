# Sky Radar — 3D Browser Planetarium & Space Observatory

Sky Radar is a **100% static, mobile-first** 3D planetarium and space observatory built with Three.js, TypeScript, Vite, and `astronomy-engine`. It runs entirely in the browser and deploys directly to GitHub Pages: [sena-mp4.github.io/sky-radar](https://sena-mp4.github.io/sky-radar/).

## Modes & Features

- **Four viewing modes:**
  - **Earth (`1` — Orbit):** 3D globe with NASA Visible Earth textures (Blue Marble, Black Marble night lights, normal/specular maps, and clouds), solar terminator, 28 global landmarks (`src/astronomy/earthLandmarks.ts`), inclined ISS orbit track, and nearby asteroids.
  - **Solar System (`2`):** heliocentric view with planetary textures, major moons, Saturn ring shadows, and solar plasma shaders on `HIGH`.
  - **Living Milky Way (`3`):** barred spiral galaxy with 4 logarithmic arms, GPU differential rotation, nebula clouds, Sagittarius A*, satellite galaxies (Magellanic Clouds and Andromeda M31), and 14 clickable landmarks (`src/astronomy/galaxyMath.ts`).
  - **Sky 360° (`4` — Surface):** celestial dome aligned to the real horizon (`+Y` zenith, `-Z` North, `+X` East, `+Z` South, `-X` West), 5,044 stars, 89 constellations, Messier/NGC objects, and optional compass orientation.
- **Valkyrie-IX Spacecraft (`B`):** CAD `.glb` model built with `wrong-nebula` / Sculta (with procedural fallback in `src/renderer/spacecraftModels.ts`), spring chase camera, banking turns, autopilot to selected targets, third-person/cockpit toggle, and mobile touch controls.
- **Four visual themes (`T`):** `ARC DARK`, `PAPER LIGHT`, `RED NIGHT` (astronomy night vision), and `PAPERCRAFT` (matte ivory cardstock `#F3EBDC` with sepia contours `#2B2118`).
- **Live ISS & asteroids:** polls `api.wheretheiss.at` at minimum 15 s intervals (paused in background) and reads `public/data/asteroids.json` updated daily via GitHub Actions (NASA NeoWs with keyless JPL CAD fallback).
- **Catalog Omnisearch (`/`):** filters planets, Milky Way landmarks, Earth landmarks, NEO/PHA asteroids, deep-sky objects, stars, and spacecraft.
- **Offline PWA:** relative `./` paths, `manifest.webmanifest`, and service worker (`public/sw.js`).

## Graphics Quality Profiles (`Q`)

Switchable in the **System** panel (`data-quality="low" | "medium" | "high"`):

| Profile | Rendering & DPR | Galaxy Stars | Visual Features | CSS `backdrop-filter` |
| :--- | :--- | :--- | :--- | :--- |
| **ECO (`low`)** | On-demand (0 FPS idle), `antialias: false`, `maxDpr <= 1.25` | 4,500 | Simple shaders, no clouds/extra DOM effects | Disabled (`none`) |
| **MED (`medium`)** | Up to 30 FPS animated, `antialias: true`, `maxDpr <= 1.5` | 18,000 | Clouds, night lights, normal maps, speed trails | Subtle (`blur(8px)`) |
| **HIGH (`high`)** | Up to 60 FPS smooth, `antialias: true`, `maxDpr <= 2.0` | 42,000 | Solar plasma, ring shadows, star twinkle, tone mapping | Translucent (`blur(14px)`) |

`ctx.shadowBlur` is never used in any 2D Canvas.

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `1` / `2` / `3` / `4` | Earth / Solar System / Milky Way / Sky 360° |
| `V` | Cycle through all 4 modes |
| `B` | Toggle Valkyrie-IX spacecraft (3rd person) |
| `/` | Open catalog search |
| `Space` | Play / Pause time simulation |
| `Q` | Cycle graphics quality (`ECO` / `MED` / `HIGH`) |
| `T` | Cycle visual theme |
| `F` | Fly / zoom to selected target |
| `R` | Reset camera |
| `C` / `G` / `L` / `N` | Constellations / Grid / Labels / Asteroids |
| `Esc` | Close drawer, cancel autopilot, or release target |

## 3D Pipeline (`wrong-nebula` / Sculta)

`.glb` models in `public/models/` (ISS, space probe, observatory, and `explorer-starship.glb` Valkyrie-IX) are generated locally from `scripts/models/`, indexed in `public/models/manifest.json` using relative `./models/*.glb` paths, and backed by procedural geometry in `src/renderer/spacecraftModels.ts` for offline reliability.

## Security & Privacy

- **No client secrets:** `NASA_API_KEY` never enters `src/` or `VITE_*`. It is used only in `.github/workflows/update-asteroids.yml` via `${{ secrets.NASA_API_KEY }}`.
- **Strict CSP:** `vite.config.ts` enforces `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, and `connect-src 'self' https://api.wheretheiss.at`.
- **Local-only privacy:** no cookies, `localStorage`, `sessionStorage`, or tracking. Geolocation and compass data stay in local memory, falling back to Teresina, PI (`-5.09, -42.80`).
- **Safe rendering:** dynamic text uses `textContent`; no `eval`, `new Function`, or `document.write`.

## Local Development

```bash
npm install
npm run dev      # Local dev server (http://localhost:5173/)
npm test         # Vitest suite (astronomy, security, assets)
npm run verify   # tsc --noEmit && vitest run && vite build
```

## GitHub Pages Deployment

1. Under **Settings > Secrets and variables > Actions**, optionally add `NASA_API_KEY` (if absent, `scripts/fetch-asteroids.mjs` uses the keyless NASA/JPL CAD fallback).
2. Under **Settings > Pages**, set **Source** to **GitHub Actions**.
3. Pushes to `main` trigger [deploy.yml](.github/workflows/deploy.yml) and publish `dist/`.
4. [update-asteroids.yml](.github/workflows/update-asteroids.yml) refreshes `public/data/asteroids.json` daily.

## Credits & Licenses

- **Earth textures:** NASA Visible Earth — Blue Marble & Black Marble (Public Domain), bundled via Three.js examples (MIT)
- **Planet, Sun & Milky Way textures:** [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0)
- **3D rendering:** [Three.js](https://threejs.org/) (MIT License)
- **3D references:** [CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills) (MIT License)
- **Papercraft theme inspiration:** [xikhar/papercraft](https://github.com/xikhar/papercraft) (MIT License)
- **Astronomy engine:** [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT License)
- **Star & constellation catalogs:** derived from HYG, Yale Bright Star, and d3-celestial (CC BY-SA 4.0)
- **Coastlines:** [Natural Earth](https://www.naturalearthdata.com/) 110m Coastline (Public Domain)
- **Asteroid data:** NASA NeoWs and JPL CNEOS CAD API. Sky Radar is an independent project and is not affiliated with or endorsed by NASA.
- **ISS telemetry:** public API `api.wheretheiss.at`
- **3D CAD pipeline:** `wrong-nebula` (Sculta, Clipen, Hullyeah, BoneDry, Jolteon, Planner)
