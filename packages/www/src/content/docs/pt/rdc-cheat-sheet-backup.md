---
title: Guia Rápido de Backups
description: "Referência rápida dos comandos rdc de backup, restauro, retenção, agendamento e migração."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: pt
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Guia Rápido de Backups

Comandos para snapshots, restauros, retenção, agendas e para mover repositórios entre máquinas. Os snapshots vão para o armazenamento de chunks, que precisa de um servidor de conta e de um repositório licenciado. Execute qualquer comando com `--help` para ver todas as opções. Os comandos gerais estão no [Guia Rápido da CLI RDC](/pt/docs/rdc-cheat-sheet).

## Snapshots e restauro

| Comando | Descrição |
|---------|-------------|
| `rdc backup snapshot <repo>` | Envia um snapshot: primeiro o inventário completo, depois os dados alterados |
| `rdc backup snapshot <repo> --dry-run` | Indica o que seria enviado |
| `rdc backup manifests <repo> -o json` | Lista os snapshots guardados com o respetivo repositório e máquina |
| `rdc backup browse <repo>` | Lista os ficheiros que um repositório contém |
| `rdc backup verify <repo>` | Verifica o backup face ao armazenamento de chunks |
| `rdc backup usage` | Bytes guardados face à quota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Restaura um snapshot com um novo nome e inicia-o |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Elimina um snapshot; a recolha de lixo seguinte liberta os seus dados |

## Retenção

| Comando | Descrição |
|---------|-------------|
| `rdc backup retention <repo>` | Mostra a política aplicada a uma linhagem de repositório |
| `rdc backup retention preview <repo>` | Mostra o que a próxima limpeza eliminaria |
| `rdc backup retention set <repo> --keep-daily 7` | Declara uma política; `--stream <id>` limita-a a uma stream |
| `rdc backup retention clear <repo>` | Remove a política, pelo que todos os snapshots são mantidos |

## Estratégias e agendas

Uma estratégia associa um destino, uma agenda e um modo. O `backup schedule` implementa as estratégias associadas numa máquina como temporizadores.

| Comando | Descrição |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Cria ou atualiza uma estratégia |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Inspeciona ou elimina estratégias |
| `rdc backup schedule -m <machine>` | Implementa as estratégias; `--dry-run` pré-visualiza os temporizadores |
| `rdc backup run [<name>] -m <machine>` | Executa as estratégias agora |
| `rdc backup status [<name>] -m <machine>` | Estado dos temporizadores, resultados recentes e repositórios cujo backup parou |
| `rdc backup cancel [<name>] -m <machine>` | Cancela os backups em execução |

## Mover repositórios entre máquinas

| Comando | Descrição |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copia para outra máquina como artefacto de backup |
| `rdc repo pull <repo>@<machine> --from <machine>` | Obtém de outra máquina; `--up` inicia-o |
| `rdc repo migrate <repo> --to <machine>` | Move um repositório e atualiza o DNS |
| `--checkpoint` | Não é aceite nesta versão. A aplicação arranca a partir do seu disco |
| `--provision <provider>` | Cria o destino num fornecedor de nuvem |
| `--bwlimit <limit>` | Limita a largura de banda da transferência, como `10M` |
| `--skip-dns` | No migrate: deixa o DNS inalterado |

Uma cópia enviada é um artefacto de backup. Arranque-a com `rdc backup restore`.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Destinos de Backup](/pt/docs/backup-destinations)
- [Guia Rápido da CLI RDC](/pt/docs/rdc-cheat-sheet)
