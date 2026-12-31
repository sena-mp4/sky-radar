# Sky Radar

A continuous-scale, static 3D space observatory built with **Three.js**, **TypeScript**, **Vite**, `astronomy-engine`, and `satellite.js` — rendered inside a **100% Universal ASCII Engine** spanning from Earth's atmosphere to Sagittarius A*.

## Architecture

- **`src/core/`** — Pure TypeScript simulation layer (zero Three.js/DOM dependencies):
  - `universeScale.ts`: `Float64` vector math, Floating Origin transform (`worldToCameraRelative`), spacious Solar/Galactic separation (`>= 100×` Pluto orbit), and 4-scale director.
  - `cameraRig.ts`: Google-Earth orbit (`orbit` / `horizon` / `free`), speed gears (`0.25×` / `1×` / `4×`), elastic observable-universe boundary (`120k ly`), and spline fly-to.
  - `celestialRegistry.ts`: `CosmicClock` + catalog spanning Sagittarius A*, Sun + 6 iconic real stars, 8 planets, 5 dwarf planets (Ceres, Pluto, Haumea, Makemake, Eris), 11 major moons, 8 confirmed exoplanets, 5 volumetric nebulae, ISS, and NASA Near-Earth Objects (`public/data/asteroids.json`).
  - `earthTiles.ts`: EOxCloudless + AWS Terrarium spherical quadtree math with polar-safe shell separation constants and bounded LRU eviction.
  - `orbitalPropagation.ts`: `satellite.js` SGP4 live orbital traffic propagation.
- **`src/renderer/`** — Sole layer importing Three.js:
  - `universeEngine.ts`: Floating-Origin `WebGLRenderer` (`logarithmicDepthBuffer`, `ACESFilmicToneMapping`, `#030508` void), selective HDR Bloom, and 3D raycast picking.
  - `ascii/`: 3-track glyph atlas, celestial star sprite sheet, nocturnal palettes, and procedural-relief ASCII surface/ring/Earth shaders (day terrain, oceans, and golden night city lights unified in monospace ASCII).
  - `layers/`: `galaxyLayer.ts` (ASCII stars, 4-arm Milky Way, Sgr A*, 5 ASCII nebulae), `solarLayer.ts` (boiling ASCII Sun/stars, worlds, Saturn/Uranus rings, Sculta `.glb` asteroids & beacons), `earthDetailLayer.ts`, and `orbitalTrafficLayer.ts`.
- **`src/services/`** — Read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts`) with offline fallbacks.
- **`src/ui/`** — Zero-overlap dark translucent HUD (`minimalHud.ts`) with collapsible **Atlas** drawer and `?` controls popover (strict `createElement` + `textContent`).

## Sculpted Assets (`sculta.exe`)

Watertight, lightweight `.glb` models generated locally with Rust `sculta 0.6.0` live in `public/models/`:
- `asteroid-monolith.glb`, `asteroid-cratered.glb`, `asteroid-shard.glb` — assigned across NASA NEOs.
- `surface-beacon.glb` — obsidian-and-brass landing landmark beacon mounted on Moon & Mars.

## Controls

| Action | Control |
| --- | --- |
| Orbit / Free look | Left drag |
| Horizon tilt | Right drag or `Shift` + drag |
| Adaptive zoom | Scroll wheel |
| Fly to body | `Atlas` drawer, bottom quick-jumps, or double-click any body |
| Free flight | `W` `A` `S` `D` + `Q` `E` (`Shift` boost) |
| Flight speed gear | `1` (`0.25×`), `2` (`1×`), `3` (`4×`) |
| View mode | `L` (`Orbit` / `Horizon` / `Free`) |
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

- Strict build-time CSP injected by `vite.config.ts`. No API keys or secrets are bundled into the client; `public/data/asteroids.json` refreshes via GitHub Actions (`.github/workflows/update-asteroids.yml`).
- Ephemeris powered by [`astronomy-engine`](https://github.com/cosinekitty/astronomy); orbital propagation by `satellite.js`; live ISS telemetry from [wheretheiss.at](https://wheretheiss.at/). Planetary texture attributions are listed in `public/textures/planets/ATTRIBUTION.md`.
