# Sky Radar

A continuous-scale, cinematic 3D space observatory built with **Three.js**, **TypeScript**, **Vite**, `astronomy-engine`, `satellite.js`, `postprocessing`, and `three.quarks` — rendered through a **Unified Full-Screen HDR ASCII Lens** spanning from Earth's atmosphere to Gargantua-class `Sagittarius A*` and Andromeda M31.

## Highlights

- **4-Profile Performance & Granular GPU Controls (`O` / `Options`):**
  - 1-click presets: `Ultra`, `High` (default), `Balanced`, and `Lite` Safe Mode (also triggered directly via `?lite=1`).
  - Live sliders & kill-switches with zero reload: `Render Scale`, `Max DPR`, **Black Hole Raymarch Steps** (`16 / 28 / 48 / 76`), **Milky Way Density** (`setDrawRange`, zero buffer rebuild), HDR Bloom (bypasses `EffectComposer` when bloom + ASCII are both off), Volumetric Nebulae, Star Diffraction Flares, Earth 3D Relief Tiles, Atmosphere & Clouds, `three.quarks` VFX, Auroras / Space Weather, and a live **FPS & Frame-Time** micro-monitor.
- **4-Tab Options Menu (`O`):** `Graphics & Perf`, `Visual & ASCII`, `Universe & Cam` (with live NOAA `Kp` index & X-ray flare badge), and `Audio & Showcase` (audio buses, Cosmic Tours, Postcard PNG capture, Copy View Link).
- **Procedural Spatial Soundscape (`src/audio/spaceAudio.ts`):** Pure Web Audio API (zero external downloads) featuring scale-reactive galactic drone, atmospheric entry wind, warp velocity sweep, celestial sonic signatures (`Sagittarius A*`, `Crab Pulsar`, Sun, nebulae, gas giants), and telemetry UI clicks.
- **`three.quarks` VFX & Live NOAA Space Weather:** Parallax cosmic dust, velocity-stretched warp streaks, atmospheric entry wisps, anti-solar NEO trails, solar flare corona agitation, and polar Aurora curtains on Earth & Jupiter driven by keyless NOAA SWPC feeds.
- **Spotlight Search (`Ctrl+K` / `/`), Cinema Mode (`H`), Postcard PNG, Cosmic Tours & Shareable Links:** Search across 76+ destinations, NASA NEOs, live satellites, and 10 iconic Earth landmarks; save HUD-free PNG screenshots; launch hands-free showcase tours; restore exact camera/preset states via `#target=...` URL hashes.

## Architecture

- **`src/core/`** — Pure TypeScript simulation (zero Three.js/DOM): `universeScale.ts`, `cameraRig.ts`, `celestialRegistry.ts`, `earthTiles.ts`, `orbitalPropagation.ts`, `preferences.ts`, `spaceWeather.ts`, `viewLink.ts`, `cosmicTours.ts`.
- **`src/renderer/`** — Sole layer importing Three.js: `universeEngine.ts`, `postFx.ts`, `ascii/`, and `layers/` (`blackHoleMesh.ts`, `galaxyLayer.ts`, `solarLayer.ts`, `earthDetailLayer.ts`, `orbitalTrafficLayer.ts`, `vfxLayer.ts`).
- **`src/audio/`** — Procedural Web Audio engine (`spaceAudio.ts`).
- **`src/services/`** — Read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts`, `spaceWeatherFeed.ts`) with offline fallbacks.
- **`src/ui/`** — Zero-overlap HUD (`minimalHud.ts`), 4-tab `optionsPanel.ts`, and `spotlightSearch.ts` (strict `createElement` + `textContent`, zero `innerHTML` or inline `style=`).

## Controls

| Action | Control |
| --- | --- |
| Spotlight Search | `Ctrl+K` or `/` |
| 4-Tab Options | `O` or `Options` button |
| Spatial Audio | `M` or `Audio` button |
| Cinema Mode (Hide HUD) | `H` (`Esc` restores) |
| Orbit / Horizon tilt / Zoom | Left drag / Right or `Shift`+drag / Wheel |
| Free flight / Speed gear / View mode | `WASD`+`QE` (`Shift` boost) / `1` `2` `3` / `L` |
| Cosmic Clock | `Space` pause, `[` slower, `]` faster, `LIVE` |
| Reset to Earth | `R` |

## Development

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit tests
npm run verify   # tsc --noEmit && vitest run && vite build
```

## Security & Credits

- Strict build-time CSP injected by `vite.config.ts` (`services.swpc.noaa.gov`, `api.wheretheiss.at`, `celestrak.org`, EOxCloudless, AWS Terrarium). No API keys or secrets bundled into the client.
- Powered by `astronomy-engine`, `satellite.js`, `three.quarks`, `postprocessing`, and `three`. Planetary textures attributed in `public/textures/planets/ATTRIBUTION.md`.
