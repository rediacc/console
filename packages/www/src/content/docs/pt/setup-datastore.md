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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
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

Um datastore local adicional, ou seja, um dos que o `rdc datastore list` imprime, é redimensionado offline. Pare os respetivos repositórios, desassocie-o, redimensione-o e volte a associá-lo:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Se um redimensionamento for interrompido, execute de novo o mesmo comando. Ele conclui o que ficou por fazer.

Um datastore em Ceph só cresce, e cresce enquanto está associado. Execute isto na máquina que o tem:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

O datastore que o `rdc machine setup` cria não está nessa lista. Expanda-o enquanto está em uso, na própria máquina:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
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
| Assumi-lo de uma máquina que já não existe | `rdc datastore attach <datastore> --to <machine> --force` |
| Desassociar da sua máquina | `rdc datastore detach <datastore>` |
| Fazer fork de um datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminar | `rdc datastore delete <datastore>` |

Um datastore em Ceph pertence a uma só máquina de cada vez. `--force` exclui a máquina antiga e, quando ela volta, não toca no datastore. Para isso é necessária uma versão atual em cada máquina que usa o datastore: atualize cada uma com `rdc machine setup <machine>` e reinicie-a uma vez. Uma versão anterior não sabe de quem é o datastore e pode montá-lo uma segunda vez, o que destrói os dados. Além disso, usa uma só ligação Ceph para todos os seus datastores, por isso excluí-la de um faz parar também os outros.

Quando nenhuma máquina está registada como proprietária, uma versão anterior pode ter sido a última a usar o datastore, e `--force` sozinho é recusado. Acrescente `--old-machine-is-gone` apenas quando essa máquina vai ficar desligada ou nunca mais arranca a sua versão antiga. Um fork não pode ser assumido de uma máquina que já não existe: crie um novo fork do seu original.

A chave Ceph de cada máquina precisa das permissões `mon 'profile rbd'` e `osd 'profile rbd pool=<pool>'`. Com uma chave mais restrita, um datastore fica desassociado após um reinício, e `--force` é recusado.

## Relacionado

- [Configuração da Máquina](/pt/docs/setup) para o arranque em três comandos
- [Arquitetura](/pt/docs/architecture) para a comparação dos dois backends
- [Kubernetes](/pt/docs/kubernetes) para clusters e volumes persistentes
- [Repositórios](/pt/docs/repositories) para criar e redimensionar repositórios
