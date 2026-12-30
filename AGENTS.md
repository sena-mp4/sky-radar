# AGENTS.md — Sky Radar

Static, mobile-first 3D planetarium and space observatory built for GitHub Pages with Three.js, TypeScript, Vite, and `astronomy-engine`.

## Stack & Verification
- Runtime: static browser app (`type: "module"`), Vite 8, TypeScript, Three.js, `astronomy-engine`, Vitest.
- Dev server: `npm run dev`
- Tests: `npm test` (`vitest run`)
- Full gate: `npm run verify` (`tsc --noEmit && vitest run && vite build`) — run before finalizing changes.
- Data/asset scripts: `npm run refresh-asteroids`, `npm run generate-textures`.

## Module Boundaries
- `src/astronomy/`: pure math and astronomy conversions (no DOM, network, or Three.js imports).
- `src/renderer/`: sole layer allowed to import Three.js; dispose geometries, materials, and textures on unmount.
- `src/services/`: external data fetching (ISS telemetry, asteroids JSON) with graceful offline fallbacks.
- `src/platform/`: geolocation and device-orientation sensors (in-memory only).
- `src/ui/`: mobile-first touch UI (5-tab bottom dock, safe-area insets, desktop expansion).
- `src/config/`: graphics quality profiles (`src/config/graphicsQuality.ts`) and app constants.

## Graphics Profiles (`LOW` / `MEDIUM` / `HIGH`)
- Control expensive effects via `data-quality="low" | "medium" | "high"`:
  - `LOW`: dirty-flag on-demand rendering (0 FPS idle), `antialias: false`, `maxDpr <= 1.25`, `backdrop-filter: none`, simplified shaders.
  - `MEDIUM` (default): `maxDpr <= 1.5`, up to 30 FPS animated, clouds/night lights, subtle blur.
  - `HIGH`: `antialias: true`, `maxDpr <= 2.0`, up to 60 FPS, full shaders (solar plasma, corona, ring shadows).
- Never use `ctx.shadowBlur` in any 2D Canvas; use radial gradients or concentric circles instead.
- Keep `public/data/stars.json` compact (`[ra, dec, mag, bv, name?]`, `mag <= 6.0`, `< 200 KB`).

## 3D Pipeline (`wrong-nebula` / Sculta)
- Keep `.glb` models in `public/models/` registered in `public/models/manifest.json` using relative paths `./models/<name>.glb`.
- Each `.glb` must stay `< 500 KB` with valid glTF 2.0 magic bytes and a procedural fallback in `src/renderer/spacecraftModels.ts`.
- Render stars with `THREE.Points` and vertex attributes; show a friendly fallback if WebGL is unavailable.

## Astronomical Coordinate Convention
- Surface observer sits at origin: `+Y` zenith, `-Z` North, `+X` East, `+Z` South, `-X` West.
- Azimuth runs clockwise from North (`N -> E -> S -> W`: `0`, `90`, `180`, `270` deg).
- Facing North places East on the right; looking up at zenith places East on the left.
- Keep `alt/az -> 3D vector` conversion pure and unit-tested; objects with `altitude < 0` stay below the horizon.

## Security & Privacy Invariants
- Never place `NASA_API_KEY` or secrets in client code or `VITE_*` variables; refresh `public/data/asteroids.json` via GitHub Actions with JPL CAD keyless fallback.
- Poll `https://api.wheretheiss.at/v1/satellites/25544` at most once every 10-15 s with offline handling.
- Keep strict CSP (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `connect-src 'self' https://api.wheretheiss.at`).
- Never use `eval`, `new Function`, `document.write`, or `innerHTML` with external data.
- Keep geolocation/compass strictly in local memory (no cookies, `localStorage`, `sessionStorage`, or tracking); fallback to Teresina, PI (`-5.09, -42.80`).
- Preserve data/license credits in `README.md` and the in-app footer.
- Never run `git push` without explicit user confirmation (unless explicitly authorized for a task).
