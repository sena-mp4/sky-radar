# AGENTS.md — Sky Radar

Static, continuous-scale 3D space observatory built for GitHub Pages with Three.js, TypeScript, Vite, and `astronomy-engine`.

## Stack & Verification
- Runtime: static browser app (`type: "module"`), Vite 8, TypeScript 7, Three.js, `astronomy-engine`, Vitest 5.
- Planned slice libraries: `3d-tiles-renderer`, `three.quarks`, `satellite.js`, `postprocessing`.
- Dev server: `npm run dev`
- Tests: `npm test` (`vitest run`)
- Full gate: `npm run verify` (`tsc --noEmit && vitest run && vite build`) — run before finalizing changes.
- Data refresh: `npm run refresh-asteroids` (GitHub Actions workflow `.github/workflows/update-asteroids.yml`).

## Module Boundaries
- `src/core/`: pure simulation, Floating Origin math, 4-scale director, camera rig, celestial registry, cosmic clock, and preferences (zero Three.js or DOM imports).
- `src/astronomy/`: reusable pure math and `astronomy-engine` ephemeris helpers (no DOM, network, or Three.js).
- `src/renderer/`: sole layer importing Three.js (`ascii/`, `layers/`, `postFx.ts`, `universeEngine.ts`); pin camera at `(0, 0, 0)` with Floating Origin offsets and `.dispose()` all GPU resources.
- `src/services/`: external read-only data feeds (`spaceFeeds.ts`: asteroids JSON + polite ISS poller) with offline fallbacks.
- `src/ui/`: minimal dark translucent HUD (`minimalHud.ts`); build DOM via `createElement` + `textContent`, never `innerHTML` with external data.
- `src/config/`: shared constants and physical metadata.

## Continuous-Scale & Precision Rules
- World space uses `Float64` kilometers (Sun at origin); convert to camera-relative `Float32` via `worldToCameraRelative(worldPos, cameraWorldPos)`.
- Use `logarithmicDepthBuffer: true`, `ACESFilmicToneMapping`, and near-black clear color `#030508`.
- Scale planes blend smoothly across `atmosphere`, `planet`, `solar`, and `galaxy` without hard scene cuts.
- Support both Google-Earth orbit (with auto horizon tilt) and `WASD` + `Q/E` free flight, plus spline fly-to cancelled on user input.

## Quality Profiles (`ultra` | `high` | `balanced`)
- `ultra`: max DPR `<= 2.0`, full shaders, particles, and post-processing.
- `high` (default): max DPR `<= 1.5`, balanced shader and particle density.
- `balanced`: max DPR `<= 1.25`, lighter effects for mobile/battery devices.

## Assets & 3D Pipeline
- Preserve static catalogs in `public/data/` (`asteroids.json`, `stars.json`, `constellations.json`, `coastlines.json`).
- Keep planetary textures in `public/textures/planets/` and `.glb` models in `public/models/` (`manifest.json` relative `./models/<name>.glb` paths).
- Provide flat physical color or procedural fallbacks when offline or when textures/WebGL are unavailable.

## Security & Privacy Invariants
- Never place `NASA_API_KEY` or secrets in client code or `VITE_*` variables.
- Keep strict CSP in `vite.config.ts`: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, allow-listing only read-only space/tile APIs (`api.wheretheiss.at`, `tiles.maps.eox.at`, `s3.amazonaws.com`, `celestrak.org`, `services.swpc.noaa.gov`) plus `blob:` and `data:`.
- Poll `api.wheretheiss.at` at most once every 15 s (pause when tab hidden).
- `localStorage` is allowed strictly for non-sensitive UI preferences (`sky-radar.preferences.v1`) with graceful fallback when unavailable; never store credentials or tracking IDs.
- Never use `eval`, `new Function`, or `document.write`; run secret audit before commit/push.
- Never run `git push --force` or delete critical assets without explicit user approval.
