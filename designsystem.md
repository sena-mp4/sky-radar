# Sky Radar — Design System (ARC Raiders × NASA Mission Control × Papercraft)

> **Diretriz Visual:** Instrumentação tática fosca (**ARC Raiders cassette-futurism**) combinada com dossiês de campo em marfim arquivístico (**NASA Mission Control**) e um tema tátil em papel-cartão (**Papercraft**, inspirado em `xikhar/papercraft`). Chrome limpo ancorado nas bordas, mais de 84% do canvas WebGL livre, dock inferior **mobile-first** de 5 abas e escalonamento real de vidro por `data-quality`.

---

## 1. Princípios

1. **O Cosmos em Primeiro Plano:** Nenhum spam visual sobre o globo, Sistema Solar ou Via Láctea. Barra superior `<= 48px`, dock inferior compacto e controles de voo posicionados fora do centro da viewport.
2. **Contraste de Materiais (Obsidian Matte × Archival Ivory):**
   - **Instrumentos / Barras / Dock:** Obsidiana fosca translúcida (`#0B0D12` / `#131720`) conforme o nível gráfico.
   - **Dossiês de Campo / Sistema:** Papel técnico marfim arquivístico quente (`#F4EFE6` / `#EAE3D5`) com tinta escura de alto contraste.
3. **Qualidade Gráfica em Níveis (`data-quality`):**
   - `:root[data-quality='low']`: `backdrop-filter: none` (painéis sólidos opacos, custo zero de composição).
   - `:root[data-quality='medium']`: `backdrop-filter: blur(8px) saturate(1.1)` (vidro fosco equilibrado).
   - `:root[data-quality='high']`: `backdrop-filter: blur(14px) saturate(1.22)` (vidro translúcido nítido).
4. **Escala Espacial de 4px:** Espaçamentos e margens múltiplos de `4px` (`--space-1` a `--space-6`).
5. **Tipografia Funcional:** `Chakra Petch` para navegação e comandos; `JetBrains Mono` com `tabular-nums` para telemetria, relógios e coordenadas.
6. **Zero `ctx.shadowBlur` e Zero `style=""` inline em HTML:** Canvas 2D usa gradientes radiais simples; strings dinâmicas passam sempre por `textContent`.
7. **Acessibilidade & Resiliência:** Suporte a `@media (prefers-reduced-motion: reduce)`, `@media (forced-colors: active)`, foco visível, `aria-pressed` / `aria-selected` e zero overflow horizontal a `390px`.

---

## 2. Os 4 Temas (`data-theme`)

| Tema | Valor | Característica Principal |
| :--- | :--- | :--- |
| **ARC Dark** | `dark` (padrão) | Obsidiana fosca (`#0B0D12` / `#131720`), dossiês em marfim (`#F4EFE6`), CTAs em amarelo segurança (`#FFC400`) e faixa espectral ARC de 4 bandas (`#00B4D8`, `#2EC4B6`, `#FFC400`, `#E85A24`). |
| **Paper Light** | `light` | Estação diurna de alto contraste em papel técnico (`#F4EFE6` / `#EAE3D5`) com tinta obsidiana (`#12141A`) e acentos em laranja NASA (`#C94112`) e ciano escuro (`#007C99`). |
| **Red Night** | `night` | Visão noturna astronômica em vermelho escuro e âmbar suave para preservar a adaptação ao escuro em campo. |
| **Papercraft** | `papercraft` | Papel-cartão fosco marfim (`#F3EBDC` / `#E7DCC7`), bordas de recorte em sépia escuro (`#2B2118`, `1.5px`), sombras planas deslocadas, tintas cobalto (`#2C5E8A`), ocre (`#C88A2E`), terracota (`#B84A2D`) e verde sálvia (`#2A7A68`). Ao ativar, o estilo 3D também entra em modo fosco Papercraft (`uPapercraft`). |

---

## 3. Paleta do Tema Papercraft

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--ivory-bg` / `--surface-panel` | `#F3EBDC` | Superfície principal de papel-cartão |
| `--ivory-surface` / `--surface-module` | `#E7DCC7` | Camadas recortadas e faixas internas |
| `--border-strong` | `#2B2118` | Contornos de corte `1.5px` e tipografia principal |
| `--signal-cyan` | `#2C5E8A` | Cobalto (planetas, modo ativo, sensores) |
| `--signal-amber` | `#C88A2E` | Ocre (Sol, ações primárias, destaques) |
| `--signal-orange` | `#B84A2D` | Terracota (Norte, alertas PHA, aba ativa) |
| `--signal-green` | `#2A7A68` | Sálvia (ISS, status nominal ao vivo) |

---

## 4. Navegação & Modos

- **Desktop (`>= 1024px`):** Barra superior fixa (`<= 46px`) com 4 modos (`TERRA`, `SOLAR`, `GALÁXIA`, `CÉU 360°`) separados do botão dedicado `NAVE 3ªP`, dock flutuante central de 5 abas e trilho lateral esquerdo compacto.
- **Mobile (`< 1024px`):** Chip compacto cicla os 4 modos no topo; dock inferior de 5 abas (`EXPLORAR`, `CATÁLOGO`, `RADAR`, `TEMPO`, `SISTEMA`) respeita `env(safe-area-inset-bottom)` com alvos de toque confortáveis.
- **Overlay de Voo em 3ª Pessoa (`NAVE 3ªP`):** Faixa inferior central com leitura de velocidade, alternância `3ª PESSOA` / `CABINE`, botão `CANCELAR ROTA` quando o piloto automático está ativo e `SAIR DA NAVE`. Em telas de toque, exibe pad direcional compacto à esquerda e botões de impulso ▲/▼ à direita.

---

## 5. Escalonamento de Vidro por `data-quality`

| Perfil | `data-quality` | `backdrop-filter` | Aparência |
| :--- | :--- | :--- | :--- |
| **ECO** | `data-quality="low"` | `none` | Painéis sólidos/opacos (custo zero de composição) |
| **MED** | `data-quality="medium"` | `blur(8px) saturate(1.1)` | Vidro fosco equilibrado |
| **HIGH** | `data-quality="high"` | `blur(14px) saturate(1.22)` | Vidro translúcido nítido |
| **Papercraft** | `data-theme="papercraft"` | `none` | Cartão fosco com contorno `1.5px` e sombra plana |

---

## 6. Gaveta Sistema (6 Seções)

1. **Qualidade Gráfica (`ECO` / `MED` / `HIGH`)** + telemetria GPU ao vivo (`FPS`, `DPR`, `DRAWS`, `TRIS`).
2. **Tema & Estilo** (`ARC DARK`, `PAPER LIGHT`, `RED NIGHT`, `PAPERCRAFT`) + alternância explícita `Estilo 3D Papercraft`.
3. **Nave & Câmera** (`3ª Pessoa` / `Cabine`, `Resetar câmera`).
4. **Camadas** (Constelações, Grade, Rótulos, Asteroides NEOs, Órbitas solares, Marcos da Terra, Cabine de superfície, Efeitos espaciais).
5. **Observador** (geolocalização 100% local, cidades predefinidas e Lat/Lon manual).
6. **Seções recolhíveis (`<details>`):** **Atalhos de Teclado** e **Créditos & Licenças**.
