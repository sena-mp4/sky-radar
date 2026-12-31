# Sky Radar

A continuous-scale, static 3D space observatory built with **Three.js**, **TypeScript**, **Vite**, and **astronomy-engine**. Designed to move smoothly from the spinning Milky Way down to the Solar System and into planetary atmospheres inside a single Floating-Origin scene with zero hard cuts or floating-point jitter.

## Architecture

- **`src/core/`** — Pure TypeScript simulation layer (zero Three.js/DOM dependencies):
  - `universeScale.ts`: `Float64` vector math, Floating Origin transform (`worldToCameraRelative`), logarithmic galactic compression, and the 4-scale director (`atmosphere`, `planet`, `solar`, `galaxy`).
  - `cameraRig.ts`: Google-Earth orbit with inertia and auto horizon tilt, seamless `WASD` + `Q/E` free flight, and quadratic-Bezier spline fly-to cancelled on input.
  - `celestialRegistry.ts`: `CosmicClock` + live catalog spanning Sagittarius A*, Sun, 8 planets, Moon, ISS, and NASA Near-Earth Objects (`public/data/asteroids.json`).
  - `preferences.ts`: Typed non-sensitive UI settings with safe `localStorage` fallback.
- **`src/renderer/`** — Sole layer importing Three.js:
  - `universeEngine.ts`: Floating-Origin `WebGLRenderer` (`logarithmicDepthBuffer`, `ACESFilmicToneMapping`, `#030508` void), 3D mesh raycasting with screen-space fallback, and strict `.dispose()` teardown.
  - `scaffoldScene.ts`: Catalog starfield (`stars.json`), rotating Milky Way spiral, textured planets with real `astronomy-engine` orbital tracks, ISS marker, and NASA NEOs.
- **`src/services/`** — `spaceFeeds.ts` (static asteroids catalog loader + polite 15 s ISS telemetry poller with offline handling).
- **`src/ui/`** — `minimalHud.ts` (dark translucent HUD occupying `<10%` of the viewport, built via `createElement` + `textContent`).

## Controls

| Action | Control |
| --- | --- |
| Orbit / Free look | Left drag |
| Horizon tilt | Right drag or `Shift` + drag |
| Adaptive zoom | Scroll wheel |
| Fly to body | Double-click any body or use bottom quick-jump pills |
| Free flight | `W` `A` `S` `D` + `Q` `E` (`Shift` boost) |
| Toggle Orbit / Free | `L` |
| Cosmic Clock | `Space` pause/play, `[` slower, `]` faster, `LIVE` button |
| Reset to Earth | `R` |
| Hide / Show HUD | `H` |

## Development

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit tests
npm run verify   # tsc --noEmit && vitest run && vite build
```

## Security & Credits

- Strict build-time CSP injected by `vite.config.ts`. No API keys or secrets are bundled into the client; `public/data/asteroids.json` is refreshed via GitHub Actions (`.github/workflows/update-asteroids.yml`) with JPL CAD keyless fallback.
- Ephemeris powered by [`astronomy-engine`](https://github.com/cosinekitty/astronomy). Live ISS telemetry from [wheretheiss.at](https://wheretheiss.at/). Planetary texture attributions are listed in `public/textures/planets/ATTRIBUTION.md`.
