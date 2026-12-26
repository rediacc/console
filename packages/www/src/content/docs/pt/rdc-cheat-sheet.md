---
title: Guia Rápido da CLI RDC
description: "Referência rápida dos comandos rdc usados em todas as implementações. Acrescente --help a qualquer comando para ver o conjunto completo de opções."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: pt
sourceHash: "8ad1b19a5069fd5c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

# Guia Rápido da CLI RDC

Os comandos que surgem em todas as implementações, agrupados por tarefa. Um repositório é indicado por uma ref: `name`, `name:tag` para um fork, opcionalmente `name@machine`. Os comandos de backup e migração estão no [Guia Rápido de Backups](/pt/docs/rdc-cheat-sheet-backup). Execute qualquer comando com `--help` para ver todas as opções.

## Ciclo de vida do repositório

| Comando | Descrição |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Cria um repositório |
| `rdc repo up <repo>` | Monta e implementa um repositório |
| `rdc repo down <repo>` | Pára um repositório; `--unmount` também o bloqueia |
| `rdc repo list [-m <machine>]` | Lista os repositórios |
| `rdc repo fork <repo> --tag <tag>` | Fork quase instantâneo que partilha os dados não alterados; `--up` inicia-o |
| `rdc repo promote <repo>:<tag>` | Promove um fork validado para produção |
| `rdc repo resize <repo> --size <size>` | Redimensiona um repositório parado; `repo expand` aumenta um em execução |
| `rdc repo delete <repo>` | Elimina um repositório |

## Segredos por repositório

Credenciais de implementação só de escrita. O `get` devolve um digest, nunca o valor. Os forks não herdam segredos, por isso defina-os explicitamente no fork. Consulte [Repositórios](/pt/docs/repositories-secrets).

| Comando | Descrição |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Cria um segredo, com o valor lido do stdin; `--mode env\|file` escolhe a entrega |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Retira um segredo, com o seu valor lido do stdin como prova; depois defina o novo. `--rotate-secret` dispensa a verificação e é auditado |
| `rdc repo secret list <repo>` | Nomes e modos de entrega |
| `rdc repo secret get <repo> --key <KEY>` | Digest e modo |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | Elimina um segredo |

## Máquinas

| Comando | Descrição |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Regista uma máquina |
| `rdc machine setup <machine>` | Aprovisiona uma máquina |
| `rdc machine status <machine>` | Estado completo; acrescente `--system`, `--containers`, `--repositories`, `--services`, `--network` ou `--block-devices` para restringir |
| `rdc machine prune <machine>` | Remove recursos órfãos; `--dry-run` pré-visualiza |
| `rdc machine deprovision <machine>` | Destrói uma máquina aprovisionada na nuvem |

## Terminal, contentores e sincronização

| Comando | Descrição |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Shell numa máquina, ou dentro de um repositório |
| `rdc term connect <repo> -c "<command>"` | Executa um comando e termina |
| `rdc repo sync upload <repo> --local <paths...>` | Envia ficheiros ou diretórios |
| `rdc repo sync download <repo> --local <dir>` | Transfere um diretório |
| `rdc repo logs <repo> -c <container> --follow` | Transmite os registos de um contentor |
| `rdc repo exec <repo> -c <container> -- <command>` | Executa um comando num contentor; `-i` para uma shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Reencaminha uma porta de um contentor |
| `rdc vscode connect <repo>` | Sessão SSH remota; `--browser` serve o editor num navegador |

## Configuração

| Comando | Descrição |
|---------|-------------|
| `rdc config init <name>` | Cria uma configuração com nome |
| `rdc config list` | Lista as configurações; `show` e `current` inspecionam |
| `rdc --config <name> <command>` | Executa com uma configuração com nome |
| `rdc doctor` | Verifica a toolchain e a configuração |

## Feedback

| Comando | Descrição |
|---------|-------------|
| `rdc feedback report --last` | Pré-visualiza um relatório do comando falhado mais recente; `--yes` envia-o |
| `rdc feedback list` | Acompanha os relatórios |

## Relacionado

- [Guia Rápido de Backups](/pt/docs/rdc-cheat-sheet-backup)
- [Referência da CLI](/pt/docs/cli-application)
- [Ferramentas](/pt/docs/tools)
- [Resolução de Problemas](/pt/docs/troubleshooting)
