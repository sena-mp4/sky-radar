# Planetary & Milky Way Texture Attributions

All textures in this directory are openly licensed assets optimized (resized and JPEG-recompressed where applicable, preserving PNG alpha channels) for static web and mobile delivery in Sky Radar.

## Earth & Moon Maps
- **Files:** `earth-day.jpg`, `earth-night.jpg`, `earth-normal.jpg`, `earth-specular.jpg`, `earth-clouds.png`, `moon.jpg`
- **Source:** [Three.js examples (`examples/textures/planets/`)](https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets) — **MIT License**
- **Underlying Imagery:** **NASA Visible Earth / Blue Marble & Black Marble** (Public Domain, courtesy of NASA Goddard Space Flight Center / Earth Observatory). Note: Sky Radar is an independent project and is not endorsed by NASA.

## Solar System Bodies & Milky Way Panorama
- **Files:** `sun.jpg`, `mercury.jpg`, `venus.jpg`, `mars.jpg`, `jupiter.jpg`, `saturn.jpg`, `saturn-ring.png`, `uranus.jpg`, `neptune.jpg`, `milkyway-bg.jpg`
- **Source:** [Solar System Scope Textures](https://www.solarsystemscope.com/textures/)
- **License:** **Creative Commons Attribution 4.0 International (CC BY 4.0)** — <https://creativecommons.org/licenses/by/4.0/>
- **Original Data Basis:** NASA elevation and imagery data processed into equirectangular maps by Solar System Scope.

## Modifications Made
- Resized large maps to web-friendly resolutions (`earth-day.jpg`, `earth-night.jpg`, `earth-normal.jpg`, `earth-specular.jpg`, `mars.jpg`, `jupiter.jpg`, `milkyway-bg.jpg` at max `2048x1024`; `sun.jpg`, `mercury.jpg`, `venus.jpg`, `saturn.jpg`, `uranus.jpg`, `neptune.jpg`, `moon.jpg` at `1024x512`).
- Re-encoded JPEG maps at quality `80–85` for compact static hosting; PNG textures with transparency (`earth-clouds.png`, `saturn-ring.png`) preserve their alpha channel.
