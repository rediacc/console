---
title: "Referência do Servidor: Comandos"
description: "Os comandos renet para repositórios, compose, daemons, proxy, estado, checkpoints e manutenção num servidor."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: pt
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referência do Servidor: Comandos

O `renet` é o binário do lado do servidor e precisa de root (`sudo`). A maioria das tarefas tem um equivalente `rdc` que trata das credenciais e da resolução de máquinas, e é o preferido a partir de uma estação de trabalho. Execute `renet <command> --help` para ver todas as opções. Para a estrutura e os fluxos de trabalho, consulte [Referência do Servidor](/pt/docs/server-reference).

## Repositórios

| Tarefa | Comando |
|---|---|
| Listar | `renet repository list` |
| Detalhes | `renet repository status --name {uuid}` |
| Criar | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Iniciar (montar e depois `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Parar (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (instantâneo, copy-on-write) | `renet repository fork --name {uuid} --tag {tag}` |
| Aumentar em execução | `renet repository expand --name {uuid} --size 4G` |
| Eliminar com todos os dados | `renet repository delete --name {uuid} --network-id {id}` |

## Compose e Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Execute o compose a partir do diretório que contém o `docker-compose.yml`.

## Estado

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemons

Cada repositório tem o seu próprio daemon Docker:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proxy

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

As rotas vêm das etiquetas dos contentores. Consulte [Rede](/pt/docs/networking).

## Checkpoints

Os checkpoints guardam o estado dos contentores em execução (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Backups

Use `rdc backup snapshot` e `rdc repo push` ou `rdc repo pull` em vez dos comandos `renet backup`, já que tratam das credenciais e da resolução de máquinas. Consulte [Cópia de Segurança e Restauro](/pt/docs/backup-restore).

## Manutenção

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Sandbox do sistema de ficheiros

As sessões SSH num repositório correm dentro de uma sandbox de sistema de ficheiros Landlock. O `renet sandbox-exec --detect` indica se o kernel a suporta.

## Hub

O `renet hub` instala e gere ambientes por utilizador. Consulte [Hub](/pt/docs/hub).

## Relacionado

- [Referência do Servidor](/pt/docs/server-reference)
- [Referência do Servidor: armazenamento](/pt/docs/server-reference-storage)
- [rdc vs renet](/pt/docs/rdc-vs-renet)
