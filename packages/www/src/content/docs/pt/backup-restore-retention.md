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
sourceHash: "c50ad125a89c5353"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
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

1. Consulte a política em vigor e a sua origem com `rdc backup retention my-app`. Sem um nome, o comando lista apenas as políticas que foram definidas, com uma aplicação e os seus forks numa só linha.
2. Execute `preview` para ver o que a próxima limpeza eliminaria e o espaço que libertaria. Nada é eliminado.
3. Execute `set` com pelo menos uma regra. O `set` substitui todas as regras, por isso passe a política completa de cada vez, e um `set` sem regras é recusado.
4. Execute `clear` para voltar ao valor predefinido. Aplica-se então o valor predefinido, e este também elimina backups mais antigos. Com uma janela de eliminação atrasada, a alteração pode entrar em vigor mais tarde.

| Regra | Mantém |
|------|-------|
| `--keep-last <n>` | Os snapshots mais recentes |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | O snapshot mais recente de cada um desses períodos |
| `--keep-within <duration>` | Todos os snapshots dentro desse intervalo a contar do mais recente da stream, como `24h` |
| `--stream <id>` | Aplica a política a uma stream |

Uma estratégia pode levar a política dos seus repositórios: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, e `--retention none` remove-a. A política vai para as aplicações que a própria estratégia abrange. Uma estratégia que abrange apenas um fork não define nenhuma política, porque um fork partilha o histórico da sua aplicação. Pela mesma razão, uma política numa aplicação também remove backups antigos dos seus forks.

Quando duas estratégias com políticas diferentes abrangem a mesma aplicação, nenhuma das políticas é enviada, e o `rdc backup schedule` indica ambas as estratégias. Dê-lhes o mesmo `--retention`, retire a aplicação de uma delas ou defina uma política para a própria aplicação com `retention set`. Uma política que já esteja em vigor mantém-se até lá, e `rdc backup retention clear my-app` volta ao valor predefinido.

Os snapshots mais recentes que passaram numa verificação também ficam protegidos, consulte [Verificar e reparar](/pt/docs/backup-restore-verify).

Um único snapshot elimina-se com `rdc backup snapshots delete my-app <snapshot-id>`, e os dados que só ele usava são libertados pela recolha de lixo seguinte. Um snapshot de um fork é recusado sob o nome da sua aplicação, por isso indique o fork, como `my-app:test`. Quando o repositório de um snapshot já não está na configuração, é uma pessoa que o elimina num terminal, escrevendo o seu id. O mesmo se aplica a `rdc backup purge --lineage <id>` quando da aplicação só restam forks.

## Depois de um repositório ser eliminado

| Eliminado | Os seus backups na nuvem |
|---------|-------------------|
| Uma aplicação | Enquanto a sua máquina conserva o disco, pelo menos 7 dias, ficam como estão. Depois desse período e do [atraso das eliminações](#delayed-destruction), os snapshots mais recentes são mantidos durante 90 dias e depois expiram. Com `rdc repo delete my-app --now --purge-backups`, são todos eliminados quando o atraso termina |
| Um fork | Ficam e contam para a quota do plano até serem eliminados |

Os snapshots de um fork eliminado são guardados com os da sua aplicação. É uma pessoa que os elimina um a um, como acima. O `rdc backup purge my-app` elimina-os todos em conjunto, com todos os backups da aplicação, quando termina o atraso das eliminações.

## Destruição atrasada

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Com uma janela de `D` dias (0 a 30, 7 por omissão), a eliminação de um snapshot, a purga de um repositório (`rdc backup purge`) e uma alteração de retenção que mantém menos esperam `D` dias, e podem ser desfeitas até lá com `undelete` ou `purge --cancel`. Um snapshot eliminado continua a restaurar enquanto espera, e o proprietário e os administradores são notificados de imediato. Uma alteração que mantém mais aplica-se logo. Uma purga elimina os dados quando a janela termina. Após a eliminação de um snapshot ou uma alteração que mantém menos, os dados são removidos `D + 7` dias depois do pedido.

Limites: a janela é imposta pelo servidor da conta, não pelo armazenamento de objetos, pelo que isto não é armazenamento WORM. Não protege contra um proprietário ou administrador que aguarde o prazo, nem contra a perda do próprio armazenamento quando existe um único destino.

## Armazenamento ativo e em espera

O `rdc backup usage` indica dois valores. O ativo é o que os snapshots mantidos conseguem restaurar, e só ele conta para a quota do plano. O em espera é o armazenamento que nenhum snapshot mantido nomeia, retido durante 7 dias de tolerância antes da eliminação e não cobrado.

O armazenamento em espera tem um teto de duas vezes a quota do plano. Acima do teto, uma stream que fez commit há menos de 60 minutos vê recusado um novo envio até este esvaziar, e a execução falha o seu [objetivo de proteção](/pt/docs/backup-restore-critical). Uma stream que corra de hora a hora ou mais devagar nunca é recusada. O `rdc backup reconcile --check` compara o registo de bytes guardados com o armazenamento e termina com 1 se houver diferença.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Limpeza](/pt/docs/pruning)
- [Destinos de Backup](/pt/docs/backup-destinations)
