# AGENTS.md — Sky Radar

Static, continuous-scale 3D space observatory built for GitHub Pages with Three.js, TypeScript, Vite, `astronomy-engine`, `satellite.js`, `postprocessing`, and `three.quarks`.

## Stack & Verification
- Runtime: static browser app (`type: "module"`), Vite 8, TypeScript 7, Three.js, `astronomy-engine`, `satellite.js`, `postprocessing`, `three.quarks`, Vitest 5.
- Dev server: `npm run dev` | Tests: `npm test` (`vitest run`)
- Full gate: `npm run verify` (`tsc --noEmit && vitest run && vite build`) — run before finalizing changes.
- Data refresh: `npm run refresh-asteroids` (`.github/workflows/update-asteroids.yml`).

## Module Boundaries
- `src/core/`: pure simulation, Floating Origin math, `viewCone.ts` (+24° padded culler & angular LOD), `poissonDisk.ts` (deterministic belt/cluster sampler), 4-scale director, bounded camera rig, celestial registry (88+ destinations), cosmic clock, Earth tile math, SGP4, `spaceWeather.ts`, `viewLink.ts`, `cosmicTours.ts`, and 4-profile `preferences.ts` (zero Three.js/DOM).
- `src/astronomy/`: reusable pure math and `astronomy-engine` ephemeris helpers (no DOM, network, or Three.js).
- `src/renderer/`: sole layer importing Three.js (`ascii/`, `blackHoleMesh.ts`, `issModel.ts`, `earthDetailLayer.ts`, `orbitalTrafficLayer.ts` HDR beacons/wake arcs/mini-craft, `solarLayer.ts` Poisson belts/plumes/binaries, `galaxyLayer.ts` 8-sector Milky Way, `vfxLayer.ts` `logdepthbuf` meteor ribbons, `postFx.ts`, `universeEngine.ts`); pin camera at `(0, 0, 0)` and `.dispose()` all GPU resources.
- `src/audio/`: pure procedural Web Audio API soundscape (`spaceAudio.ts`, zero external assets).
- `src/services/`: read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts`, `spaceWeatherFeed.ts`) with offline fallbacks.
- `src/ui/`: zero-overlap dark translucent HUD (`minimalHud.ts`), 4-tab `optionsPanel.ts`, and `spotlightSearch.ts`; DOM via `createElement` + `textContent`, zero `innerHTML` or inline `style=`.
- `src/config/`: shared constants and physical metadata.

## Continuous-Scale, Visual & Precision Rules
- World space uses `Float64` km (Sun at origin); galactic Gulf begins at `7.5e11 km` with Local Group rim at `18M ly` from Galactic Center (`nearBoundary >= 88%`), enclosing 6 explorable 3D galaxies & a 360° Hubble Deep-Field horizon.
- Use `logarithmicDepthBuffer: true`, `ACESFilmicToneMapping`, and linear `#030508` void; every custom `ShaderMaterial` includes all 4 `logdepthbuf` chunks.
- Unified full-screen HDR-aware `AsciiPostEffect` feeds selective `BloomEffect`; both bypass `EffectComposer` cleanly when disabled (`Lite` Safe Mode).
- Base Earth sphere ALWAYS opaque at `1.0` (`depthWrite: true`), tile patches at `1.0018` (`frustumCulled = false`), clouds at `1.014`, sunlit-only atmosphere at `1.038`.

## Quality Profiles (`ultra` | `high` | `balanced` | `lite`)
- `ultra`: `renderScale 1.0`, DPR `<= 2.0`, 76 BH steps, 100% Milky Way, all shaders/VFX/auroras ON.
- `high` (default): `renderScale 0.9`, DPR `<= 1.5`, 48 BH steps, 75% Milky Way.
- `balanced`: `renderScale 0.75`, DPR `<= 1.0`, 28 BH steps, 45% Milky Way, flares/VFX OFF.
- `lite` (or `?lite=1`): `renderScale 0.6`, DPR `<= 1.0`, 16 BH steps, 20% Milky Way, bloom/nebulae/tiles/atmo/VFX/auroras OFF.

## Assets & 3D Pipeline
- Preserve static catalogs in `public/data/` (`asteroids.json`, `satellites-fallback.json`, `stars.json`, `constellations.json`, `coastlines.json`).
- Keep planetary textures in `public/textures/planets/` and watertight Sculta `.glb` models in `public/models/`.

## Security & Privacy Invariants
- Never place `NASA_API_KEY` or secrets in client code or `VITE_*` variables.
- Keep strict CSP in `vite.config.ts`: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, allow-listing only approved endpoints (`services.swpc.noaa.gov`, `wheretheiss.at`, `celestrak.org`, EOx, AWS Terrarium) plus `blob:` and `data:`.
- Poll `api.wheretheiss.at` <= once per 15 s and NOAA SWPC <= once per 10 min (pause when hidden).
- `localStorage` strictly for non-sensitive UI preferences (`sky-radar.preferences.v1`).
- Never use `eval`, `new Function`, or `document.write`; run secret audit before commit/push.
- Never run `git push --force` or delete critical assets without explicit user approval.
