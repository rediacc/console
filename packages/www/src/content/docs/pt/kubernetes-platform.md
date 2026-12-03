---
title: "Plataforma Kubernetes"
description: "Armazenamento, distribuições suportadas, registo de imagens, URLs de serviços e software de terceiros incluído nos clusters do Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: pt
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Plataforma Kubernetes

Esta página descreve o que um cluster do Rediacc oferece por baixo das cargas de trabalho: armazenamento, a distribuição Kubernetes, obtenção de imagens e URLs de serviços. Para os comandos, consulte [Kubernetes](/pt/docs/kubernetes) e [Clusters Kubernetes](/pt/docs/kubernetes-clusters).

## Armazenamento

Os volumes persistentes são unidades copy-on-write separadas, pelo que cada repositório faz fork independentemente dos outros. Existem dois backends:

- **Ceph.** Os volumes são imagens de blocos Ceph. O pool Ceph é aprovisionado pelo renet fora do Kubernetes, e cada cluster e cada fork tem o seu próprio namespace para isolamento. O Ceph suporta também os repositórios Docker simples, e um fork de cluster clona as imagens por baixo do Kubernetes.
- **Local.** Sem Ceph, cada volume é um pequeno ficheiro de imagem copy-on-write no datastore da máquina, clonado no fork.

Consulte [Referência do Servidor](/pt/docs/server-reference-storage) para os comandos do datastore.

## Distribuição

| Distribuição | Estado |
|---|---|
| k3s | Predefinida, incorporada e instalada pelo renet. O Traefik e o balanceador de carga que inclui estão desativados em favor do proxy do Rediacc. |
| Externa | Traga um kubeconfig. As verificações de saúde e o acesso ao kubeconfig funcionam, e os comandos de ciclo de vida indicam que não se aplicam. |

O fork e a migração de clusters recusam-se a correr numa distribuição que não consiga incorporar o seu estado, com um erro claro.

## Registo de imagens

Uma cache pull-through opcional nos nós de controlo evita os limites de taxa a montante e as obtenções recusadas. Faz cache do docker.io, ghcr.io e quay.io. Um espelho ponto a ponto permite que os nós partilhem imagens já obtidas, ativado com `rdc cluster create --embedded-registry`. O registo é apenas uma cache, e os forks e as migrações levam as imagens que o cluster já tem.

## URLs de serviços

Os URLs dos repositórios Kubernetes põem o namespace na etiqueta mais à esquerda e o cluster na segunda:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Os namespaces e os forks herdam o certificado wildcard e o registo DNS do original, pelo que os URLs dos forks ficam ativos de imediato. O router descobre os serviços anotados com valores `rediacc.*`, o equivalente em Kubernetes das etiquetas Docker. Consulte [Rede](/pt/docs/networking).

## Software de terceiros

O Rediacc inclui vários binários de terceiros, entre eles o k3s. Imprima as suas versões, licenças e URLs de código-fonte:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Relacionado

- [Kubernetes](/pt/docs/kubernetes)
- [Clusters Kubernetes](/pt/docs/kubernetes-clusters)
- [Arquitetura](/pt/docs/architecture)
