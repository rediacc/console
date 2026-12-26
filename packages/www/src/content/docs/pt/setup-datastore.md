---
title: "Datastores"
description: "Dimensione, aumente e escolha um backend para o pool de armazenamento que contém os repositórios encriptados."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: pt
sourceHash: "8b5c69a747065ee2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Datastores

Um datastore é o pool de armazenamento numa máquina que contém os seus repositórios encriptados. O `rdc machine setup` cria por omissão um datastore local, no próprio disco do servidor. Esse backend serve quase todas as implementações de uma só máquina e não precisa de nada além do servidor.

## Dimensionar o datastore

O `--datastore-size` do `rdc machine setup` aceita uma percentagem do disco disponível (`95%`, o predefinido) ou um tamanho absoluto, como `50G` ou `1T`. Os repositórios são dimensionados em separado na altura do `repo create` e podem crescer em execução, pelo que não é preciso sobredimensionar.

Verifique o espaço livre numa máquina:

```bash
rdc machine status server-1 --system
```

## Aumentar um datastore

Redimensione online, indicando o datastore que o `rdc datastore list` imprime:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Os volumes dos repositórios dentro do datastore são aumentados em separado com `rdc repo expand` (em execução) ou `rdc repo resize` (parado).

## Usar o Ceph para armazenamento partilhado

Para armazenamento partilhado ou escalonado na horizontal, crie antes o datastore num cluster Ceph externo. O datastore vive numa imagem de blocos Ceph (RBD), pode mudar de máquina, e os forks nele são tão rápidos como num datastore local.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opção | Descrição |
|--------|-------------|
| `--backend <type>` | `local` (no próprio disco da máquina, fica na máquina) ou `rbd` (Ceph, movível entre máquinas) |
| `--pool <name>` | Pool Ceph, `rbd` por omissão |
| `--image <name>` | Nome da imagem RBD, por omissão o nome do datastore |
| `--cluster <name>` | Associa o datastore a um cluster Kubernetes; passa então a conter apenas repositórios Kubernetes |

A configuração guarda apenas os nomes do pool e da imagem. Os keyrings do Ceph ficam nas máquinas.

## Criar um repositório num datastore com nome

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Mover ou retirar um datastore

| Tarefa | Comando |
|------|---------|
| Mostrar o estado | `rdc datastore status <datastore>` |
| Associar a outra máquina | `rdc datastore attach <datastore> --to <machine>` |
| Desassociar da sua máquina | `rdc datastore detach <datastore>` |
| Fazer fork de um datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminar | `rdc datastore delete <datastore>` |

## Relacionado

- [Configuração da Máquina](/pt/docs/setup) para o arranque em três comandos
- [Arquitetura](/pt/docs/architecture) para a comparação dos dois backends
- [Kubernetes](/pt/docs/kubernetes) para clusters e volumes persistentes
- [Repositórios](/pt/docs/repositories) para criar e redimensionar repositórios
