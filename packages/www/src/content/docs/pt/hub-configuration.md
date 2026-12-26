---
title: "Configuração do Hub"
description: "Configure os ambientes do Hub com etiquetas: rotas, modelos de contentor, Docker por utilizador, limites, hooks, checkpoints e modo efémero."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: pt
sourceHash: "9f048aa92252b14f"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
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

Com `rediacc.hub.docker=per-user`, cada utilizador tem um `dockerd` dedicado, disponível como `/var/run/docker.sock` no seu contentor. Os utilizadores executam `docker build` e `docker run` sem contentores privilegiados nem Docker-in-Docker, e não veem os contentores nem as imagens de outros utilizadores. O data-root persiste entre sessões, pelo que as imagens em cache sobrevivem aos checkpoints por inatividade.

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
| `rediacc.hub.hook.on_create` | Depois de o contentor ser criado pela primeira vez |
| `rediacc.hub.hook.checkpoint.pre_dump` | Antes de um checkpoint, para parar os processos que não podem ter checkpoint (servidor X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Depois de um restauro, para os reiniciar |

## Checkpoint e tempo limite de inatividade

Inicie o Hub com `--checkpoint` e um `--idle-timeout` diferente de zero. Os contentores inativos passam então por um checkpoint e o daemon do utilizador pára. O início de sessão seguinte restaura em segundos os ficheiros abertos, os processos e as sessões de terminal. Após três falhas consecutivas de checkpoint de um utilizador, o Hub recorre a parar e recriar o contentor desse utilizador. O `--idle-timeout=0` mantém os contentores em execução indefinidamente.

## Modo efémero

O `rediacc.hub.mode=ephemeral` dá um ambiente limpo em cada início de sessão, para demonstrações, formação ou CI. O espaço de trabalho assenta em RAM e o contentor é removido ao parar. O predefinido, `persistent`, mantém o espaço de trabalho.

## Relacionado

- [Hub](/pt/docs/hub)
- [OAuth do Hub](/pt/docs/hub-oauth)
- [Operações do Hub](/pt/docs/hub-operations)
