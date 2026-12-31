# Sky Radar

A continuous-scale, cinematic 3D space observatory built with **Three.js**, **TypeScript**, **Vite**, `astronomy-engine`, `satellite.js`, `postprocessing`, and `three.quarks` — rendered through a **Unified Full-Screen HDR ASCII Lens** spanning from Earth's atmosphere and Mars's sculpted `Olympus Mons` to Gargantua-class `Sagittarius A*` and the Local Group (`Andromeda M31`, `Triangulum M33`, `LMC`, `SMC`, `Sombrero M104`, `Whirlpool M51`).

## Highlights

- **Padded View-Cone Culling & Smart LOD (v1.1):** Pure Float64 `+24°` pre-warm `ViewConeCuller` (`viewCone.ts`, live `Smart View-Cone Culling` toggle + `vis` counter in FPS pill), 8-sector Milky Way, 8-sector Poisson-disk Main Asteroid & Kuiper Belts (`poissonDisk.ts`), angular-size raymarch LOD for `Sagittarius A*` & `Cygnus X-1`, and sub-pixel shell LOD on distant moons/dwarfs/exoplanets.
- **Unmistakable Satellites & LogDepthBuf Meteors (v1.1):** Distance-adaptive HDR satellite beacons (`logdepthbuf` x4), curved fading orbital wake arcs, close-up miniature 3D spacecraft with alpha-masked solar wings, plus pooled `logdepthbuf` x4 shooting stars & Earth atmospheric emerald/amber fireballs.
- **12 Cinema-Grade Shader Techniques & Binary Stars (v1.1):** Dual-phase flow maps (Jupiter Great Red Spot + night lightning, Saturn hexagon, Venus Y-chevrons, Neptune Great Dark Spot + Adams ring), ridged multifractal turbulence, height/latitude splatting (Mars polar CO2 caps, Io/55 Cancri e magma, TRAPPIST-1e/Proxima b eyeball worlds), displaced Moon/Mercury/Ceres/Vesta/Pluto relief, analytical cavity AO, soft Galilean/lunar eclipse shadows, wrap-lighting SSS, mineral/metallic edge wear, cheap planetshine bounce, Enceladus/Europa cryovolcanic plumes, WASP-12b tail, and orbiting binaries (**Alpha Centauri A/B**, **Sirius A/B**).
- **4-Profile Performance & Granular GPU Controls (`O` / `Options`):**
  - 1-click presets: `Ultra`, `High` (default), `Balanced`, and `Lite` Safe Mode (also triggered directly via `?lite=1`).
  - Live sliders & kill-switches with zero reload: `Render Scale`, `Max DPR`, **Black Hole Raymarch Steps** (`16 / 28 / 48 / 76`), **Milky Way Density** (`setDrawRange`, zero buffer rebuild), HDR Bloom (bypasses `EffectComposer` when bloom + ASCII are both off), Volumetric Nebulae, Star Diffraction Flares, Earth 3D Relief Tiles, Atmosphere & Clouds, `three.quarks` VFX, Auroras / Space Weather, and a live **FPS & Frame-Time** micro-monitor.
- **4-Tab Options Menu (`O`):** `Graphics & Perf`, `Visual & ASCII`, `Universe & Cam` (with live NOAA `Kp` index & X-ray flare badge), and `Audio & Showcase` (audio buses, Cosmic Tours, Postcard PNG capture, Copy View Link).
- **Procedural Spatial Soundscape (`src/audio/spaceAudio.ts`):** Pure Web Audio API (zero external downloads) featuring a dreamy melancholic drone through stereo feedback delay/reverb, zero harsh camera-drag wind noise, ultra-soft deep-atmosphere silk (`< 160 km`), and multi-voice destination-tuned harmonic warp/arrival swells.
- **100% 3D Coverage, Mars Relief, Comets & Living Sky:** Detailed procedural 3D **ISS** with golden double solar-array wings, all 17 moons & 7 dwarf worlds, sculpted Sculta `.glb` NASA NEOs, 3D vertex relief on Mars (`Olympus Mons` & `Valles Marineris`), 3 dynamic comets (`Halley`, `Hale-Bopp`, `NEOWISE`) with solar-repelled dual ion/dust tails, orbiting multi-planet exoplanet host systems (`TRAPPIST-1`, `Proxima Centauri`, `Kepler-186`, `55 Cancri`, `HD 189733`, `K2-18`, `51 Pegasi`, `Tau Ceti`), 6 explorable Local Group galaxies, a 360° Hubble Deep-Field horizon, and pooled shooting stars/solar-wind VFX.
- **Spotlight Search (`Ctrl+K` / `/`), Cinema Mode (`H`), Postcard PNG, Cosmic Tours & Shareable Links:** Search across 88+ static destinations, NASA NEOs, live satellites, and 15 curated surface landmarks across Earth, Mars (`Olympus Mons`, `Valles Marineris`, `Gale Crater`), and the Moon (`Tycho Crater`, `Sea of Tranquility`).

## Architecture

- **`src/core/`** — Pure TypeScript simulation (zero Three.js/DOM): `universeScale.ts`, `viewCone.ts`, `poissonDisk.ts`, `cameraRig.ts`, `celestialRegistry.ts`, `earthTiles.ts`, `orbitalPropagation.ts`, `preferences.ts`, `spaceWeather.ts`, `viewLink.ts`, `cosmicTours.ts`.
- **`src/renderer/`** — Sole layer importing Three.js: `universeEngine.ts`, `postFx.ts`, `ascii/`, and `layers/` (`blackHoleMesh.ts`, `issModel.ts`, `galaxyLayer.ts`, `solarLayer.ts`, `earthDetailLayer.ts`, `orbitalTrafficLayer.ts`, `vfxLayer.ts`).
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
