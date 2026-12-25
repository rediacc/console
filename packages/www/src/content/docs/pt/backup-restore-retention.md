---
title: "Retenção e Armazenamento de Backups"
description: "Declare quanto histórico de snapshots manter, atrase os pedidos destrutivos e consulte o armazenamento ativo e em espera."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: pt
sourceHash: "d9a509cf877e79ad"
sourceCommit: "40f8fc93310ad83b65425f5bbaf96d61ceaf756e"
---

# Retenção e Armazenamento de Backups

O servidor aplica a retenção sobre o armazenamento de chunks, pelo que não é preciso nenhuma limpeza no cliente. Uma política pertence a uma linhagem de repositório: um repositório e os seus forks partilham um histórico, e uma política definida sobre o nome abrange a família. Cada stream de backup (um repositório numa máquina) é também protegida por si, pelo que a retenção nunca remove os snapshots mais recentes de uma stream nem a sua âncora atual, e um fork que limpe o seu histórico não pode consumir o mínimo de outra stream.

Sem política declarada, aplica-se um valor predefinido do servidor ou do plano.

## Declarar uma política

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Consulte a política em vigor e a sua origem com `rdc backup retention my-app`.
2. Execute `preview` para ver o que a próxima limpeza eliminaria e o espaço que libertaria. Nada é eliminado.
3. Execute `set` com pelo menos uma regra. O `set` substitui todas as regras, por isso passe a política completa de cada vez, e um `set` sem regras é recusado.
4. Execute `clear` para voltar ao valor predefinido. Nunca significa não manter nada, nem manter tudo.

| Regra | Mantém |
|------|-------|
| `--keep-last <n>` | Os snapshots mais recentes |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | O snapshot mais recente de cada um desses períodos |
| `--keep-within <duration>` | Todos os snapshots dentro desse intervalo a contar do mais recente da stream, como `24h` |
| `--stream <id>` | Aplica a política a uma stream |

Uma estratégia pode levar a política dos seus repositórios: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, e `--retention none` remove-a. Os snapshots que passam nas verificações também ficam protegidos, consulte [Verificar e reparar](/pt/docs/backup-restore-verify).

Um único snapshot elimina-se com `rdc backup snapshots delete my-app <snapshot-id>`, e os dados que só ele usava são libertados pela recolha de lixo seguinte. Um snapshot de um fork é recusado sob o nome da sua aplicação, por isso indique o fork, como `my-app:test`. Quando o repositório de um snapshot já não está na configuração, é uma pessoa que o elimina num terminal, escrevendo o seu id. O mesmo se aplica a `rdc backup purge --lineage <id>` quando da aplicação só restam forks.

## Destruição atrasada

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Com uma janela de `D` dias (0 a 30), a eliminação de um snapshot, a purga de um repositório (`rdc backup purge`) e uma alteração de retenção que mantém menos esperam `D` dias, e podem ser desfeitas até lá com `undelete` ou `purge --cancel`. Um snapshot eliminado continua a restaurar enquanto espera, e o proprietário e os administradores são notificados de imediato. Uma alteração que mantém mais aplica-se logo. Os bytes são removidos `D + 7` dias depois do pedido.

Limites: a janela é imposta pelo servidor da conta, não pelo armazenamento de objetos, pelo que isto não é armazenamento WORM. Não protege contra um proprietário ou administrador que aguarde o prazo, nem contra a perda do próprio armazenamento quando existe um único destino.

## Armazenamento ativo e em espera

O `rdc backup usage` indica dois valores. O ativo é o que os snapshots mantidos conseguem restaurar, e só ele conta para a quota do plano. O em espera é o armazenamento que nenhum snapshot mantido nomeia, retido durante 7 dias de tolerância antes da eliminação e não cobrado.

O armazenamento em espera tem um teto de duas vezes a quota do plano. Acima do teto, uma stream que fez commit há menos de 60 minutos vê recusado um novo envio até este esvaziar, e a execução conta como objetivo falhado. Uma stream que corra de hora a hora ou mais devagar nunca é recusada. O `rdc backup reconcile --check` compara o registo de bytes guardados com o armazenamento e termina com 1 se houver diferença.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Limpeza](/pt/docs/pruning)
- [Destinos de Backup](/pt/docs/backup-destinations)
