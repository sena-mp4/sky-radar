# Sky Radar — Design System (ARC Raiders Cassette-Futurism × NASA Mission Control)

> **Diretriz Visual:** Fusão de instrumentação tática fosca (**ARC Raiders cassette-futurism**) com painéis de missão e dossiês de campo arquivísticos (**NASA Mission Control**). Chrome em obsidiana fosca com acentos funcionais em 4 bandas cromáticas, dossiês de inspeção em marfim arquivístico quente, dock inferior **mobile-first** de 5 abas e escalonamento real de efeitos por nível gráfico (`data-quality`).

---

## 1. Princípios

1. **Zero Sci-Fi Genérico:** Sem roxo neon, gradientes arco-íris ou reflexos artificiais. Cada cor tem função operacional clara.
2. **Contraste de Materiais (Obsidian Chrome × Archival Ivory):**
   - **Instrumentos / Barras / Dock:** Obsidiana fosca (`#0B0D12` / `#131720`) com bordas sólidas de `1px`.
   - **Dossiês de Campo / Cartões de Alvo:** Papel técnico marfim arquivístico quente (`#F4EFE6` / `#EAE3D5`) com tinta escura de alto contraste para leitura confortável em campo e desktop.
3. **Qualidade Gráfica em Níveis (`data-quality`):**
   - `:root[data-quality='low']` **desliga completamente `backdrop-filter`** (`backdrop-filter: none`), mantendo painéis opacos rápidos.
   - `:root[data-quality='medium']` e `:root[data-quality='high']` habilitam vidro fosco controlado nos controles flutuantes sobre o canvas WebGL.
4. **Geometria Tática:** Cantos retos ou chanfrados a 45° (`clip-path`), bordas estruturais de `1px` sólido, `tabular-nums` em toda telemetria e divisórias ortogonais limpas.
5. **Centro Desobstruído:** Toda telemetria e navegação ficam ancoradas nas bordas (topo, laterais ou bottom dock/sheets) deixando o centro da viewport livre para o globo 3D, sistema solar ou abóbada celeste.
6. **Zero `ctx.shadowBlur` e Zero `style=""` inline:** Canvas 2D usa gradientes/círculos concêntricos simples; HUD aplica estilos exclusivamente via classes CSS e variáveis.

---

## 2. Paleta de Cores (Tokens CSS)

### 2.1 Obsidian Matte Chrome (Interface Tática)
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-void` | `#0B0D12` | Fundo espacial profundo e clear color base |
| `--surface-base` | `#0E1117` | Barras estruturais e dock inferior |
| `--surface-panel` | `#131720` | Painéis de comando, módulos táticos e menus |
| `--surface-module` | `#1A202C` | Células métricas, botões secundários e chips |
| `--surface-hover` | `#232B3B` | Estado hover/press de controles |

### 2.2 Warm Archival Ivory Field Dossiers (Cartões de Dossiê)
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--dossier-bg` | `#F4EFE6` | Fundo principal dos dossiês de alvo / fichas técnicas |
| `--dossier-surface` | `#EAE3D5` | Faixas de seção, tabelas de efemérides e badges internos |
| `--dossier-border` | `#C8BFA8` | Bordas de `1px` e divisórias arquivísticas |
| `--dossier-ink` | `#16191F` | Títulos e valores numéricos de alta legibilidade |
| `--dossier-muted` | `#5B5E65` | Metadados, unidades e notas de catálogo |

### 2.3 Faixa Espectral ARC de 4 Bandas (`.arc-stripe`)
Aplicada como assinatura de `3px`–`4px` no topo dos painéis de sistema, módulos ativos e cabeçalhos de dossiê:

| Banda | Hex | Proporção | Papel Funcional |
| :--- | :--- | :--- | :--- |
| **Cyan** | `#00B4D8` | `25%` | Sensores orbitais, telemetria, retículo interno |
| **Teal** | `#2EC4B6` | `25%` | Status nominal ao vivo (`AO VIVO`), ISS, bússola |
| **Safety Yellow** | `#FFC400` | `25%` | **CTAs primários**, modo simulação, destaques de ação |
| **NASA Orange** | `#E85A24` | `25%` | Cardeal Norte (`N`), PHA / alerta, Target Lock |

### 2.4 Bordas & Textos (Tema Escuro Padrão)
| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--border-subtle` | `#262E3D` | Divisores internos de `1px` |
| `--border-strong` | `#3D485C` | Molduras externas e estados em foco |
| `--text-primary` | `#F0ECE1` | Branco osso quente para títulos e valores |
| `--text-secondary` | `#A5ADBA` | Rótulos técnicos e unidades |
| `--text-muted` | `#6E7785` | Créditos, legendas e grades secundárias |

---

## 3. Os 3 Temas (`data-theme`)

1. **`dark` (Padrão):** Obsidian Matte Chrome (`#0B0D12` / `#131720`) + Warm Archival Ivory nos dossiês de alvo (`#F4EFE6` / `#EAE3D5`) + CTAs em Safety Yellow (`#FFC400`).
2. **`light` (`:root[data-theme='light']`):** Modo estação diurna/arquivística de alto contraste em tons de papel técnico (`#F4EFE6` / `#EAE3D5`) com tipografia obsidiana (`#16191F`) e acentos em Laranja NASA e Cyan escuro.
3. **`night` (`:root[data-theme='night']`):** Modo astronomia de campo (preservação de visão noturna), reduzindo drasticamente emissões de azul/verde e convertendo chrome, dossiês e acentos para tons de vermelho escuro e âmbar suave.

---

## 4. Tipografia Técnica

Carregada via Google Fonts (liberada na CSP para `https://fonts.googleapis.com` e `https://fonts.gstatic.com`) com fallbacks de sistema:

- **Display / Comandos (`--font-display`):** `'Chakra Petch', 'Segoe UI', system-ui, sans-serif` (pesos `500`, `600`, `700`), `uppercase` com letter-spacing entre `0.06em` e `0.12em`.
- **Telemetria / Coordenadas / Relógios (`--font-mono`):** `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` (pesos `400`, `500`, `600`, `700`), com `font-variant-numeric: tabular-nums`.

---

## 5. Escalonamento de Vidro por `data-quality`

| Perfil | `data-quality` | `backdrop-filter` | Aparência |
| :--- | :--- | :--- | :--- |
| **LOW** | `data-quality="low"` | `none` | Painéis sólidos/opacos (zero custo de composição) |
| **MEDIUM** | `data-quality="medium"` | `blur(8px) saturate(110%)` | Vidro fosco leve sobre o canvas WebGL |
| **HIGH** | `data-quality="high"` | `blur(14px) saturate(125%)` | Vidro translúcido nítido com bordas refinadas |

---

## 6. Arquitetura Mobile-First (5-Tab Thumb Dock)

No mobile (e como navegação rápida ancorada no rodapé em telas menores), a operação acontece pelo **Thumb Dock de 5 abas** respeitando `env(safe-area-inset-bottom)`:

1. **Explorar (View / Câmera):** alternância entre **Órbita**, **Sistema Solar** e **Superfície**, além de reset de câmera e bússola.
2. **Camadas (Layers):** constelações, grade equatorial/alt-az, rótulos, asteroides, ISS e objetos de céu profundo.
3. **Tempo (Timeline):** relógio ao vivo, deslocamento `ΔT`, atalhos de eventos (`Pôr do Sol`, `Noite Astronômica`, `Meia-Noite`, `Nascer do Sol`, `Lua Cheia`), passos `-1D/-1H/+1H/+1D`, slider e botão **AGORA** em Safety Yellow (`#FFC400`).
4. **Alvo (Dossiê):** ficha de campo em estilo **Warm Archival Ivory** com dados físicos, efemérides de 24h, curva de altitude e comandos de navegação/travamento.
5. **Sistema (Ajustes):** seletor de **Qualidade Gráfica (`LOW` / `MEDIUM` / `HIGH`)**, seletor de **Tema (`dark` / `light` / `night`)**, cidade/coordenadas do observador, geolocalização local e créditos legais.
