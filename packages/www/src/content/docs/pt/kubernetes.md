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
sourceHash: "20ad6aa3bc16b585"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes

Os clusters Kubernetes seguem o mesmo modelo dos repositórios Docker. Um cluster é um conjunto com nome de máquinas, um repositório é um namespace dentro dele e os forks copiam os dados instantaneamente. Um cluster em execução, incluindo os seus dados, pode sofrer um fork ou ser movido para outra máquina ou centro de dados com uma breve comutação. As cargas de trabalho reiniciam no destino, pelo que esta é uma comutação medida e não uma indisponibilidade zero.

O cluster corre o [k3s](https://k3s.io/), instalado e gerido pelo renet.

## Conceitos

| Conceito | Repositório Docker | Repositório Kubernetes |
|---|---|---|
| Ambiente de execução | Daemon Docker isolado | Namespace num cluster |
| Variável de ambiente | `DOCKER_HOST` | `KUBECONFIG` |
| Wrapper de implementação | `renet compose` | `renet kube` |
| Fork | Cópia do repositório | Cópia do namespace e dos seus volumes |
| Cópia do local inteiro | Não aplicável | `rdc cluster fork`, `rdc cluster migrate` |

Os nós do cluster são registados como máquinas normais com o nome `<cluster>-<pool>-<n>`. Os comandos de estado, terminal e backup funcionam neles sem alterações.

## Criar um repositório num cluster

O local de origem do repositório decide o seu ambiente de execução. Não há nenhuma opção de tipo.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

A maioria dos comandos de repositório aceita um repositório Kubernetes e resolve por si a sua localização: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` e os restantes. Para usar o `kubectl` diretamente:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Suportar ambos os ambientes de execução num Rediaccfile

Mover um repositório entre Docker e Kubernetes assenta numa convenção, não numa conversão de manifestos. Um repositório que ofereça ambos os caminhos em `up()` e `down()` move-se livremente nos dois sentidos. O `KUBECONFIG` é definido num alvo de cluster e o `DOCKER_HOST` num alvo de máquina.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Um repositório sem o ambiente de execução do destino é recusado depois da transferência de dados, com uma mensagem que indica o caminho em falta. Nada fica corrompido.

## Fazer fork de um repositório

```bash
rdc repo fork shop --tag joseph
```

Isto cria o namespace `shop-joseph` no mesmo cluster, clona todos os volumes copy-on-write e implementa as cargas de trabalho. O URL do fork fica ativo de imediato sob o certificado wildcard do original. Os forks copiam sempre os dados e demoram segundos, qualquer que seja o tamanho dos dados. Consulte [Rede](/pt/docs/networking) para os URLs.

## Fazer fork ou mover um cluster inteiro

As operações sobre o cluster inteiro atuam em todo o local com todos os seus repositórios:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to spare              # move with hot pre-copy, then a short stop-and-restart
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

A cópia é consistente em caso de falha, igual a um ciclo de energia. Por omissão, um fork de cluster mantém as escritas numa sobreposição temporária (`--writes local`). Passe `--writes ceph` para um clone duradouro. O destino tem de ser um cluster diferente, já que dois clusters não podem partilhar um anfitrião.

## Relacionado

- [Clusters Kubernetes](/pt/docs/kubernetes-clusters): declarar, aprovisionar, escalar e fazer snapshot
- [Plataforma Kubernetes](/pt/docs/kubernetes-platform): armazenamento, distribuição, registo e URLs
- [Rede](/pt/docs/networking)
- [Arquitetura](/pt/docs/architecture)
