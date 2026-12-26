---
title: "Resolução de Problemas: Docker"
description: "Resolva contentores no daemon Docker errado, contentores sem rede e um daemon de repositório que falha depois de uma atualização do agente Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: pt
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Resolução de problemas: Docker

Cada repositório corre o seu próprio daemon Docker, isolado do anfitrião e dos outros repositórios. A maioria das surpresas com o Docker vem de falar com o daemon errado ou desse isolamento.

## Os comandos Docker usam o daemon errado

Cada repositório tem o seu próprio daemon Docker. Execute os comandos Docker através da shell do repositório, que seleciona o daemon certo:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Os contentores que aparecem no Docker do próprio anfitrião vêm normalmente de um `sudo docker` num Rediaccfile. O `sudo` descarta o ambiente que seleciona o daemon do repositório, e o Rediacc bloqueia a chamada. Remova o `sudo`: as funções do Rediaccfile já correm com os privilégios de que precisam.

## Sem rede dentro de `docker run`

Um contentor iniciado com um `docker run` simples numa shell do repositório não tem rede encaminhável, pelo que `apt update`, `pip install` e `curl` falham no DNS. É intencional: os repositórios estão isolados uns dos outros, e os serviços iniciados com o `renet compose` recebem os seus próprios endereços. Para um contentor pontual, acrescente `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Para serviços em produção, use um Rediaccfile ([Serviços](/pt/docs/services)).

## O daemon falha depois de uma atualização do agente Rediacc

A configuração Docker do repositório é reconstruída em cada arranque, pelo que não é preciso nenhuma migração. Reinicie os daemons dos repositórios na versão instalada, um repositório de cada vez. Isto reinicia os contentores de cada repositório:

```bash
rdc machine restart-services server-1 --include-docker
```

Se um repositório continuar a falhar, pare-o e volte a iniciá-lo, e depois leia as conclusões da máquina:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Relacionado

- [Resolução de Problemas](/pt/docs/troubleshooting)
- [Serviços](/pt/docs/services)
