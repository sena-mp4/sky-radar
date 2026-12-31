# AGENTS.md — Sky Radar

Static, continuous-scale 3D space observatory built for GitHub Pages with Three.js, TypeScript, Vite, `astronomy-engine`, and `satellite.js`.

## Stack & Verification
- Runtime: static browser app (`type: "module"`), Vite 8, TypeScript 7, Three.js, `astronomy-engine`, `satellite.js`, `postprocessing`, Vitest 5.
- Dev server: `npm run dev` | Tests: `npm test` (`vitest run`)
- Full gate: `npm run verify` (`tsc --noEmit && vitest run && vite build`) — run before finalizing changes.
- Data refresh: `npm run refresh-asteroids` (`.github/workflows/update-asteroids.yml`).

## Module Boundaries
- `src/core/`: pure simulation, Floating Origin math, 4-scale director, bounded camera rig (`orbit`/`horizon`/`free` + speed gears + ly-based observable rim), celestial registry (76+ destinations: planets, dwarfs, moons, stars/exotics, exoplanets, deep-sky), cosmic clock, Earth tile shell math, SGP4 propagation, and preferences (zero Three.js or DOM imports).
- `src/astronomy/`: reusable pure math and `astronomy-engine` ephemeris helpers (no DOM, network, or Three.js).
- `src/renderer/`: sole layer importing Three.js (`ascii/asciiPostEffect.ts`, `celestialPalette.ts`, `glyphAtlas.ts`, `asciiSurfaceMaterial.ts`, `earthAsciiMaterial.ts`, `layers/blackHoleMesh.ts`, `earthDetailLayer.ts`, `orbitalTrafficLayer.ts`, `solarLayer.ts`, `galaxyLayer.ts`, `postFx.ts`, `universeEngine.ts`); pin camera at `(0, 0, 0)` and `.dispose()` all GPU resources.
- `src/services/`: read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts`) with bundled offline fallbacks.
- `src/ui/`: minimal zero-overlap dark translucent HUD (`minimalHud.ts`) with searchable Atlas drawer, `Orbits` toggle, and `?` help popover; DOM via `createElement` + `textContent`, zero `innerHTML` or inline `style=`.
- `src/config/`: shared constants and physical metadata.

## Continuous-Scale, Visual & Precision Rules
- World space uses `Float64` km (Sun at origin); galactic Gulf begins at `7.5e11 km` (`>= 100×` Pluto orbit) with ly-measured elastic rim at `120k ly` from Galactic Center (`nearBoundary >= 88%`).
- Use `logarithmicDepthBuffer: true`, `ACESFilmicToneMapping`, and linear `#030508` (`vec3(0.0009, 0.0015, 0.0024)`) void; every custom `ShaderMaterial` includes all 4 `logdepthbuf` chunks.
- Unified full-screen HDR-aware `AsciiPostEffect` (`postprocessing`) wraps 100% of pixels above clean linear noise floor (`0%` = pure untouched 3D; `100%` = single razor-sharp glyph grid) feeding selective `BloomEffect` (`1.0`).
- Keep base Earth sphere ALWAYS opaque at `1.0` (`depthWrite: true`), tile patches proud at `1.0018` (`frustumCulled = false`), clouds at `1.014`, sunlit-only atmosphere at `1.038`.

## Quality Profiles (`ultra` | `high` | `balanced`)
- `ultra`: max DPR `<= 2.0`, full shaders, particles, and post-processing.
- `high` (default): max DPR `<= 1.5`, balanced shader and particle density.
- `balanced`: max DPR `<= 1.25`, lighter effects for mobile/battery devices.

## Assets & 3D Pipeline
- Preserve static catalogs in `public/data/` (`asteroids.json`, `satellites-fallback.json`, `stars.json`, `constellations.json`, `coastlines.json`).
- Keep planetary textures in `public/textures/planets/` and watertight Sculta `.glb` models in `public/models/` (`manifest.json` relative `./models/<name>.glb` paths).

## Security & Privacy Invariants
- Never place `NASA_API_KEY` or secrets in client code or `VITE_*` variables.
- Keep strict CSP in `vite.config.ts`: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, allow-listing only approved endpoints plus `blob:` and `data:`.
- Poll `api.wheretheiss.at` at most once every 15 s (pause when tab hidden).
- `localStorage` strictly for non-sensitive UI preferences (`sky-radar.preferences.v1`).
- Never use `eval`, `new Function`, or `document.write`; run secret audit before commit/push.
- Never run `git push --force` or delete critical assets without explicit user approval.
