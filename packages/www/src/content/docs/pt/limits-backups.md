---
title: Limites e Quota de Backups
description: Limites de concorrência, retenção e quota de armazenamento dos backups do Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: pt
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# Limites e Quota de Backups

Os backups são limitados por regras de concorrência, pela política de retenção e por uma quota de armazenamento por subscrição.

## Limites

| Limite | Valor |
|---|---|
| Snapshots por repositório | Sem limite além da quota de armazenamento. Cada snapshot restaura de forma independente |
| Snapshots simultâneos de um repositório | 1. Uma segunda execução é ignorada, não colocada em fila. Execute-a de novo depois |
| Snapshots a frio simultâneos | 1 por datastore. Um segundo `rdc backup snapshot --cold` é recusado de imediato e não pára nada |
| Frequência de backup | Sem intervalo mínimo. Limite a velocidade de envio com `rdc backup strategy set <name> --bwlimit "6M"` |
| Backup entre máquinas | Suportado. O destino precisa de espaço suficiente no datastore |

## Retenção

Declare a retenção com `rdc backup retention set` e as opções `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` ou `--keep-within`. A retenção é aplicada no servidor. Pré-visualize uma política com `rdc backup retention preview`. O `rdc backup retention clear` remove a política, e volta a aplicar-se a predefinição do plano ou do servidor. Cada plano tem o seu próprio teto para estes valores.

## Quota de armazenamento

Os snapshots vão para armazenamento de chunks alojado, medido por subscrição em **bytes únicos físicos armazenados**: o que se mantém depois da deduplicação. Os snapshots que partilham dados, e os repositórios de uma mesma família de forks, contam esses dados uma só vez. A quota por plano está na [página de preços](/pt/pricing). Uma subscrição pode ter a sua própria substituição, por isso verifique o valor real:

```bash
rdc backup usage
```

As contas registadas (gratuitas) não têm armazenamento alojado e fazem backup para o seu próprio armazenamento S3.

A quota é verificada antes de os dados se moverem. Um snapshot que a excedesse é recusado quando a máquina pede para enviar. Ficar exatamente na quota é permitido, e um byte acima é recusado. Os envios ainda em curso contam como usados. Exceder a quota nunca elimina nada: os novos envios param e os snapshots existentes ficam.

## Quando uma subscrição caduca

O armazenamento de backups passa a só de leitura. Os snapshots existentes continuam legíveis, e nenhum novo é enviado. Quando um plano pago termina e a conta passa para o plano Gratuito, os dados são mantidos durante pelo menos **30 dias** e depois eliminados. Quando uma subscrição expira sem essa passagem, os dados são mantidos durante **60 dias**. Uma suspensão, por si só, não elimina nada. Um reembolso na subscrição suspende a eliminação.

As cópias de máquina para máquina feitas com `rdc repo push` não usam esta quota. Ficam no datastore de destino e são limitadas pelo seu espaço livre.

## Relacionado

- [Destinos de Backup](/pt/docs/backup-destinations)
- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Limites e Quotas](/pt/docs/limits)
