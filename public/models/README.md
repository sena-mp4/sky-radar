# Modelos 3D Locais (`public/models/`)

Esta pasta armazena modelos 3D opcionais e compactos em formato `.glb` (glTF binário) para futuras expansões do **Sky Radar**, mantendo a arquitetura 100% estática para GitHub Pages e otimizada para PCs modestos.

## Como registrar um modelo `.glb`
1. Coloque o arquivo `.glb` em `public/models/` (preferencialmente geometria *low-poly* limpa e sem texturas gigantes embutidas).
2. Registre a entrada no manifesto [manifest.json](./manifest.json) utilizando caminhos relativos compatíveis com `base: './'` no GitHub Pages:
   ```json
   {
     "version": 1,
     "models": {
       "shuttleProbe": {
         "url": "./models/shuttle-probe.glb",
         "material": "cockpitHull"
       }
     }
   }
   ```

## Pareamento com Texturas PBR (`./textures/*.png`)
Para economizar memória de GPU e evitar assets pesados, os modelos `.glb` podem ser pareados em tempo de execução no Three.js com os mapas PBR 512×512 pré-gerados localmente em `public/textures/` (descritos em [../textures/manifest.json](../textures/manifest.json)):

- `asteroidSilicate` → `./textures/asteroid-silicate.png` (`map`), `./textures/asteroid-silicate-normal.png` (`normalMap`), `./textures/asteroid-silicate-roughness.png` (`roughnessMap`)
- `asteroidMetallic` → `./textures/asteroid-metallic.png`, `./textures/asteroid-metallic-normal.png`, `./textures/asteroid-metallic-roughness.png`
- `asteroidCarbon` → `./textures/asteroid-carbon.png`, `./textures/asteroid-carbon-normal.png`, `./textures/asteroid-carbon-roughness.png`
- `cockpitHull` → `./textures/cockpit-hull.png`, `./textures/cockpit-hull-normal.png`, `./textures/cockpit-hull-roughness.png`
- `ceramicPanel` → `./textures/ceramic-panel.png`, `./textures/ceramic-panel-normal.png`, `./textures/ceramic-panel-roughness.png`

Ao atualizar ou regenerar as texturas locais, execute:
```bash
npm run generate-textures
```

## Diretrizes de Performance
- Manter malhas leves (*low-poly*), sem sombras dinâmicas (`shadowMap.enabled = false`) e sem pós-processamento.
- Reutilizar as texturas `<= 512 px` de `./textures/*.png` em vez de embutir mapas 2K/4K dentro do `.glb`.
- Sempre chamar `.dispose()` em geometrias, materiais e texturas ao descartar cenas.
