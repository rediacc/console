---
title: "Faça o fork de um cluster Kubernetes em execução, com os dados"
description: "O Rediacc agora faz o fork ou move um cluster Kubernetes inteiro em execução, com os dados, para outra máquina ou outro datacenter, com um corte curto. Os números medidos estão no artigo."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: pt
sourceHash: "5c93cc464bff1b4e"
sourceCommit: 93783ca630fde28333ebf98e04f8cd52136233ce
translatedFrom: en
---

> Atualizado em 2026-12-13: números medidos de novo na arquitetura atual.

> **Resumo.** O Rediacc agora consegue fazer o fork ou mover um cluster Kubernetes inteiro em execução, com os dados, para outra máquina ou outro datacenter. No nosso laboratório de testes KVM, o fork de um cluster levou cerca de 85 segundos com um único nó e de 125 a 161 segundos com vários, e o original continuou a servir: 4941 de 4943 verificações de saúde foram respondidas (99,96%). Uma migração no mesmo Ceph teve um corte de 21,6 segundos, ou de 53 a 56 segundos contados de ponta a ponta. Isto não é zero downtime e não vamos chamá-lo assim. É um corte curto e medido. Ninguém mais oferece isto.

## A história do ficheiro único, até agora

O Rediacc sempre teve um truque central. O sistema inteiro vive num único ficheiro: aplicações, bases de dados e definições juntas. Copia-se o ficheiro e tem-se um segundo sistema. Move-se o ficheiro e o sistema vai com ele.

Até agora, essa história acabava numa máquina. Um repositório era um deployment Docker num único host. Portabilidade vertical, se quisermos.

## O que foi lançado

Hoje a mesma história funciona um nível acima. Um cluster passa a ser algo que o Rediacc consegue guardar como um conjunto de ficheiros: as imagens dos nós mais cada volume persistente. Isso significa que o cluster inteiro em execução pode ser forkado ou movido, tal como um único repositório sempre pôde.

O modelo mental não muda. Uma aplicação Kubernetes é apenas um namespace dentro do cluster. Faz-se o fork como a qualquer repositório. O cluster é o contentor; o namespace é o repositório.

## O destaque: fork ou movimento do cluster inteiro

```bash
# Clonar um cluster inteiro, incluindo os dados dos seus repositórios, para um novo cluster
rdc cluster fork prod --to spare --tag staging

# Mover um cluster inteiro, incluindo os dados dos seus repositórios, para outra máquina ou outro datacenter
rdc cluster migrate prod --to spare
```

Os números reais, medidos de ponta a ponta no laboratório KVM:

| Operação | O que faz | Medido |
|---|---|---|
| Snapshot de grupo do Ceph | Snapshot copy-on-write dos volumes do cluster, o original continua a servir | 1,2 a 8,7 s |
| Fork de datastore | Clone copy-on-write de um datastore | 0,3 a 10,5 s |
| Fork de um cluster completo | Snapshot de grupo, identidade nova para o fork, original intacto | ~85 s com um nó, 125 a 161 s com vários |
| Migração de cluster no mesmo Ceph | Remapeamento com fencing sem copiar nenhum byte, depois reinício no destino | 21,6 s de corte, 53 a 56 s de ponta a ponta |

O fork deixa o original em execução e intacto. A migração faz a pré-cópia enquanto o cluster continua a servir, depois pára, envia o delta final e reinicia no destino. No mesmo Ceph, o corte mediu 21,6 segundos segundo a contagem do orquestrador, e de 53 a 56 segundos quando o desmonte dos volumes nos nós entra na janela. O valor mais longo é o honesto para planear.

## Porque ninguém mais oferece isto

Verificámos antes de fazer a afirmação.

- O Velero e o Kasten K10 fazem cópias de segurança de um cluster e restauram-no noutro lado. É parar e restaurar. Boas ferramentas, outro trabalho.
- O `clusterctl move` do Cluster API move a definição do cluster. A forma muda de sítio, os dados não.
- O mirroring RBD do Ceph replica volumes para um segundo cluster, de forma assíncrona. É recuperação de desastres para os dados, não uma mudança do cluster.

Nenhum faz o fork de um cluster em execução com os seus dados. É essa a lacuna que esta versão preenche.

## Fique com o seu Kubernetes

Isto não é um Kubernetes novo. O Rediacc executa o k3s por si, ou liga-se a um cluster que já tenha, com o seu próprio kubeconfig. Os volumes assentam em ceph-csi RBD. Os seus manifestos continuam a ser seus.

O provisionamento é independente do fornecedor. Corre nos seus próprios hosts KVM ou em clouds como a Linode com VLAN privadas. Os node pools separam os nós Ceph, pesados em disco, dos nós Kubernetes, pesados em CPU, para que cada lado escale à sua maneira.

## As restrições, ditas com clareza

Há três pontos que convém deixar registados.

Durante o corte de uma migração, as cargas de trabalho reiniciam no destino. Isto não é migração em direto e não a vendemos como tal.

A consistência por omissão é crash-consistent: a mesma semântica de um corte de energia. Existem cópias consistentes com a aplicação quando os sistemas de ficheiros da carga são congelados durante a cópia.

Os números acima vêm do nosso laboratório KVM. Outro hardware e outros tamanhos de cluster vão alterá-los. A forma da história mantém-se porque as cópias são copy-on-write, mas cada equipa deve medir no seu próprio equipamento antes de prometer algo.

## Experimente

O guia completo, com o modelo de objetos e a organização do armazenamento, está na [documentação do Kubernetes](/pt/docs/kubernetes). As equipas que já usam o Rediacc podem atualizar a CLI e começar por um fork de namespace. É a mesma lógica em todos os níveis.
