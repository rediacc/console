---
title: "Limites de recursos do repositório"
description: "Limite a memória, o CPU, a E/S de disco e o número de processos de um repositório, e dê-lhe um volume em RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: pt
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Limites de recursos do repositório

Um repositório não tem, por omissão, nenhum limite de memória, CPU ou E/S, pelo que um repositório ocupado pode tirar recursos ao anfitrião e a todos os outros repositórios nele. Um limite restringe o repositório como um todo: os seus contentores, o `up()` e o `down()` do seu Rediaccfile e o seu volume em RAM.

## Definir limites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opção | Significado |
|---|---|
| `--memory-max` | Limite de memória (`10G`). No limite, um dos contentores do repositório é terminado por falta de memória e nada fora do repositório o é |
| `--memory-high` | Ponto de estrangulamento abaixo do limite, acima do qual a memória é recuperada com mais força |
| `--cpu-max` | Limite de CPU em núcleos (`4`, `2.5`) ou em percentagem (`250%`) |
| `--io-max` | Limite de disco: qualquer subconjunto de `rbps=`, `wbps=` (bytes por segundo), `riops=`, `wiops=` (operações por segundo) |
| `--pids-max` | Limite de processos |
| `--ram-volume` | Tamanho do volume em RAM (ver abaixo) |
| `--clear-limits` | Remove todos os limites e o volume em RAM |
| `--force` | Permite um limite de memória abaixo da utilização atual do repositório |

- O valor `max` remove um único limite, por exemplo `--memory-max max` ou `--io-max wbps=max`.
- Uma alteração aplica-se ao repositório em execução sem reinício.
- Quando o limite é atingido, só o contentor que tem o maior processo é terminado. Os outros contentores e todos os outros repositórios continuam a funcionar.
- O `rdc machine status` mostra a utilização de memória face ao limite, as terminações por falta de memória e o volume em RAM, e nomeia todos os repositórios sem limite de memória.

## Quem pode alterar os limites

Os contentores, o Rediaccfile e as sessões de terminal do repositório não podem ler nem alterar os seus limites. Um agente de IA que altere os limites de um repositório grand precisa de `REDIACC_ALLOW_GRAND_REPO`, tal como para uma concessão de caminho. Um fork não precisa de nada.

Um fork herda os limites e o volume em RAM do original, pelo que um fork de um repositório com limites nunca corre sem limites.

## Volume em RAM

O `--ram-volume 8G` dá ao repositório um disco em RAM em `.ram` dentro da sua montagem. Os contentores ligam-se a um caminho dentro dele como a qualquer caminho do repositório, por exemplo `./.ram/data:/var/lib/data`.

As suas páginas contam para o limite de memória, pelo que o limite tem de ficar pelo menos 1 GB acima do tamanho do volume. O `--memory-max 10G --ram-volume 8G` é aceite, e o `--memory-max 8G --ram-volume 8G` é recusado.

| Evento | O que se perde |
|---|---|
| `repo down --unmount`, reinício planeado | O que o `down()` não guardar |
| Falha, corte de energia, reinício não planeado | Tudo desde o último `down()` |
| Backup ou fork | O volume não faz parte da imagem. O `up()` de um fork restaura a partir da última gravação do original |

Enquanto o volume está montado, o `up()` e o `down()` recebem `REDIACC_RAM_DIR`. O padrão: no `up()`, restaure os dados guardados para `$REDIACC_RAM_DIR` apenas quando `$REDIACC_RAM_DIR/.restored` não existir e crie depois esse marcador. No `down()`, pare os serviços e copie depois os dados para um diretório de gravação no repositório.

## Saída de rede dos forks

O `--egress <policy>` define o que um fork pode alcançar na rede: `none`, `registry`, `open` ou uma lista de anfitriões separada por vírgulas. O `--egress-shells bound|exempt` escolhe se as shells do terminal e do VS Code seguem essa política.

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Armazenamento e dimensionamento](/pt/docs/repositories-storage)
- [Serviços](/pt/docs/services)
