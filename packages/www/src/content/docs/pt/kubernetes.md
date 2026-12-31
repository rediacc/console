---
title: "Kubernetes"
description: "Execute o Kubernetes com o mesmo modelo de repositório do Docker: um repositório é um namespace, e um cluster em execução pode sofrer um fork ou ser movido com os seus dados."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: pt
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Os clusters Kubernetes seguem o mesmo modelo dos repositórios Docker. Um cluster é um conjunto com nome de máquinas, um repositório é um namespace dentro dele e os forks copiam os dados instantaneamente. Um cluster em execução, incluindo os seus dados, pode sofrer um fork ou ser movido para outra máquina no mesmo armazenamento Ceph com uma breve comutação. As cargas de trabalho reiniciam no destino, pelo que esta é uma comutação medida e não uma indisponibilidade zero. Mover para um cluster noutro armazenamento Ceph é experimental: o comando suporta-o, mas não foi comprovado de ponta a ponta.

O cluster corre o [k3s](https://k3s.io/), instalado e gerido pelo Rediacc.

## Conceitos

| Conceito | Repositório Docker | Repositório Kubernetes |
|---|---|---|
| Ambiente de execução | Daemon Docker isolado | Namespace num cluster |
| Variável de ambiente | `DOCKER_HOST` | `KUBECONFIG` |
| Implementado por | `renet compose` no Rediaccfile | Os ficheiros em `manifests/`, aplicados por `rdc repo up` |
| Fork | Cópia do repositório | Cópia do namespace e dos seus volumes |
| Cópia do local inteiro | Não aplicável | `rdc cluster fork`, `rdc cluster migrate` |

Os nós do cluster são registados como máquinas normais com o nome `<cluster>-<pool>-<n>`. Os comandos de estado e terminal funcionam neles sem alterações. Os backups para um armazenamento cobrem apenas repositórios Docker: os repositórios num cluster não estão incluídos.

## Criar um repositório num cluster

O local de origem do repositório decide o seu ambiente de execução. Não há nenhuma opção de tipo.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

A maioria dos comandos de repositório aceita um repositório Kubernetes e resolve por si a sua localização: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` e os restantes. Para usar o `kubectl` diretamente:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Implementar num cluster

O `rdc repo up` aplica todos os ficheiros da pasta `manifests/` do repositório ao seu namespace e executa depois o `up()` do Rediaccfile. As subpastas não são lidas. O Rediaccfile não precisa de nenhum comando para os manifestos:

```bash
up() { :; }
down() { :; }
```

O `KUBECONFIG` é definido em ambas as funções e o `DOCKER_HOST` não. Um Rediaccfile que contenha `renet compose` é recusado num cluster, pelo que um único Rediaccfile não pode servir uma máquina e um cluster. O Rediacc não transforma um ficheiro compose em manifestos.

## Fazer fork de um repositório

```bash
rdc repo fork orders --tag joseph
```

Isto cria o namespace `orders-joseph` no mesmo cluster, copia todos os volumes e implementa as cargas de trabalho. Com um token da Cloudflare, o URL do fork fica ativo de imediato sob o certificado wildcard do original. Os forks copiam sempre os dados e demoram segundos, qualquer que seja o tamanho dos dados. Consulte [Rede](/pt/docs/networking) para os URLs.

## Fazer fork ou mover um cluster inteiro

As operações sobre o cluster inteiro atuam em todo o local com todos os seus repositórios:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

A cópia é consistente em caso de falha, igual a um ciclo de energia. Por omissão, um fork de cluster mantém as escritas numa sobreposição temporária (`--writes local`). Passe `--writes ceph` para um clone duradouro. O destino de um fork tem de ser um cluster diferente, já que dois clusters não podem partilhar um anfitrião.

## Relacionado

- [Clusters Kubernetes](/pt/docs/kubernetes-clusters): declarar, aprovisionar, escalar e fazer snapshot
- [Plataforma Kubernetes](/pt/docs/kubernetes-platform): armazenamento, distribuição, registo e URLs
- [Rede](/pt/docs/networking)
- [Arquitetura](/pt/docs/architecture)
