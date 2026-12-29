# Sky Radar — Planetário & Observatório Espacial 3D

Sky Radar é um planetário e observatório espacial **100% estático e mobile-first**, construído com Three.js, TypeScript, Vite e `astronomy-engine`. Roda inteiramente no navegador e é publicado diretamente no GitHub Pages: [sena-mp4.github.io/sky-radar](https://sena-mp4.github.io/sky-radar/).

## Modos e Recursos

- **Quatro modos de visualização:**
  - **Terra (`1` — Órbita):** globo terrestre 3D com texturas NASA Visible Earth (Blue Marble, luzes noturnas Black Marble, normal/specular e nuvens), terminador solar, 28 marcos globais estilo mapa terrestre (`src/astronomy/earthLandmarks.ts`), linha orbital inclinada da ISS e asteroides próximos.
  - **Sistema Solar (`2`):** visão heliocêntrica com texturas reais dos planetas, luas principais, sombras nos anéis de Saturno e plasma solar em `HIGH`.
  - **Via Láctea Viva (`3`):** galáxia espiral barrada com 4 braços logarítmicos, rotação diferencial em GPU, nuvens de nebulosa, Sagittarius A*, galáxias satélites (Nuvens de Magalhães e Andrômeda M31) e 14 marcos clicáveis (`src/astronomy/galaxyMath.ts`), incluindo mergulho direto do Sol para o Sistema Solar.
  - **Céu 360° (`4` — Superfície):** abóbada celeste alinhada ao horizonte real (`+Y` zênite, `−Z` Norte, `+X` Leste, `+Z` Sul, `−X` Oeste), 5.044 estrelas, 89 constelações, objetos Messier/NGC e orientação opcional por bússola.
- **Nave Valkyrie-IX em 3ª Pessoa (`B`):** modelo CAD `.glb` produzido com `wrong-nebula` / Sculta (com fallback procedural em `src/renderer/spacecraftModels.ts`), câmera de perseguição em mola, inclinação lateral em curvas, piloto automático até alvos selecionados, alternância entre **3ª Pessoa** e **Cabine**, além de pad de direção e impulso para toque no celular.
- **Quatro temas visuais (`T`):** `ARC DARK`, `PAPER LIGHT`, `RED NIGHT` (visão noturna astronômica) e `PAPERCRAFT` (papel-cartão fosco marfim `#F3EBDC` com contornos sépia `#2B2118` e tintas cobalto/ocre/terracota, inspirado em `xikhar/papercraft`, acompanhado por sombreamento 3D fosco opcional).
- **ISS ao vivo e asteroides reais:** consulta `api.wheretheiss.at` em intervalos de no mínimo 15 s (pausada em segundo plano) e lê `public/data/asteroids.json` atualizado diariamente via GitHub Actions (NASA NeoWs com fallback JPL CAD sem chave).
- **Omnisearch de Catálogo (`/`):** filtra planetas, marcos da Via Láctea, marcos da Terra, asteroides NEOs/PHA, objetos de céu profundo, estrelas e naves.
- **PWA offline:** caminhos relativos `./`, `manifest.webmanifest` e service worker (`public/sw.js`).

## Níveis de Qualidade Gráfica (`Q`)

Alternáveis no painel **Sistema** (`data-quality="low" | "medium" | "high"`):

| Perfil | Renderização e DPR | Estrelas da Galáxia | Recursos Visuais | Vidro CSS (`backdrop-filter`) |
| :--- | :--- | :--- | :--- | :--- |
| **ECO (`low`)** | Sob demanda (0 FPS ocioso), `antialias: false`, `maxDpr <= 1.25` | 4.500 | Shaders simples, sem nuvens/efeitos DOM extras | Desligado (`none`) |
| **MED (`medium`)** | Até 30 FPS animado, `antialias: true`, `maxDpr <= 1.5` | 18.000 | Nuvens, luzes noturnas, normal maps e trilhas de velocidade | Fosco leve (`blur(8px)`) |
| **HIGH (`high`)** | Até 60 FPS suave, `antialias: true`, `maxDpr <= 2.0` | 42.000 | Plasma solar, sombras de anéis, cintilação estelar e tone mapping | Translúcido (`blur(14px)`) |

`ctx.shadowBlur` não é utilizado em nenhum Canvas 2D.

## Atalhos de Teclado

| Tecla | Ação |
| :--- | :--- |
| `1` / `2` / `3` / `4` | Terra / Sistema Solar / Via Láctea / Céu 360° |
| `V` | Ciclar entre os 4 modos |
| `B` | Ativar/desativar nave Valkyrie-IX (3ª pessoa) |
| `/` | Abrir busca no catálogo |
| `Space` | Play / Pause no controle temporal |
| `Q` | Alternar qualidade gráfica (`ECO` / `MED` / `HIGH`) |
| `T` | Alternar tema visual |
| `F` | Voar / aproximar do alvo selecionado |
| `R` | Resetar câmera |
| `C` / `G` / `L` / `N` | Constelações / Grade / Rótulos / Asteroides |
| `Esc` | Fechar gaveta, cancelar piloto automático ou soltar mira |

## Pipeline 3D (`wrong-nebula` / Sculta)

Os modelos `.glb` em `public/models/` (ISS, sonda espacial, observatório e nave `explorer-starship.glb` Valkyrie-IX) são gerados localmente a partir dos scripts em `scripts/models/`, registrados em `public/models/manifest.json` com caminhos relativos `./models/*.glb` e respaldados por geometria procedural em `src/renderer/spacecraftModels.ts` para uso offline.

## Segurança e Privacidade

- **Sem chaves no front-end:** `NASA_API_KEY` nunca vai para `src/` ou variáveis `VITE_*`. É usada apenas em `.github/workflows/update-asteroids.yml` via `${{ secrets.NASA_API_KEY }}`.
- **CSP estrita:** `vite.config.ts` injeta `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'` e `connect-src 'self' https://api.wheretheiss.at`.
- **Privacidade local:** sem cookies, `localStorage`, `sessionStorage` ou rastreamento. Geolocalização e bússola permanecem em memória local, com fallback para Teresina, PI (`-5.09, -42.80`).
- **Renderização segura:** dados dinâmicos são inseridos via `textContent`, sem `eval` nem `document.write`.

## Desenvolvimento Local

```bash
npm install
npm run dev      # Servidor local (http://localhost:5173/)
npm run test     # Testes Vitest (astronomia, segurança, ativos)
npm run verify   # tsc --noEmit && vitest run && vite build
```

## Publicação no GitHub Pages

1. Em **Settings > Secrets and variables > Actions**, adicione `NASA_API_KEY` (opcional; na ausência, `scripts/fetch-asteroids.mjs` usa o fallback NASA/JPL CAD sem chave).
2. Em **Settings > Pages**, defina **Source** como **GitHub Actions**.
3. Pushes na branch `main` executam [deploy.yml](.github/workflows/deploy.yml) e publicam `dist/`.
4. [update-asteroids.yml](.github/workflows/update-asteroids.yml) atualiza `public/data/asteroids.json` diariamente.

## Créditos e Licenças

- **Texturas da Terra:** NASA Visible Earth — Blue Marble & Black Marble (Domínio Público), empacotadas via exemplos do Three.js (MIT)
- **Texturas de Planetas, Sol e Via Láctea:** [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0)
- **Renderização 3D:** [Three.js](https://threejs.org/) (MIT License)
- **Skills e Referências 3D:** [CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills) (MIT License)
- **Inspiração do Tema e Estilo Papercraft:** [xikhar/papercraft](https://github.com/xikhar/papercraft) (MIT License)
- **Motor Astronômico:** [astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT License)
- **Catálogos Estelares e Constelações:** derivados dos conjuntos HYG, Yale Bright Star e d3-celestial (CC BY-SA 4.0)
- **Linhas de Costa:** [Natural Earth](https://www.naturalearthdata.com/) 110m Coastline (Domínio Público)
- **Dados de Asteroides:** NASA NeoWs e JPL CNEOS CAD API. Sky Radar é um projeto independente e não possui afiliação ou endosso da NASA.
- **Telemetria da ISS:** API pública `api.wheretheiss.at`
- **Pipeline CAD 3D:** `wrong-nebula` (Sculta, Clipen, Hullyeah, BoneDry, Jolteon, Planner)
