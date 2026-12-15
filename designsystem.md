# Sky Radar — Design System (NASA-Punk Aerospace HUD)

> **Diretriz Visual (Etapa 2):** Estética **NASA-Punk** tática inspirada em *Starfield* (Constellation / Frontier aerospace instrumentation) e *ARC Raiders* (painéis grafite foscos, marcação funcional em 3 faixas cromáticas, tipografia técnico-militar e cantos chanfrados a 45°), mantendo o **centro da viewport totalmente livre** para o espaço profundo e o globo/céu 3D.

---

## 1. Princípios Invioláveis

1. **Zero Sci-Fi Genérico:** Proibido roxo, azul neon borrado, gradientes arco-íris, reflexos brilhantes ou cores neon aleatórias.
2. **Zero Blur / Vidro Embaçado:** Proibido `backdrop-filter` ou `blur()` em qualquer camada sobre o Canvas WebGL — otimizado para PCs modestos (renderização fosca de alto contraste).
3. **Zero Bibliotecas Pesadas de CSS:** CSS puro com tokens custom properties (`:root`) e seletores leves.
4. **Geometria Tática & Bordas Finas:** Cantos retos ou chanfrados a 45° (`clip-path`), bordas estruturais de `1px` sólido e divisórias ortogonais sem pílulas arredondadas (`999px`).
5. **Ancoragem Perimetral:** Toda a telemetria e controles ficam ancorados nas bordas superior, inferior e laterais externas; o centro permanece desobstruído para o globo 3D e abóbada celeste.
6. **Hardware & Canvas Light:** `MAX_DPR <= 1.5`, renderização 3D sob demanda (*dirty flag*), proibido `ctx.shadowBlur` em Canvas 2D.

---

## 2. Paleta de Cores (Tokens CSS)

### 2.1 Espaço & Superfícies Grafite Foscas
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-void` | `#07090D` | Fundo espacial profundo (Canvas WebGL clear color) |
| `--surface-base` | `#0E1115` | Base grafite fosco de instrumentos e barras |
| `--surface-panel` | `rgba(16, 20, 26, 0.94)` | Painéis ancorados, drawers e cartões de telemetria (sem blur) |
| `--surface-module` | `#181E27` | Células métricas, botões secundários e blocos internos |
| `--surface-hover` | `#212834` | Estado hover de controles interativos |

### 2.2 Bordas Estruturais (1px)
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--border-subtle` | `#262E39` | Contornos de 1px de blocos e divisores internos |
| `--border-strong` | `#3C4756` | Molduras externas, brackets de cabine e controles em foco |
| `--border-active` | `#E85A24` | Alvo travado, modo ativo e destaque primário |

### 2.3 Tipografia & Branco Osso
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--text-primary` | `#EAE6DC` | Branco osso quente — títulos, valores principais e cardeais |
| `--text-secondary` | `#A2A9B0` | Rótulos técnicos, unidades e botões inativos |
| `--text-muted` | `#6C747E` | Micro-metadados, grades secundárias e créditos |

### 2.4 Faixa de Sinalização ARC Raiders & NASA Orange
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--signal-cyan` | `#1FC8D4` | Faixa 1 (telemetria de sensores, retículo interno, marcadores orbitais) |
| `--signal-amber` | `#E8B024` | Faixa 2 (asteroides nominais, alertas moderados, modo simulação) |
| `--signal-orange` | `#E85A24` | Faixa 3 / **NASA International Orange** (ação primária, North, PHA, Target Lock) |
| `--signal-green` | `#2ECC8F` | Status nominal ao vivo (`AO VIVO`), telemetria ISS |

#### Faixa Tríplice de Sinalização (`.arc-stripe`)
Aplicada no topo do módulo identificador (canto superior esquerdo), na barra de modo ativo e nos cabeçalhos dos painéis táticos:
- Altura fixa: `3px` contínuos segmentados em `40% Ciano (#1FC8D4)` · `30% Âmbar (#E8B024)` · `30% Laranja NASA (#E85A24)`.

---

## 3. Tipografia Técnica (Google Fonts)

Carregamento estático via Google Fonts com fallback de sistema e `font-variant-numeric: tabular-nums` obrigatório para toda telemetria:

- **Display / Títulos / Comandos (`--font-display`):** `'Chakra Petch', 'Segoe UI', system-ui, sans-serif` (pesos `500`, `600`, `700`), sempre em `uppercase` com tracking técnico (`0.06em` a `0.12em`).
- **Telemetria / Coordenadas / Relógios (`--font-mono`):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (pesos `400`, `500`, `600`, `700`), com `font-variant-numeric: tabular-nums`.

---

## 4. Geometria Chanfrada & Micro-Componentes

- **Chanfros 45° (`.chamfer-panel`, `.chamfer-btn`):** Corte de `8px` ou `10px` via `clip-path: polygon(...)` com contorno técnico de `1px` (implementado por camada externa `--border-strong` + conteúdo interno `--surface-panel` ou borda reta `1px` com cantoneiras SVG/CSS, evitando artefatos de antialiasing pesado).
- **Retículo Técnico SVG (`#target-reticle`):**
  - 4 cantoneiras chanfradas externas em `#E85A24` (ou `#2ECC8F` para ISS).
  - Anel interno segmentado de `1px` em `#1FC8D4` mantendo o núcleo livre para ver o astro.
  - Rótulo lateral em `JetBrains Mono` (`TRK // NOME` + `ALT / AZ`).
- **Slider Temporal Graduado:** Trilho metálico fino com régua de graduação (`-12H`, `-6H`, `0`, `+6H`, `+12H`), marcações verticais (`1px`) e cursor retangular chanfrado em Laranja NASA.

---

## 5. Arquitetura Espacial da Tela (Ancoragem nas Bordas)

1. **Topo Esquerdo — Identificador do Sistema & Observador:**
   - Faixa ARC Raiders no topo.
   - Emblema radar + `SKY RADAR` + código `SYS-02` + relógio em tempo real (`JetBrains Mono`) + indicador `AO VIVO` / `SIM`.
   - Gatilho compacto de cidade e coordenadas geodésicas (`LAT / LON`).
2. **Topo Centro — Fita de Voo / Atitude (Compacta):**
   - No modo **Órbita:** `ORB-DECK` · coordenadas sub-satélite da câmera · altitude orbital em km · status de travamento (`TRK: STBY` / `TRK: LOCKED`).
   - No modo **Superfície:** `OBS-GND` · rumo/azimute atual + cardeal · elevação · FOV.
3. **Topo Direito — Seletor de Modo & Camadas Táticas:**
   - Seletor proeminente de modo entre **`ÓRBITA`** e **`SUPERFÍCIE`** com indicador ativo em faixa laranja/ciano.
   - Botões táticos integrados: **`CONSTELAÇÕES`**, **`GRADE`**, **`NOMES`**, **`ASTEROIDES`** (com contador), **`ISS`** (com LED de status) e **`RESET`**.
4. **Lateral Esquerda — Cartão Compacto do Alvo & Computador de Nave (Modo Órbita):**
   - Ao selecionar planeta, estrela, Lua, Sol, ISS ou asteroide, exibe card compacto lateral ancorado à esquerda com telemetria em `JetBrains Mono`.
   - No modo **Órbita**, assume o formato **`NAV-COMP // TARGET LOCK`** da interface de nave da NASA, incluindo tempo-luz estimado e comandos diretos de navegação (`VER NA SUPERFÍCIE`, `ALINHAR ÓRBITA`).
5. **Moldura de Nave (Exclusiva do Modo Órbita):**
   - Cantoneiras perimetrais de cúpula orbital, escalas verticais de pitch nas extremidades laterais (desktop) e faixa inferior discreta de barramento da nave (`SYS: NOMINAL · PROP: STBY · NEO: TRK`), mantendo o globo 3D inteiramente visível no centro.
6. **Rodapé — Barra Tática de Controle Temporal:**
   - Status `[●] TEMPO REAL` / `[◆] SIMULAÇÃO`, deslocamento `ΔT`, relógio completo, botão **`AGORA`** proeminente, botões de passo (`-1D`, `-1H`, `+1H`, `+1D`), slider graduado e linha discreta de créditos legais.

---

## 6. Mapeamento 3D & Asteroides em Tempo Real

- **Asteroides em Tempo Real:** O módulo puro `src/astronomy/asteroidMath.ts` calcula continuamente a posição orbital e topocêntrica determinística dos NEOs carregados de `public/data/asteroids.json` em função do relógio atual (ou slider de tempo), exibindo marcadores low-poly em Laranja NASA (PHA) e Âmbar (NEO nominal) + arcos de trajetória em um único `LineSegments` no modo Órbita e alvos clicáveis no céu no modo Superfície.
- **Paleta 3D Harmonizada:** Terra em grafite marinho escuro com terminador solar e borda Fresnel ciano (`#1FC8D4`), costas em `#22C3C8`, horizonte em `#1FC8D4` e cardeal Norte (`N`) em Laranja NASA (`#E85A24`).
