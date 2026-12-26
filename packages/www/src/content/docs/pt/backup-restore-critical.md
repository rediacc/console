---
title: "Backups de Nível Crítico"
description: "Declare um objetivo de proteção para um repositório que deve perder minutos em vez de um dia, coloque a aplicação em repouso com um hook e ajuste o tamanho da célula."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: pt
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Backups de Nível Crítico

Um repositório que deve perder minutos em vez de um dia declara um objetivo de proteção. Os snapshots passam então a correr numa cadência curta, só as células alteradas são enviadas e a conta vigia o objetivo.

## Declarar um objetivo

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Meça quanto o repositório muda com `rdc backup churn`. O resultado dá uma projeção e uma recomendação de tamanho de célula.
2. Declare o objetivo para um repositório com `--repo-rpo <repo>=<duration>`, ou para todos os repositórios que a estratégia abrange com `--rpo <duration>` (pelo menos `5m`, `none` limpa-o).
3. Leia a estimativa de custo mensal que o comando imprime. Um repositório sem medição é recusado até o `churn` ter corrido, ou até ser passado `--no-estimate`. O `--dry-run` mostra a alteração sem a escrever.

O objetivo é uma janela de perda: o tempo entre a última alteração que um restauro consegue recuperar e uma falha, incluindo o tempo de envio. Uma execução que termine depois do objetivo é uma falha mesmo quando o snapshot tem êxito. O `rdc machine health` mostra o valor alcançado junto ao objetivo.

Um repositório sem alterações regista uma execução `unchanged` em vez de um novo snapshot. Cada execução tem um prazo, pelo que uma execução bloqueada é terminada e conta como falha. Os repositórios de uma máquina partilham um único espaço de execução.

## Alertas de objetivo falhado

Uma stream com objetivo envia o seu próprio alerta quando a execução seguinte está atrasada ou as suas últimas três execuções falharam, no máximo uma vez por stream a cada 6 horas. O alerta indica o objetivo, o valor alcançado e o motivo. A deteção corre de hora a hora, pelo que um alerta pode chegar até uma hora depois da falha. Uma stream sem objetivo continua no resumo diário.

## Hook de pré-backup

Um repositório pode colocar a sua aplicação em repouso em torno do congelamento com duas funções opcionais do Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Numa execução a quente, o `backup_prepare` corre, o sistema de ficheiros é congelado e o `backup_finish` corre sempre depois, mesmo após um prepare falhado. O envio só começa depois de o `backup_finish` terminar, pelo que a aplicação nunca fica retida durante o envio. Cada função tem um limite de 30 segundos por omissão (300 no máximo) e é terminada além disso. Um snapshot que usou o hook fica registado como `app-quiesced`, e um sem ele como `crash-consistent`. Uma execução a frio nunca usa o hook.

O hook é código do repositório e corre sem as credenciais de backup. Um hook que falha ou excede o tempo fica registado e reportado, e um finish que excedeu o tempo gera um alerta imediato porque a aplicação pode continuar em repouso.

## Tamanho da célula

A célula predefinida é de 4 MiB. Um repositório com pequenas escritas dispersas, como um armazém de correio, envia muito menos bytes com 1 MiB, enquanto escritas grandes e agrupadas não ganham nada com uma célula menor. O `rdc backup churn` recomenda um tamanho, e o `--repo-cell-size mail=1M` aplica-o no `strategy set`.

Mudar o tamanho da célula volta a semear o repositório: todas as células são enviadas de novo, são cobradas como ativas até a retenção largar a cadeia antiga, e os forks na grelha antiga deixam de deduplicar. Uma execução agendada nunca altera a grelha por si. Um tamanho que dividisse a imagem em mais de 262 144 células é recusado.

## Relacionado

- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
- [Backups agendados](/pt/docs/backup-restore-schedules)
- [Verificar e reparar](/pt/docs/backup-restore-verify)
