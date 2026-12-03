---
title: "Monitorização: Saúde do Armazenamento e Scrub"
description: "Leia o relatório de saúde do armazenamento para a quota, o espaço partilhado e recuperável, e verifique o scrub semanal do BTRFS."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: pt
sourceHash: "6f258ffac35d97e0"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Monitorização: saúde do armazenamento e scrub

Os repositórios são imagens BTRFS esparsas, e os forks partilham blocos com o original. O relatório de saúde do armazenamento mostra o que cada repositório custa realmente ao pool, e o scrub semanal deteta corrupção silenciosa.

## Relatório de saúde do armazenamento

```bash
rdc machine status server-1 --storage-health
```

| Coluna | Significado |
|---|---|
| Quota | Tamanho máximo a que o repositório pode crescer |
| Allocated | O que a imagem ocupa no pool agora |
| Unique | Dados pertencentes apenas a este repositório |
| Shared | Blocos reutilizados com outros repositórios através de reflinks |
| Reclaimable | Espaço alocado que já não é usado; o [`rdc repo trim`](/pt/docs/repositories-storage#reclaim-space-with-trim) devolve-o. `-` quando desmontado |
| Discards | Se o volume encriptado deixa passar os discards |
| Divergence | Parte da imagem exclusiva deste repositório |
| Frag | Extensões por GB; informativo |

A quota e a alocação diferem de propósito. Um repositório com 20 GB de quota que guarda 6 GB custa ao pool cerca de 6 GB, pelo que a quota total pode exceder o tamanho do pool.

Por baixo da tabela, um resumo do pool mostra o nível de ocupação e quanto espaço os snapshots de backup fixam. Enquanto um backup corre, o seu snapshot continua a referenciar blocos partilhados, pelo que as eliminações e os trims libertam menos espaço até o ciclo terminar. Os snapshots obsoletos de backups interrompidos são removidos automaticamente, ou com `rdc machine prune`. Um segundo resumo dá o tamanho virtual, os dados únicos, os dados partilhados e a eficiência. Uma eficiência próxima de 100% é normal com muitos forks de um mesmo original.

A análise demora entre 5 e 15 segundos.

### Sobre a fragmentação

A coluna Frag conta as extensões da imagem copy-on-write, pelo que aparece alta com cargas de bases de dados e contentores e não prevê a velocidade de leitura em SSD. Deliberadamente, não existe nenhum comando de desfragmentação: desfragmentar deixa de partilhar os forks e os snapshots e pode inflacionar a utilização do pool. Consulte [o benchmark](/en/blog/i-benchmarked-btrfs-fragmentation).

## Scrub semanal

Cada máquina executa um scrub BTRFS semanal, ao domingo às 02:00 na hora da máquina, com um atraso aleatório até uma hora, com prioridade de E/S ociosa. Conte com cerca de 8 minutos por 100 GB em SSD. O temporizador é instalado automaticamente depois de uma atualização do renet.

O último resultado aparece como `scrub_status` em `rdc machine status server-1 --system --output json`.

| Estado | Significado |
|---|---|
| `ok` | O último scrub não encontrou erros |
| `never_run` | O temporizador acabou de ser instalado |
| `overdue` | O último scrub foi há mais de 14 dias |
| `errors_found` | Incompatibilidades de somas de verificação; consulte `total_errors` e `uncorrectable` |
| `failed` | O scrub terminou com um erro |

Os blocos incorrigíveis não podem ser reparados, porque o BTRFS de um só disco não tem uma segunda cópia. Restaure o repositório afetado a partir do último backup ([Cópia de segurança e restauro](/pt/docs/backup-restore)).

### Executar um scrub agora

Depois de uma falha de energia ou de uma migração de disco:

```bash
rdc term connect server-1 -c "sudo renet maintenance scrub --datastore /mnt/rediacc"
```

## Relacionado

- [Monitorização](/pt/docs/monitoring)
- [Repositórios](/pt/docs/repositories)
- [Limites](/pt/docs/limits)
