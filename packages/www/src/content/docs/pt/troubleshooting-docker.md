---
title: "Resolução de Problemas: Docker"
description: "Resolva contentores no daemon Docker errado, contentores sem rede e um daemon de repositório que falha depois de uma atualização do renet."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: pt
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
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

Um contentor iniciado com um `docker run` simples numa shell do repositório não tem rede encaminhável, pelo que `apt update`, `pip install` e `curl` falham no DNS. É intencional: os repositórios estão isolados uns dos outros, e os serviços usam a rede do anfitrião através do `renet compose`. Para um contentor pontual, acrescente `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Para serviços em produção, use um Rediaccfile ([Serviços](/pt/docs/services)).

## O daemon falha depois de uma atualização do renet

A configuração Docker do repositório é regenerada em cada arranque, pelo que não é preciso nenhuma migração. Reinicie o serviço do daemon na máquina e leia o journal se continuar a falhar:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

O ID de rede aparece em `rdc repo status my-app@server-1`.

## Relacionado

- [Resolução de Problemas](/pt/docs/troubleshooting)
- [Serviços](/pt/docs/services)
