# AGENTS.md — Regras Invioláveis do Sky Radar

Este projeto é um planetário 2D 100% estático para **GitHub Pages**. Todas as alterações devem obedecer rigorosamente às 5 regras abaixo:

## 1. Performance para PC Fraco
- **Proibido `ctx.shadowBlur`** no Canvas 2D. Para brilho de estrelas, Sol, Lua ou planetas, usar círculos concêntricos simples com baixa opacidade.
- Travar `devicePixelRatio` em no máximo **`1.5`** (`Math.min(window.devicePixelRatio || 1, 1.5)`).
- Usar **renderização sob demanda (*dirty flag*)**: nunca recalcular ou redesenhar o céu a 60 FPS quando a tela estiver parada. Atualizar apenas ao arrastar/dar zoom, ao mover o controle de tempo, ao clicar/alternar opções ou a cada **2–5 segundos** no modo tempo real.
- Manter o catálogo estelar (`public/data/stars.json`) compacto: formato de array curto `[ra, dec, mag, bv, name?]`, magnitude `<= 6.0`, tamanho total **abaixo de 200 KB**.

## 2. Orientação Astronômica Real
- Projeção do céu visto de baixo para cima (zênite no centro, olhando para cima):
  - **Norte (0°)** no topo;
  - **Sul (180°)** embaixo;
  - **Leste (90°)** à **esquerda**;
  - **Oeste (270°)** à **direita**.
- Não espelhar como mapa terrestre.

## 3. Segurança e Zero Vazamento de Chaves
- **NUNCA** colocar `NASA_API_KEY` ou qualquer segredo no código do front-end nem em variáveis `VITE_*`.
- Dados da NASA NeoWs serão atualizados por GitHub Actions (1x por dia) lendo `${{ secrets.NASA_API_KEY }}` e gravando `public/data/asteroids.json` (com fallback amigável se ausente/vazio).
- A ISS será consultada de forma educada em `https://api.wheretheiss.at/v1/satellites/25544` com intervalo mínimo de 10–15 segundos e tratamento gracioso offline/erro.

## 4. Privacidade e Licenças (Compliance-by-Design)
- `navigator.geolocation` usada **estritamente em memória local no navegador**, nunca enviada a servidores, sem cookies e sem rastreamento.
- Se negada ou indisponível, usar fallback suave para **Teresina, PI (`-5.09, -42.80`)**, permitindo troca manual de cidade/coordenadas.
- Exibir créditos das fontes de dados (NASA Open Data com aviso de que não é projeto oficial da NASA, `astronomy-engine` MIT e catálogo estelar CC BY-SA 4.0) no `README.md` e em um rodapé discreto no app.

## 5. Arquitetura Limpa e Rede de Segurança (Debug)
- Separar lógica pura testável (`src/astronomy/` sem DOM/rede) da camada de renderização (`src/renderer/`), serviços externos (`src/services/`) e interface (`src/ui/`).
- Manter o script `npm run verify` no `package.json` rodando `tsc --noEmit && vitest run && vite build`.
- Rodar `npm run verify` ao final de toda etapa significativa.
- **Nunca** executar `git push` sem confirmação explícita do usuário.
