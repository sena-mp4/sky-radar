# Sky Radar

A continuous-scale, cinematic 3D space observatory built with **Three.js**, **TypeScript**, **Vite**, `astronomy-engine`, `satellite.js`, and `postprocessing` — rendered through a **Unified Full-Screen HDR ASCII Lens** spanning from Earth's atmosphere to Gargantua-class `Sagittarius A*` and Andromeda M31.

## Architecture

- **`src/core/`** — Pure TypeScript simulation layer (zero Three.js/DOM dependencies):
  - `universeScale.ts`: `Float64` vector math, Floating Origin transform (`worldToCameraRelative`), Solar/Galactic separation (`>= 100×` Pluto orbit), and 4-scale director.
  - `cameraRig.ts`: Google-Earth orbit (`orbit` / `horizon` / `free`), speed gears (`0.25×` / `1×` / `4×`), light-year-measured elastic observable-universe boundary (`120k ly` from Galactic Center), and curved spline fly-to.
  - `celestialRegistry.ts`: `CosmicClock` + 76 static navigable destinations (Sagittarius A*, Sun, 8 planets, 7 dwarf/belt worlds, 17 major moons, 15 iconic stars & exotics including Cygnus X-1 & Crab Pulsar, 14 confirmed exoplanets, 12 deep-sky landmarks including Andromeda M31, ISS) plus dynamic NASA NEOs (`public/data/asteroids.json`).
  - `earthTiles.ts`: EOxCloudless + AWS Terrarium spherical quadtree math with bounded LRU eviction.
  - `orbitalPropagation.ts`: `satellite.js` SGP4 live orbital traffic propagation.
- **`src/renderer/`** — Sole layer importing Three.js:
  - `universeEngine.ts` & `postFx.ts`: Floating-Origin `WebGLRenderer` (`logarithmicDepthBuffer`, `HalfFloatType`, `ACES_FILMIC`), unified `AsciiPostEffect` (`0%` pure 3D bypass to `100%` aligned monospace glyph grid), selective HDR `BloomEffect`, and 3D raycast picking.
  - `ascii/`: `asciiPostEffect.ts` (linear-HDR full-screen ASCII lens), 3-track glyph atlas, nocturnal palettes, and high-contrast linear-HDR planetary/ring/Earth shaders (zero per-object blockiness, pure `#030508` dark hemispheres, sharp Cassini & Encke divisions).
  - `layers/`: `blackHoleMesh.ts` (Schwarzschild null-geodesic raymarched gravitational lensing for `Sagittarius A*` and `Cygnus X-1`), `galaxyLayer.ts` (~54k-particle 3D barred spiral Milky Way, dark dust lanes, diffraction-flared 3D stars, 8 volumetric nebulae, 3 star clusters, miniature spiral Andromeda M31), `solarLayer.ts` (boiling 3D stars, Crab Pulsar beams, normalized `frustumCulled = false` Sculta `.glb` asteroids, subtle distance-faded orbits), `earthDetailLayer.ts`, and `orbitalTrafficLayer.ts`.
- **`src/services/`** — Read-only feeds (`spaceFeeds.ts`, `satelliteFeed.ts`) with offline fallbacks.
- **`src/ui/`** — Minimal zero-overlap dark translucent HUD (`minimalHud.ts`) with searchable **Atlas** drawer, **`Orbits`** toggle, and `?` controls popover (strict `createElement` + `textContent`).

## Sculpted Assets (`sculta.exe`)

Watertight `.glb` models in `public/models/`:
- `asteroid-monolith.glb`, `asteroid-cratered.glb`, `asteroid-shard.glb` — assigned across NASA NEOs with centered unit-sphere normalization.
- `surface-beacon.glb` — obsidian-and-brass landing landmark beacon mounted on Moon & Mars.

## Controls

| Action | Control |
| --- | --- |
| Orbit / Free look | Left drag |
| Horizon tilt | Right drag or `Shift` + drag |
| Adaptive zoom | Scroll wheel |
| Fly to body | Searchable `Atlas` drawer, bottom quick-jumps, or double-click any body |
| Free flight | `W` `A` `S` `D` + `Q` `E` (`Shift` boost) |
| Flight speed gear | `1` (`0.25×`), `2` (`1×`), `3` (`4×`) |
| View mode | `L` (`Orbit` / `Horizon` / `Free`) |
| Toggle orbits / sats | `Orbits` / `Sats` buttons in dock |
| Cosmic Clock | `Space` pause/play, `[` slower, `]` faster, `LIVE` button |
| Reset to Earth / HUD | `R` / `H` |

## Development

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit tests
npm run verify   # tsc --noEmit && vitest run && vite build
```

## Security & Credits

- Strict build-time CSP injected by `vite.config.ts`. No API keys or secrets are bundled into the client; `public/data/asteroids.json` refreshes via GitHub Actions (`.github/workflows/update-asteroids.yml`).
- Ephemeris powered by `astronomy-engine`; orbital propagation by `satellite.js`; live ISS telemetry from [wheretheiss.at](https://wheretheiss.at/). Planetary texture attributions are listed in `public/textures/planets/ATTRIBUTION.md`.
