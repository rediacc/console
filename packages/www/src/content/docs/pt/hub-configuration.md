---
title: "Configuração do Hub"
description: "Configure os ambientes do Hub com etiquetas: rotas, modelos de contentor, Docker por utilizador, limites, hooks, tempo limite de inatividade e modo efémero."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: pt
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Configuração do Hub

Todo o comportamento do Hub é definido com etiquetas no serviço do Hub. Os segredos pertencem a `hub/.env`, nunca às etiquetas. Para a instalação, consulte [Hub](/pt/docs/hub).

## Rotas

`rediacc.hub.route.<prefix>=<port>` associa `<prefix>.<domain>` a uma porta no contentor do utilizador.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Cada prefixo precisa também de um router Traefik que aponte para a porta do Hub.

## Modelo de contentor

| Etiqueta | Significado | Predefinição |
|---|---|---|
| `rediacc.hub.image` | Imagem do contentor | Opção `--container-image` |
| `rediacc.hub.command` | Comando de arranque, compatível com `bash -c` | nenhum |
| `rediacc.hub.user` | Utilizador do contentor, recomenda-se que não seja root | `vscode` |
| `rediacc.hub.workspace` | Ponto de montagem do espaço de trabalho | `/workspace` |
| `rediacc.hub.shm_size` | Memória partilhada em bytes | 1 GB |
| `rediacc.hub.docker` | `per-user` dá a cada utilizador um daemon Docker dedicado | nenhum |

O comando pode usar `__SERVICE_IP__` (ou `${SERVICE_IP}`) para o endereço do próprio contentor. A forma com `__` evita a expansão prematura pelo compose.

## Docker por utilizador

Com `rediacc.hub.docker=per-user`, cada utilizador tem um `dockerd` dedicado, disponível como `/var/run/docker.sock` no seu contentor. Os utilizadores executam `docker build` e `docker run` sem contentores privilegiados nem Docker-in-Docker, e não veem os contentores nem as imagens de outros utilizadores. O data-root persiste entre sessões, pelo que as imagens em cache continuam lá depois de um tempo limite de inatividade.

## Limites

| Etiqueta | Exemplo | Aplica-se a |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 núcleos) | O contentor e o daemon do utilizador |
| `rediacc.hub.limits.memory` | `8G` | O contentor e o daemon do utilizador |

## Vários modelos

Os utilizadores escolhem um modelo no início de sessão com `https://code.example.com/_hub/login?template=python`. Mudar o modelo num início de sessão posterior reconstrói o contentor. Os modelos definem-se com `rediacc.hub.templates.<name>.<field>`, onde os campos são `image`, `command` e `user`. O `rediacc.hub.template` indica o predefinido.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

As etiquetas simples `rediacc.hub.image` e `rediacc.hub.command` definem o modelo predefinido implícito.

## Hooks de ciclo de vida

Os hooks correm no contentor como o utilizador do contentor.

| Etiqueta | Corre |
|---|---|
| `rediacc.hub.hook.on_create` | Depois de um contentor ser criado, também após um tempo limite de inatividade |
| `rediacc.hub.hook.checkpoint.pre_dump` | Não é chamado nesta versão |
| `rediacc.hub.hook.checkpoint.post_restore` | Não é chamado nesta versão |

## Tempo limite de inatividade

Quando um contentor fica inativo mais tempo do que `--idle-timeout`, o Hub remove-o e pára o daemon do utilizador. O espaço de trabalho e a pasta pessoal mantêm-se, exceto no modo efémero. A visita seguinte cria um contentor novo. Os ficheiros do espaço de trabalho e da pasta pessoal estão lá. Os programas em execução, as sessões de terminal e tudo o que foi instalado noutro local do contentor já não estão lá. O `--idle-timeout=0` mantém os contentores em execução indefinidamente.

O `--checkpoint` e a etiqueta `rediacc.hub.checkpoint` não têm efeito nesta versão.

## Modo efémero

O `rediacc.hub.mode=ephemeral` dá um ambiente limpo com cada contentor novo, para demonstrações, formação ou CI. O espaço de trabalho assenta em RAM, não há uma pasta pessoal duradoura e todos os ficheiros desaparecem com o contentor. O predefinido, `persistent`, mantém o espaço de trabalho e a pasta pessoal.

## Relacionado

- [Hub](/pt/docs/hub)
- [OAuth do Hub](/pt/docs/hub-oauth)
- [Operações do Hub](/pt/docs/hub-operations)
