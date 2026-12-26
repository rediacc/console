---
title: "Referência do Servidor: Comandos"
description: "Os comandos rdc para repositórios, compose, daemons, proxy, estado, checkpoints e manutenção num servidor, e os poucos comandos executados no próprio servidor."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: pt
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Referência do Servidor: Comandos

Cada tarefa no servidor tem um comando `rdc` que se executa a partir da estação de trabalho, trata das credenciais e resolve a máquina. Alguns comandos correm no próprio servidor, dentro de um Rediaccfile ou numa shell de root aberta com `rdc term connect`. Execute qualquer comando com `--help` para ver todas as opções. Para os fluxos de trabalho, consulte [Referência do Servidor](/pt/docs/server-reference).

## Repositórios

| Tarefa | Comando |
|---|---|
| Listar | `rdc repo list -m server-1` |
| Detalhes | `rdc repo status my-app` |
| Criar | `rdc repo create my-app -m server-1 --size 2G` |
| Iniciar (montar e depois `up()`) | `rdc repo up my-app` |
| Parar (`down()`) | `rdc repo down my-app` |
| Fork (pronto em segundos, seja qual for o tamanho) | `rdc repo fork my-app --tag {tag}` |
| Aumentar em execução | `rdc repo expand my-app --size 4G` |
| Eliminar com todos os dados | `rdc repo delete my-app` |

## Compose e Docker

Dentro de um Rediaccfile, `up()` e `down()` iniciam e param os serviços com `renet compose`, um comando do agente Rediacc no servidor:

```bash
renet compose -- up -d
renet compose -- down
```

A partir da estação de trabalho, leia os logs e execute comandos num contentor com o `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Execute o compose a partir do diretório que contém o `docker-compose.yml`.

## Estado

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Cada repositório tem o seu próprio daemon Docker, que é iniciado e parado com o repositório:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

No servidor, `sudo renet proxy status`, `sudo renet proxy routes` e `sudo renet proxy health` informam sobre o proxy, as suas rotas e o estado de saúde delas. As rotas vêm das etiquetas dos contentores. Consulte [Rede](/pt/docs/networking).

## Checkpoints

Um checkpoint guarda o estado dos contentores em execução, para que um fork ou um restauro os possa retomar onde estavam. Capture um ao fazer o fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

O fork retoma os processos guardados no seu primeiro `rdc repo up`. A imagem de memória só é reposta se nada tiver sido executado no disco desde que foi captada. Caso contrário, a aplicação arranca a partir do seu disco, e o rdc indica-o. Consulte [Regras de Migração em Direto](/pt/docs/rules-of-rediacc-criu).

## Backups

Use `rdc backup snapshot` e `rdc repo push` ou `rdc repo pull`. Estes comandos tratam das credenciais e da resolução de máquinas. Consulte [Cópia de Segurança e Restauro](/pt/docs/backup-restore).

## Manutenção

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox do sistema de ficheiros

As sessões de shell abertas num repositório, com `rdc term connect my-app` ou `rdc vscode connect my-app`, ficam confinadas aos ficheiros desse repositório. O confinamento é aplicado pelo servidor, sem nada para configurar.

## Hub

O `renet hub` instala e gere ambientes por utilizador no servidor. Consulte [Hub](/pt/docs/hub).

## Relacionado

- [Referência do Servidor](/pt/docs/server-reference)
- [Referência do Servidor: armazenamento](/pt/docs/server-reference-storage)
- [A CLI e o agente do servidor](/pt/docs/cli-and-server-agent)
