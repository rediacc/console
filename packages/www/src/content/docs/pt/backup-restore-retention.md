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
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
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

Um único snapshot elimina-se com `rdc backup snapshots delete my-app <snapshot-id>`. Os dados que só ele usava são removidos 7 dias depois do [atraso das eliminações](#delayed-destruction). Um snapshot de um fork é recusado sob o nome da sua aplicação, por isso indique o fork, como `my-app:test`. Quando o repositório de um snapshot já não está na configuração, é uma pessoa que o elimina num terminal, escrevendo o seu id.

## Depois de um repositório ser eliminado

| Eliminado | Os seus backups na nuvem |
|---------|-------------------|
| Uma aplicação, por uma pessoa que o aprova com uma chave de acesso | Ficam como estão até 7 dias depois de a máquina deixar de guardar o disco, ou até terminar o [atraso das eliminações](#delayed-destruction), se for mais tarde. Depois, os 3 mais recentes de cada stream são mantidos durante 90 dias e a seguir expiram |
| Uma aplicação, por um script ou uma IA, ou sem essa aprovação | Ficam e contam para a quota do plano até uma pessoa os eliminar |
| Uma aplicação, com `rdc repo delete my-app --now --purge-backups` | São todos eliminados quando o atraso termina, também os dos seus forks. Só uma pessoa o pode fazer. Num script, a aplicação é eliminada, os seus backups ficam e o comando termina com um erro que indica o comando com que uma pessoa os pode eliminar |
| Um fork | Ficam e contam para a quota do plano até uma pessoa os eliminar ou a política de retenção da aplicação os remover |

A máquina guarda o disco de uma aplicação pelo menos 7 dias, ou não o guarda de todo com `--now`.

Os snapshots de um fork eliminado são guardados com os da sua aplicação. É uma pessoa que os elimina um a um, como acima. O `rdc backup purge my-app` elimina-os todos em conjunto, com todos os backups da aplicação, quando termina o atraso das eliminações.

### A aplicação já foi eliminada

Depois de uma eliminação com `--now`, o `rdc backup purge my-app` continua a funcionar. Depois de qualquer outra eliminação, o nome da aplicação já não está na configuração, por isso os seus backups eliminam-se pelo id:

```bash
rdc backup purge --lineage <id>
```

1. Copie o comando com o id do resultado da eliminação, ou execute `rdc backup purge my-app`, que o indica. O `rdc backup usage` também lista os ids.
2. Escreva o id mais uma vez quando o comando o pedir.
3. Para anular antes de o atraso terminar, execute o mesmo comando com `--cancel`.

Quando ainda há forks da aplicação na configuração, os backups deles também são eliminados, e só uma pessoa num terminal o pode fazer. Sem os seus backups, uma aplicação ainda pode ser recuperada com `rdc repo undelete` enquanto a sua máquina guardar o disco.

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
