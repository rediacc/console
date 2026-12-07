---
title: "Faça o fork de um cluster Kubernetes em execução em 46 segundos"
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
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **Resumo.** O Rediacc agora consegue fazer o fork ou mover um cluster Kubernetes inteiro em execução, com os dados, para outra máquina ou outro datacenter. No nosso laboratório de testes KVM, o fork de um cluster de 2 nós levou cerca de 46 segundos. Uma migração entre máquinas teve um corte de cerca de 16 segundos. Isto não é zero downtime e não vamos chamá-lo assim. É um corte curto e medido. Ninguém mais oferece isto.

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
| Fork de namespace | Clona no local o namespace de um repositório e os seus PV | ~1 a 5 s |
| Fork de uma imagem RBD | Clone copy-on-write de um PV assente em Ceph | ~5 s |
| Fork de um cluster completo de 2 nós | Drain, reflink do plano de controlo e do agente, reescrita da identidade com os novos IP, original intacto | ~46 s |
| Migração de cluster entre máquinas | Pré-cópia a quente mais o corte com paragem e reinício | ~16 s de corte |

O fork deixa o original em execução e intacto. A migração faz a pré-cópia enquanto o cluster continua a servir, depois pára, envia o delta final e reinicia no destino. O corte são esses 16 segundos.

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

Os números acima vêm do nosso laboratório KVM, com um cluster de 2 nós. O seu hardware e o tamanho do seu cluster vão alterá-los. A forma da história mantém-se porque as cópias são copy-on-write, mas meça no seu próprio equipamento antes de prometer algo à sua equipa.

## Experimente

O guia completo, com o modelo de objetos e a organização do armazenamento, está na [documentação do Kubernetes](/pt/docs/kubernetes). Se já usa o Rediacc, atualize a CLI e comece por um fork de namespace. Demora uns segundos e é a mesma lógica em todos os níveis.
