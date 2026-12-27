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
sourceHash: "8207245f4d8e46db"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

O registo continua quando um contentor é removido e é criado um novo. Limite o seu tamanho com o `logrotate`:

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

Os data-roots por utilizador acumulam-se em anfitriões de longa duração. Pré-visualize e depois remova aqueles cujo daemon já não existe e que são mais antigos do que o limiar (30 dias por omissão). As imagens que contêm também são removidas:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Para o executar diariamente, agende o segundo comando com o agendador do anfitrião, como o cron. `--max-age` aceita horas, dias ou semanas, como `12h`, `30d` ou `2w`, mas não `0`.

## Parar o ambiente de um utilizador

O [painel](#dashboard) tem um botão **Stop** em cada ambiente. Os utilizadores param os seus próprios ambientes. Um administrador vê todos os ambientes e pode parar qualquer um. Parar termina os processos em execução. O espaço de trabalho e a pasta pessoal mantêm-se, exceto no [modo efémero](/pt/docs/hub-configuration#ephemeral-mode).

Para designar administradores, defina `HUB_ADMIN_USERS` em `hub/.env` com os nomes de utilizador deles, separados por vírgulas, e reinicie o Hub na máquina:

```bash
sudo systemctl restart rediacc-hub
```

O reinício não pára os ambientes, e os utilizadores mantêm a sessão iniciada.

O root também pode trabalhar na máquina do Hub, sem iniciar sessão. Quando o Hub escuta numa porta diferente de 7112, acrescente `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

A remoção de um utilizador no fornecedor produz efeito no início de sessão seguinte. `signout` termina o acesso de imediato e fecha os terminais abertos, mas o ambiente continua em execução até `stop` ou até ao tempo limite de inatividade. Termine a sessão de um utilizador antes de parar o ambiente, porque o pedido seguinte de um utilizador com sessão iniciada volta a arrancá-lo.

`HUB_ADMIN_USERS`, os três comandos e `--max-age` em dias ou semanas precisam de um agente Rediacc mais recente do que 4.0.1. `rdc machine setup <machine>` atualiza-o.

## Relacionado

- [Hub](/pt/docs/hub)
- [Configuração do Hub](/pt/docs/hub-configuration)
- [OAuth do Hub](/pt/docs/hub-oauth)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
