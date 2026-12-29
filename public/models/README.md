# Modelos 3D Locais (`public/models/`)

Esta pasta armazena os modelos 3D CAD compactos em formato `.glb` (glTF 2.0 binário) usados pelo **Sky Radar**, gerados localmente com a suíte **wrong-nebula / Sculta** (sem Blender) a partir dos scripts em `scripts/models/*.sculta`.

Todos os caminhos no manifesto são estritamente relativos (`./models/<nome>.glb`) para compatibilidade com `base: './'` no GitHub Pages e com a CSP estrita de produção.

## Modelos registrados (`manifest.json`)

| Chave | Arquivo | Script fonte | Descrição |
| --- | --- | --- | --- |
| `issStation` | `./models/iss-station.glb` | `scripts/models/iss-station.sculta` | Estação Espacial Internacional com pilha pressurizada, cúpula, nó radial, treliça principal, juntas SARJ, 8 painéis solares, radiadores térmicos e antena de comunicação. |
| `deepSpaceProbe` | `./models/deep-space-probe.glb` | `scripts/models/deep-space-probe.sculta` | Sonda de espaço profundo com barramento hexagonal em folha dourada MLI, antena parabólica HGA com tripé, duas asas solares, telescópio óptico, magnetômetro e propulsor iônico. |
| `observatoryDome` | `./models/observatory-dome.glb` | `scripts/models/observatory-dome.sculta` | Observatório astronômico com base chanfrada, tambor cilíndrico com pilastras, cúpula hemisférica com fenda aberta e arcos curvos, telescópio interno e radar de telemetria. |
| `explorerStarship` | `./models/explorer-starship.glb` | `scripts/models/explorer-starship.sculta` | Nave exploradora **Valkyrie-IX** em terceira pessoa com fuselagem escalonada (marfim cerâmico, titânio ardósia, faixas laranja NASA), canopy panorâmico, asas em delta com pods e luzes âmbar/ciano, estabilizadores duplos inclinados, antena dorsal e três propulsores iônicos. |

## Como regenerar os modelos

Com `sculta` instalado no `PATH` (ex.: `~/.local/bin`):

```powershell
sculta.exe eval --strict --scene --out public/models/iss-station.glb scripts/models/iss-station.sculta
sculta.exe eval --strict --scene --out public/models/deep-space-probe.glb scripts/models/deep-space-probe.sculta
sculta.exe eval --strict --scene --out public/models/observatory-dome.glb scripts/models/observatory-dome.sculta
sculta.exe eval --strict --scene --out public/models/explorer-starship.glb scripts/models/explorer-starship.sculta
```

## Convenção de eixos (`explorer-starship.glb` — Valkyrie-IX)

- **Fonte Sculta (Z-up):** nariz/frente em **`+Y`**, cauda/propulsores em **`-Y`**, topo dorsal em **`+Z`**, boreste em **`+X`**, bombordo em **`-X`**.
- **glTF 2.0 / Three.js (Y-up via `--scene`):** nariz/frente em **`-Z`**, cauda/propulsores em **`+Z`**, topo dorsal em **`+Y`**, boreste em **`+X`** (farol ciano), bombordo em **`-X`** (farol âmbar).
- Dimensões aproximadas no `.glb`: `4,56 m` (envergadura X) × `1,37 m` (altura Y) × `5,94 m` (comprimento Z, de `-3,31` a `+2,63`).

Para gerar prévias de verificação visual (4 vistas em PNG):

```powershell
sculta.exe render --scene --view quad --size 768 --aa --out preview-iss.png scripts/models/iss-station.sculta
```

## Requisitos de segurança e desempenho

- Caminhos estritamente relativos `./models/<nome-seguro>.glb`, sem `..`, esquemas externos ou URLs absolutas.
- Tamanho alvo abaixo de `400 KB` (limite estrito de teste: `< 500 KB` cada) e cabeçalho glTF 2.0 binário válido (`glTF`).
- Malhas estáticas com materiais PBR compactos embutidos e reutilização via instâncias (`inst()`).
- Sempre contar com fallback procedural em `src/renderer/spacecraftModels.ts` para uso offline ou erro de carregamento.
- Chamar `ModelPackManager.dispose()` ao desmontar a cena para liberar geometrias, materiais e texturas.
