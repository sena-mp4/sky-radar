# AGENTS.md — Regras do Sky Radar

Este projeto é um planetário e observatório espacial **100% estático para GitHub Pages**, construído **mobile-first** com Three.js e gráficos escaláveis em 3 níveis (**LOW / MEDIUM / HIGH**). Todas as alterações devem obedecer às 6 regras abaixo:

## 1. Mobile-First & Qualidade Gráfica em Níveis (`LOW` / `MEDIUM` / `HIGH`)
- A interface é projetada **mobile-first** com controles confortáveis para toque (dock inferior de 5 abas, safe-area insets, gestos multi-touch e orientação opcional por bússola) e expandida com densidade de missão para desktop.
- Todo efeito gráfico caro é controlado pelo perfil ativo (`data-quality="low" | "medium" | "high"` em `src/config/graphicsQuality.ts`):
  - **LOW:** renderização sob demanda (*dirty flag*, 0 FPS ocioso), `antialias: false`, `maxDpr <= 1.25`, texturas menores (Terra 512 px / planetas 256 px), `backdrop-filter: none` obrigatório no CSS, shaders simplificados.
  - **MEDIUM (padrão equilibrado):** `maxDpr <= 1.5`, alvo até 30 FPS quando animado, texturas médias (Terra 1024 px / planetas 512 px), nuvens e luzes noturnas habilitadas, vidro fosco sutil nos painéis.
  - **HIGH:** `antialias: true`, `maxDpr <= 2.0`, alvo até 60 FPS suave, texturas ricas (Terra 2048 px / planetas 1024 px), shaders completos (plasma solar, corona, sombras de anéis de Saturno, cintilação estelar), vidro translúcido refinado.
- **Proibido `ctx.shadowBlur`** em qualquer Canvas 2D (HUD, texturas procedurais, overlays). Para brilho em 2D, usar gradientes radiais ou círculos concêntricos.
- Manter o catálogo estelar (`public/data/stars.json`) compacto: array curto `[ra, dec, mag, bv, name?]`, magnitude `<= 6.0`, tamanho total **abaixo de 200 KB**.

## 2. Three.js & Pipeline 3D Sculta / Wrong-Nebula
- Three.js é a engine WebGL do front-end (importada por módulos com tree-shaking e chunk splitting no Vite/Rolldown). Shaders GLSL customizados (`ShaderMaterial`) são permitidos conforme o nível gráfico ativo.
- Modelos 3D CAD (ISS, sonda espacial, observatório) são produzidos localmente pela suíte **wrong-nebula** (`Sculta` → `.glb`, opcionalmente verificados/condicionados por `Hullyeah` / `Planner`) e salvos em `public/models/` com manifesto `public/models/manifest.json`.
- Todos os arquivos `.glb` devem usar **caminhos estritamente relativos `./models/<nome>.glb`**, ser compactos (< 500 KB cada), ter magic glTF 2.0 válido (`glTF`) e contar com **fallback procedural** em `src/renderer/spacecraftModels.ts` para uso offline ou erro de carregamento.
- Estrelas permanecem desenhadas de forma eficiente via `THREE.Points` com atributos por vértice e textura radial gerada em Canvas (sem `shadowBlur`).
- Sempre liberar recursos ao trocar/desmontar cenas (`geometry.dispose()`, `material.dispose()`, `texture.dispose()`). Se WebGL não estiver disponível, exibir aviso amigável.

## 3. Orientação Astronômica Real
- Observador no centro da cena no modo Superfície, com o céu como esfera ao redor. Convenção fixa de eixos: **+Y = zênite**, **−Z = Norte**, **+X = Leste**, **+Z = Sul**, **−X = Oeste**.
- Azimute medido a partir do Norte no sentido **N → L → S → O** (0°, 90°, 180°, 270°). De frente para o Norte, o **Leste fica à direita**; olhando para o zênite (de baixo para cima), o **Leste fica à esquerda** e o Oeste à direita.
- Pontos cardeais (N, L, S, O) marcados no horizonte. Objetos com altitude `< 0` ficam abaixo do chão (ocultos ou esmaecidos).
- Não espelhar como mapa terrestre. A conversão alt/az → vetor 3D deve permanecer uma função pura testada.

## 4. Segurança e Zero Vazamento de Chaves
- **NUNCA** colocar `NASA_API_KEY` ou qualquer segredo no código do front-end nem em variáveis `VITE_*`.
- Dados da NASA NeoWs são atualizados por GitHub Actions (1x por dia) lendo `${{ secrets.NASA_API_KEY }}` e gravando `public/data/asteroids.json` (com fallback JPL CAD sem chave e fallback gracioso se ausente/vazio).
- A ISS é consultada em `https://api.wheretheiss.at/v1/satellites/25544` com intervalo mínimo de 10–15 segundos e tratamento gracioso offline/erro.
- Manter CSP estrita em produção (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `connect-src 'self' https://api.wheretheiss.at`) e nunca usar `eval`, `new Function`, `document.write` ou `innerHTML` com dados externos.

## 5. Privacidade e Licenças (Compliance-by-Design)
- `navigator.geolocation` e sensores de orientação são usados **estritamente em memória local no navegador**, nunca enviados a servidores, sem cookies, sem `localStorage`/`sessionStorage` e sem rastreamento.
- Se negada ou indisponível, usar fallback suave para **Teresina, PI (`-5.09, -42.80`)**, permitindo troca manual de cidade/coordenadas.
- Exibir créditos das fontes de dados (NASA Open Data com aviso de projeto independente, `astronomy-engine` MIT, Three.js MIT, catálogo estelar CC BY-SA 4.0, Natural Earth Public Domain e suíte `wrong-nebula`) no `README.md` e em rodapé discreto no app.

## 6. Arquitetura Limpa e Rede de Segurança (Debug)
- Separar lógica pura testável (`src/astronomy/` sem DOM/rede/Three.js) da camada de renderização (`src/renderer/`, único lugar que importa Three.js), serviços externos (`src/services/`), plataforma/sensores (`src/platform/`), interface (`src/ui/`) e configuração (`src/config/`).
- Preservar contratos e testes existentes ao estender módulos (mudanças aditivas sempre que possível).
- Manter o script `npm run verify` no `package.json` rodando `tsc --noEmit && vitest run && vite build`.
- Rodar `npm run verify` ao final de toda etapa significativa.
- **Nunca** executar `git push` sem confirmação explícita do usuário.
