---
title: Armazenamento e Encriptação
description: Como os repositórios são encriptados em repouso com uma chave guardada na configuração do cliente, os dois backends de datastore e os repositórios Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: pt
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Armazenamento e encriptação

Em ambos os backends de armazenamento, cada repositório é encriptado em repouso com a sua própria chave, e a chave é guardada na configuração do cliente. Os repositórios vivem num datastore por máquina. Esta página trata do que a encriptação protege, dos dois backends de datastore e dos repositórios Kubernetes. Para a conceção geral, consulte [Arquitetura](/pt/docs/architecture).

Os repositórios são guardados no datastore do servidor (por omissão `/mnt/rediacc`). Cada repositório:

1. Tem uma frase-passe gerada aleatoriamente, chamada chave de disco.
2. É encriptado por inteiro: dados das aplicações, imagens Docker e volumes, sem exceção.
3. Só é desbloqueado enquanto está montado, e apenas com a sua chave de disco.

A chave de disco é guardada na configuração da CLI e **nunca** no servidor, pelo que, enquanto a aplicação está parada e bloqueada, ninguém pode ler os dados sem ela, nem sequer com root no servidor ou com uma cópia dos seus discos. Enquanto a aplicação está em execução, uma pessoa com root no servidor pode. Com o arranque automático ativado, fica no servidor uma chave secundária, para que o repositório seja montado no arranque. Consulte [Arranque automático](/pt/docs/services-autostart).

## Backends de armazenamento

O backend é escolhido uma única vez, quando o datastore é criado.

| Backend | Onde ficam os dados | Forks |
|---|---|---|
| **Local** (predefinido) | Um datastore no próprio disco da máquina | Prontos em segundos, seja qual for o tamanho, com disco extra apenas à medida que o fork muda |
| **Ceph RBD** | Uma imagem num cluster Ceph externo | O mesmo, e um datastore inteiro pode ser copiado de uma só vez com `rdc datastore fork` |

Ambos os backends apresentam o mesmo modelo de repositório, pelo que os comandos `repo`, as cópias de segurança e os forks se comportam de forma idêntica. Com o Ceph, os inquilinos estão isolados uns dos outros dentro do cluster Ceph. Cada repositório é encriptado com a sua própria chave em ambos os backends. O volume Ceph por baixo não é encriptado uma segunda vez. Consulte [Configuração da Máquina](/pt/docs/setup) para inicializar cada backend e [Referência do Servidor](/pt/docs/server-reference) para os comandos do datastore.

## Repositórios Kubernetes

Uma máquina pode também alojar **clusters**. O cluster é o contentor, e um repositório Kubernetes é um namespace dentro dele.

- Um cluster, incluindo o seu estado e os seus dados, faz fork e migra como uma única unidade.
- Um repositório Kubernetes é o namespace `<repo>` mais os seus volumes. Os volumes persistentes de cada repositório fazem fork de forma independente dos restantes.
- O `KUBECONFIG` é injetado da mesma forma que o `DOCKER_HOST` nos repositórios Docker.

O `rdc cluster fork` clona um cluster inteiro, incluindo os seus dados, e o `rdc cluster migrate` move-o para outra máquina no mesmo armazenamento Ceph com uma curta comutação. Consulte [Kubernetes](/pt/docs/kubernetes) para o modelo, os comandos e os tempos de comutação medidos.

## Relacionado

- [Arquitetura](/pt/docs/architecture)
- [Configuração da Máquina](/pt/docs/setup)
- [Kubernetes](/pt/docs/kubernetes)
