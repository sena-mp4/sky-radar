# AGENTS.md — Sky Radar

Static, continuous-scale 3D space observatory built for GitHub Pages with Three.js, TypeScript, Vite, `astronomy-engine`, and `satellite.js`.

## Stack & Verification
- Runtime: static browser app (`type: "module"`), Vite 8, TypeScript 7, Three.js, `astronomy-engine`, `satellite.js`, `postprocessing`, Vitest 5.
- Dev server: `npm run dev` | Tests: `npm test` (`vitest run`)
- Full gate: `npm run verify` (`tsc --noEmit && vitest run && vite build`) — run before finalizing changes.
- Data refresh: `npm run refresh-asteroids` (`.github/workflows/update-asteroids.yml`).

## Module Boundaries
- `src/core/`: pure simulation, Floating Origin math, 4-scale director, camera rig, celestial registry, cosmic clock, Earth tile math (`earthTiles.ts`), SGP4 propagation (`orbitalPropagation.ts`), and preferences (zero Three.js or DOM imports).
- `src/astronomy/`: reusable pure math and `astronomy-engine` ephemeris helpers (no DOM, network, or Three.js).
- `src/renderer/`: sole layer importing Three.js (`ascii/celestialPalette.ts`, `glyphAtlas.ts`, `asciiSurfaceMaterial.ts`, `earthAsciiMaterial.ts`, `layers/earthDetailLayer.ts`, `orbitalTrafficLayer.ts`, `solarLayer.ts`, `galaxyLayer.ts`, `postFx.ts`, `universeEngine.ts`); pin camera at `(0, 0, 0)` and `.dispose()` all GPU resources.
- `src/services/`: read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts` for CelesTrak OMM JSON) with bundled offline fallbacks.
- `src/ui/`: minimal dark translucent HUD (`minimalHud.ts`); DOM via `createElement` + `textContent`, zero `innerHTML` or inline `style=`.
- `src/config/`: shared constants and physical metadata.

## Continuous-Scale, Visual & Precision Rules
- World space uses `Float64` kilometers (Sun at origin); convert via `worldToCameraRelative(worldPos, cameraWorldPos)`.
- Use `logarithmicDepthBuffer: true`, `ACESFilmicToneMapping`, and near-black `#030508` void clear color; every custom `ShaderMaterial` includes all 4 `logdepthbuf` chunks.
- Unified "Obsidian & Starlight" nocturnal ASCII palette with zero-box `#030508` cell backgrounds, `5.5×8.5` desktop / `4.8×7.5` mobile micro-glyphs, and lit luminance strictly `<= 0.92` below selective Bloom (`1.0`).
- Scale planes blend smoothly across `atmosphere`, `planet`, `solar`, and `galaxy` with Earth high-res tile diving down to `18 km` and bounded LRU `.dispose()` pools.
- Support Google-Earth orbit (auto horizon tilt), `WASD` + `Q/E` free flight, and spline fly-to cancelled on user input.

## Quality Profiles (`ultra` | `high` | `balanced`)
- `ultra`: max DPR `<= 2.0`, full shaders, particles, and post-processing.
- `high` (default): max DPR `<= 1.5`, balanced shader and particle density.
- `balanced`: max DPR `<= 1.25`, lighter effects for mobile/battery devices.

## Assets & 3D Pipeline
- Preserve static catalogs in `public/data/` (`asteroids.json`, `satellites-fallback.json`, `stars.json`, `constellations.json`, `coastlines.json`).
- Keep planetary textures in `public/textures/planets/` and `.glb` models in `public/models/` (`manifest.json` relative `./models/<name>.glb` paths).
- Provide flat physical color or local texture fallbacks when offline or when tiles/WebGL are unavailable.

## Security & Privacy Invariants
- Never place `NASA_API_KEY` or secrets in client code or `VITE_*` variables.
- Keep strict CSP in `vite.config.ts`: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, allow-listing only `api.wheretheiss.at`, `tiles.maps.eox.at`, `s3.amazonaws.com`, `celestrak.org`, `services.swpc.noaa.gov`, plus `blob:` and `data:`.
- Poll `api.wheretheiss.at` at most once every 15 s (pause when tab hidden).
- `localStorage` strictly for non-sensitive UI preferences (`sky-radar.preferences.v1`); never store credentials or tracking IDs.
- Never use `eval`, `new Function`, or `document.write`; run secret audit before commit/push.
- Never run `git push --force` or delete critical assets without explicit user approval.
