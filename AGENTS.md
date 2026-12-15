# AGENTS.md — Regras Invioláveis do Sky Radar

Este projeto é um planetário 100% estático para **GitHub Pages**, renderizado em **3D leve** (observador em campo aberto) com Three.js. Todas as alterações devem obedecer rigorosamente às 6 regras abaixo:

## 1. Performance para PC Fraco
- **Proibido `ctx.shadowBlur`** em qualquer Canvas 2D (HUD, rótulos, texturas). Para brilho, usar círculos concêntricos simples com baixa opacidade.
- Travar `devicePixelRatio` em no máximo **`1.5`** (`renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))`).
- Usar **renderização sob demanda (*dirty flag*)**: nunca recalcular ou redesenhar o céu a 60 FPS quando a tela estiver parada. Atualizar apenas ao arrastar/dar zoom, ao mover o controle de tempo, ao clicar/alternar opções ou a cada **2–5 segundos** no modo tempo real.
- Manter o catálogo estelar (`public/data/stars.json`) compacto: formato de array curto `[ra, dec, mag, bv, name?]`, magnitude `<= 6.0`, tamanho total **abaixo de 200 KB**.

## 2. Three.js Somente em Modo Leve
- Three.js é a **única** biblioteca 3D permitida, importada por módulos (tree-shaking). Proibido carregar engines extras, modelos GLTF/FBX pesados ou HDRIs.
- `WebGLRenderer` com `antialias: false`, `powerPreference: 'low-power'` e **sombras desligadas** (`shadowMap.enabled = false`).
- **Proibido pós-processamento** (`EffectComposer`, bloom, SSAO, etc.) e luzes dinâmicas caras. Usar materiais `MeshBasicMaterial`/`PointsMaterial`/`SpriteMaterial` (sem iluminação); no máximo uma `AmbientLight` se for indispensável.
- Estrelas desenhadas em **um único `THREE.Points`** (uma draw call), com tamanho/cor por atributo de vértice. Brilho via textura radial pequena gerada em Canvas (sem `shadowBlur`).
- Cenário de campo aberto **low-poly**: chão/horizonte simples (plano ou anel), geometrias com poucos segmentos, texturas `<= 512 px`, sem neblina volumétrica.
- A regra de *dirty flag* vale para o 3D: **sem `requestAnimationFrame` contínuo**. Chamar `renderer.render()` apenas quando algo mudar (arrastar câmera, zoom, controle de tempo, opções, tick de 2–5 s no tempo real).
- Liberar recursos ao trocar de cena (`geometry.dispose()`, `material.dispose()`, `texture.dispose()`). Se WebGL não estiver disponível, mostrar aviso amigável.

## 3. Orientação Astronômica Real
- Observador no centro da cena, com o céu como uma esfera ao redor. Convenção fixa de eixos: **+Y = zênite**, **−Z = Norte**, **+X = Leste**, **+Z = Sul**, **−X = Oeste**.
- Azimute medido a partir do Norte no sentido **N → L → S → O** (0°, 90°, 180°, 270°). De frente para o Norte, o **Leste fica à direita**; olhando para o zênite (de baixo para cima), o **Leste fica à esquerda** e o Oeste à direita.
- Pontos cardeais (N, L, S, O) marcados no horizonte. Objetos com altitude `< 0` ficam abaixo do chão (ocultos ou esmaecidos).
- Não espelhar como mapa terrestre. A conversão alt/az → vetor 3D deve ser uma função pura testada.

## 4. Segurança e Zero Vazamento de Chaves
- **NUNCA** colocar `NASA_API_KEY` ou qualquer segredo no código do front-end nem em variáveis `VITE_*`.
- Dados da NASA NeoWs serão atualizados por GitHub Actions (1x por dia) lendo `${{ secrets.NASA_API_KEY }}` e gravando `public/data/asteroids.json` (com fallback amigável se ausente/vazio).
- A ISS será consultada de forma educada em `https://api.wheretheiss.at/v1/satellites/25544` com intervalo mínimo de 10–15 segundos e tratamento gracioso offline/erro.

## 5. Privacidade e Licenças (Compliance-by-Design)
- `navigator.geolocation` usada **estritamente em memória local no navegador**, nunca enviada a servidores, sem cookies e sem rastreamento.
- Se negada ou indisponível, usar fallback suave para **Teresina, PI (`-5.09, -42.80`)**, permitindo troca manual de cidade/coordenadas.
- Exibir créditos das fontes de dados (NASA Open Data com aviso de que não é projeto oficial da NASA, `astronomy-engine` MIT, Three.js MIT e catálogo estelar CC BY-SA 4.0) no `README.md` e em um rodapé discreto no app.

## 6. Arquitetura Limpa e Rede de Segurança (Debug)
- Separar lógica pura testável (`src/astronomy/` sem DOM/rede/Three.js) da camada de renderização (`src/renderer/`, único lugar que importa Three.js), serviços externos (`src/services/`) e interface (`src/ui/`).
- **Intocáveis na migração 3D:** `src/astronomy/`, `public/data/stars.json` e `tests/` existentes. Só podem receber acréscimos (novas funções/testes), nunca alterações que quebrem o comportamento atual.
- Manter o script `npm run verify` no `package.json` rodando `tsc --noEmit && vitest run && vite build`.
- Rodar `npm run verify` ao final de toda etapa significativa.
- **Nunca** executar `git push` sem confirmação explícita do usuário.
