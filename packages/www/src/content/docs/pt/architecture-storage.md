---
title: Armazenamento e Encriptação
description: Como os repositórios são encriptados com LUKS, os dois backends de datastore e os repositórios Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: pt
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Armazenamento e encriptação

Os repositórios são imagens de disco encriptadas com LUKS, guardadas num datastore por máquina. Esta página trata do modelo de encriptação, dos dois backends de datastore e dos repositórios Kubernetes. Para a conceção geral, consulte [Arquitetura](/pt/docs/architecture).

## Encriptação LUKS

Os repositórios são guardados no datastore do servidor (por omissão `/mnt/rediacc`). Cada repositório:

1. Tem uma frase-passe de encriptação gerada aleatoriamente, chamada credencial.
2. É um único ficheiro de imagem, `{datastore}/repos/{guid}.img`.
3. É aberto com o `cryptsetup` quando é acedido.

A credencial é guardada na configuração da CLI e **nunca** no servidor, pelo que, sem ela, os dados não podem ser lidos. Com o arranque automático ativado, fica no servidor um segundo ficheiro de chave, para que o repositório seja montado no arranque.

## Backends de armazenamento

O backend é escolhido uma única vez, no momento do `datastore init`.

| Backend | Onde ficam os bytes | Como funciona um fork |
|---|---|---|
| **Local** (predefinido) | Um sistema de ficheiros BTRFS sobre loop no disco da máquina, com imagens LUKS no interior | Um único `cp --reflink=always` |
| **Ceph RBD** | Uma imagem RBD de um cluster Ceph externo com BTRFS simples por cima | Snapshot RBD, proteção e clone |

Ambos os backends apresentam o mesmo modelo de repositório, pelo que os comandos `repo`, as cópias de segurança e os forks se comportam de forma idêntica. Com o Ceph, o LUKS não é usado na camada do datastore e o isolamento por inquilino vem dos espaços de nomes RADOS. Consulte [Configuração da Máquina](/pt/docs/setup) para inicializar cada backend e [Referência do Servidor](/pt/docs/server-reference) para os comandos do datastore.

## Repositórios Kubernetes

Uma máquina pode também alojar **clusters**. O cluster é o contentor, e um repositório Kubernetes é um namespace dentro dele.

- O estado do cluster de cada nó fica num ficheiro de imagem copy-on-write, pelo que um cluster faz fork e migra como um conjunto de imagens.
- Um repositório Kubernetes é o namespace `<repo>` mais os seus volumes. Os volumes persistentes são unidades copy-on-write separadas, o que mantém independentes os forks por repositório.
- O `KUBECONFIG` é injetado da mesma forma que o `DOCKER_HOST` nos repositórios Docker.

O `rdc cluster fork` clona um cluster inteiro, incluindo os seus dados, e o `rdc cluster migrate` move-o para outra máquina ou centro de dados com uma curta comutação. Consulte [Kubernetes](/pt/docs/kubernetes) para o modelo, os comandos e os tempos de comutação medidos.

## Relacionado

- [Arquitetura](/pt/docs/architecture)
- [Configuração da Máquina](/pt/docs/setup)
- [Kubernetes](/pt/docs/kubernetes)
