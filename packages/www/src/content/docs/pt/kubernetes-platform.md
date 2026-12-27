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
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Plataforma Kubernetes

Esta página descreve o que um cluster do Rediacc oferece por baixo das cargas de trabalho: armazenamento, a distribuição Kubernetes, obtenção de imagens e URLs de serviços. Para os comandos, consulte [Kubernetes](/pt/docs/kubernetes) e [Clusters Kubernetes](/pt/docs/kubernetes-clusters).

## Armazenamento

Os volumes persistentes de cada repositório fazem fork independentemente dos dos outros, e um fork partilha com a origem os dados não alterados, pelo que fica pronto em segundos. Existem dois backends:

- **Ceph.** Os volumes são imagens de blocos Ceph. O Rediacc aprovisiona o pool Ceph fora do Kubernetes, e cada cluster e cada fork tem o seu próprio namespace para isolamento. O Ceph suporta também os repositórios Docker simples.
- **Local.** Sem Ceph, cada volume fica no datastore da máquina.

Consulte [Referência do Servidor](/pt/docs/server-reference-storage) para os comandos do datastore.

## Distribuição

| Distribuição | Estado |
|---|---|
| k3s | Predefinida, incorporada e instalada pelo Rediacc. O Traefik e o balanceador de carga que inclui estão desativados em favor do proxy do Rediacc. |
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

Com um token da Cloudflare, um certificado wildcard e um registo DNS cobrem o cluster. Os namespaces e os forks herdam o certificado wildcard e o registo DNS do original, pelo que os URLs dos forks ficam ativos de imediato. Sem token, cada endereço recebe [um certificado próprio](/pt/docs/networking-tls). O router descobre os serviços anotados com valores `rediacc.*`, o equivalente em Kubernetes das etiquetas Docker. Consulte [Rede](/pt/docs/networking).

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
