# Sky Radar

Planetário e explorador espacial 3D/2.5D leve em tempo real no navegador, 100% estático (otimizado para PCs modestos, pronto para GitHub Pages, PWA instalável e empacotamento mobile).

## Recursos Principais
- **Planetário 3D Leve (Three.js):** Modos **Órbita** (globo terrestre 3D com terminador solar, contornos continentais, asteroides e sistema solar), **Voo Livre** (`WASD` + `Q/E` + `Shift` + Pointer Lock) e **Superfície** (campo aberto 360° com orientação astronômica real: `+Y` zênite, `−Z` Norte, `+X` Leste, `+Z` Sul, `−X` Oeste).
- **Catálogo Astronômico:** Mais de 5.000 estrelas (`stars.json` < 200 KB), 89 constelações, objetos de céu profundo (`deepSkyCatalog.ts`), Sol, Lua com fase real e planetas de Mercúrio a Netuno via `astronomy-engine`.
- **Rastreamento da ISS ao vivo:** Consulta educada (`>= 15s`, pausa automática em aba inativa) à API `wheretheiss.at`, com ângulos topocêntricos WGS-84 (elevação, azimute, distância real e marcador orbital/horizonte).
- **Asteroides Próximos (NASA/JPL CNEOS):** Painel dedicado lendo `public/data/asteroids.json` (atualizado diariamente pelo GitHub Actions, com propagação cinemática em tempo real, fallback offline amigável e sem expor `NASA_API_KEY` no front-end).
- **HUD NASA-Punk & Performance:** Tema **Escuro** e **Claro** (sem `backdrop-filter` e sem `ctx.shadowBlur`), renderização sob demanda (*dirty flag*), `devicePixelRatio` limitado a `1.5`, suporte multi-touch, atalhos de teclado (`V`, `R`, `C`, `G`, `L`, `N`, `X`, `H`, `F`, `T`, `Esc`), `manifest.webmanifest` e Service Worker com caminhos relativos (`./`).

## Arquitetura
```text
sky-radar/
├── .github/workflows/
│   ├── deploy.yml              # Build, testes e deploy no GitHub Pages
│   └── update-asteroids.yml    # Job diário com secrets.NASA_API_KEY
├── public/
│   ├── data/                   # stars.json, constellations.json, coastlines.json, asteroids.json
│   ├── icons/icon.svg
│   ├── textures/               # Texturas PBR <= 512px e manifest.json
│   ├── manifest.webmanifest
│   └── sw.js
├── scripts/
│   ├── fetch-asteroids.mjs     # Script de atualização diária do GitHub Actions
│   └── generate-textures.mjs   # Gerador de texturas locais <= 512px
├── src/
│   ├── astronomy/              # Lógica pura: skyMath, globeMath, flightMath, asteroidMath, satelliteMath, projection, deepSkyCatalog
│   ├── config/constants.ts
│   ├── platform/device.ts      # Adapter isolado de sensores/PWA/mobile
│   ├── renderer/               # Camada Three.js: globeRenderer, celestialMeshes, cockpitGeometry, proceduralTextures, texturePack
│   ├── services/spaceFeeds.ts
│   ├── ui/hud.ts
│   ├── style.css
│   └── main.ts
└── tests/                      # Testes unitários, integração, segurança e estresse
```

## Segurança e Privacidade (Compliance-by-Design)
- **Zero segredos no front-end:** Nenhuma chave da NASA ou variável `VITE_*` secreta é embutida no bundle.
- **Content Security Policy (CSP):** `dist/index.html` recebe CSP restrito no build (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `connect-src 'self' https://api.wheretheiss.at`).
- **Sem armazenamento/upload/rastreamento:** Nenhum endpoint de upload de arquivos, sem cookies e sem persistência de coordenadas GPS (geolocalização fica estritamente em memória local, com fallback para Teresina, PI `-5.09, -42.80`).
- **Renderização DOM segura:** Dados externos passam por sanitização estrita e são renderizados via `textContent` (sem `innerHTML` dinâmico).

## Comandos Locais
```bash
npm install
npm run dev      # Servidor local (http://localhost:5173/)
npm run test     # Testes unitários, segurança e estresse (Vitest)
npm run verify   # tsc --noEmit && vitest run && vite build
```

## Deploy no GitHub Pages e GitHub Actions
1. No repositório do GitHub, acesse **Settings → Secrets and variables → Actions** e crie o segredo `NASA_API_KEY` com sua chave da NASA Open Data.
2. Em **Settings → Pages**, selecione **Source: GitHub Actions**.
3. Ao enviar para `main`, o workflow [deploy.yml](.github/workflows/deploy.yml) roda `npm run verify` e publica automaticamente `dist/`.
4. O workflow [update-asteroids.yml](.github/workflows/update-asteroids.yml) atualiza `public/data/asteroids.json` 1x por dia (e pode ser acionado manualmente em *Actions*).

## Transformar em App Mobile (Android / iOS com Capacitor)
A camada [src/platform/device.ts](src/platform/device.ts) já isola sensores e ciclo de vida para empacotar `dist/` diretamente com Capacitor:
```bash
npm run build
npm install @capacitor/core @capacitor/cli
npx cap init "Sky Radar" com.skyradar.app --web-dir dist
npx cap add android
npx cap sync
npx cap open android
```

## Créditos e Licenças
- **Renderização 3D:** [`Three.js`](https://threejs.org/) (Licença MIT).
- **Cálculos astronômicos:** [`astronomy-engine`](https://github.com/cosinekitty/astronomy) (Licença MIT).
- **Catálogo estelar e constelações:** Baseado em dados públicos HYG / Yale Bright Star / d3-celestial (Licença CC BY-SA 4.0).
- **Contornos continentais:** [`Natural Earth`](https://www.naturalearthdata.com/) 110m Coastline (Domínio Público).
- **NASA Open Data:** Dados de asteroides próximos da Terra fornecidos pela NASA NeoWs API. Este é um projeto independente e **não** é afiliado ou endossado oficialmente pela NASA.
- **Telemetria ISS:** Dados orbitais públicos via `api.wheretheiss.at`.
