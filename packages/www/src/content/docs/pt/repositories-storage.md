---
title: "Armazenamento e dimensionamento do repositório"
description: "Redimensione um repositório, devolva ao pool o espaço libertado com o trim e deixe a máquina aumentar e fazer trim dos repositórios automaticamente."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: pt
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Armazenamento e dimensionamento do repositório

O tamanho de um repositório é um máximo, não uma alocação: o repositório só usa espaço do datastore para os dados efetivamente escritos. Três ferramentas o gerem: o redimensionamento para o máximo, o trim para devolver ao pool os blocos libertados e uma política de tamanho que faz ambos automaticamente.

## Redimensionar

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

O `repo expand` funciona com o repositório montado e não pode reduzir. O `repo resize` precisa que o repositório esteja primeiro desmontado (`rdc repo down my-app --unmount`).

## Recuperar espaço com o trim

Eliminar ficheiros dentro de um repositório liberta espaço apenas para esse repositório. O `repo trim` devolve esses blocos ao pool partilhado do datastore, online e sem indisponibilidade.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Um repositório com um backup ativo é ignorado e reportado, porque o backup continua a referenciar os seus blocos.
- Um segundo trim logo a seguir ao primeiro reporta 0 bytes. É o esperado.
- O `--docker` nunca remove imagens com etiqueta. O `--docker-volumes` remove também volumes não usados, o que elimina dados, e só está disponível na CLI. O `--docker` corre mesmo durante um backup.

Para uma limpeza mais profunda do armazenamento Docker de um repositório, use `rdc repo prune` (uma simulação até `--apply`).

## Política de tamanho automática

Uma política ativa o crescimento automático online e trims agendados. A máquina aplica as políticas a cada poucos minutos.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Opção | Significado | Predefinição |
|---|---|---|
| `--auto-grow` | Aumenta online quando o sistema de ficheiros ultrapassa o limiar | off |
| `--max-quota` | Teto do crescimento automático. Obrigatório com `--auto-grow`: defini-lo é consentir em sobrealocar o pool | nenhum |
| `--grow-threshold` | Percentagem de utilização do sistema de ficheiros que desencadeia um aumento | 85 |
| `--grow-step` | Crescimento por passo: absoluto (`10G`) ou uma percentagem (`20%`) | 20% |
| `--grow-when-free-bytes` | Aumenta também quando o espaço livre desce abaixo deste tamanho | off |
| `--auto-trim` | Executa trims agendados | off |
| `--trim-interval` | Mínimo de horas entre trims | 24 |

Salvaguardas:

- O crescimento automático recusa-se quando o espaço livre do pool está abaixo de uma reserva.
- O crescimento automático espera entre dois aumentos do mesmo repositório e nunca ultrapassa o `--max-quota`.
- Nada diminui automaticamente. Reduzir o máximo continua a ser um `repo resize` manual com o repositório desmontado.
- Uma definição por repositório substitui o valor predefinido da máquina, e um `policy set` repetido altera apenas as opções passadas.

O mesmo comando define os [limites de recursos](/pt/docs/repositories-limits).

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Limpeza](/pt/docs/pruning)
- [Monitorização](/pt/docs/monitoring)
