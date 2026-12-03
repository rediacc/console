---
title: "Operações do Hub"
description: "Monitorize os ambientes do Hub com o painel e o registo de auditoria e limpe os dados abandonados por utilizador."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: pt
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Operações do Hub

Esta página trata das tarefas do dia a dia de um Hub em execução: o painel, o registo de auditoria e a limpeza dos dados de utilizadores abandonados. Para a instalação, consulte [Hub](/pt/docs/hub).

## Painel

Cada utilizador tem um painel em `/_hub/dashboard` no domínio do Hub. Mostra os ambientes em execução com o seu estado e modelo, ligações de um clique para cada rota, temporizadores de inatividade e, por utilizador, a utilização de disco e o número de contentores e de imagens. As estatísticas atualizam-se cerca de cada 30 segundos.

## Registo de auditoria

Cada evento de contentor ou de imagem iniciado por um utilizador num daemon por utilizador (create, start, stop, destroy, kill, pull, push) é acrescentado como uma linha JSON em `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

O registo continua através do checkpoint e do restauro. Limite o seu tamanho com o `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Limpar dados abandonados

Os data-roots por utilizador acumulam-se em anfitriões de longa duração. Pré-visualize e depois remova aqueles cujo daemon já não existe e que são mais antigos do que o limiar (30 dias por omissão):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Para o executar diariamente, agende o comando com um temporizador systemd (`OnCalendar=daily`, `Persistent=true`) cujo serviço execute o segundo comando.

## Parar o ambiente de um utilizador

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Relacionado

- [Hub](/pt/docs/hub)
- [Configuração do Hub](/pt/docs/hub-configuration)
- [OAuth do Hub](/pt/docs/hub-oauth)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
