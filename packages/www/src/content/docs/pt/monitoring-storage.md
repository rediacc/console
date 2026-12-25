---
title: "Monitorização: Saúde do Armazenamento e Scrub"
description: "Leia o relatório de saúde do armazenamento para a quota, o espaço partilhado e recuperável, e verifique o scrub semanal de integridade do datastore."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: pt
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitorização: saúde do armazenamento e scrub

Um repositório só ocupa disco pelos dados que guarda, e os forks partilham com o original os dados que não mudaram. O relatório de saúde do armazenamento mostra o que cada repositório custa realmente ao pool, e o scrub semanal deteta corrupção silenciosa.

## Relatório de saúde do armazenamento

```bash
rdc machine status server-1 --storage-health
```

| Coluna | Significado |
|---|---|
| Quota | Tamanho máximo a que o repositório pode crescer |
| Allocated | O que o repositório ocupa no pool agora |
| Unique | Dados pertencentes apenas a este repositório |
| Shared | Dados partilhados com forks e outros repositórios relacionados |
| Reclaimable | Espaço alocado que já não é usado; o [`rdc repo trim`](/pt/docs/repositories-storage#reclaim-space-with-trim) devolve-o. `-` quando desmontado |
| Discards | Se o espaço libertado dentro do repositório volta ao pool |
| Divergence | Parte do repositório que lhe é exclusiva |
| Frag | Índice de fragmentação; informativo |

A quota e a alocação diferem de propósito. Um repositório com 20 GB de quota que guarda 6 GB custa ao pool cerca de 6 GB, pelo que a quota total pode exceder o tamanho do pool.

Por baixo da tabela, um resumo do pool mostra o nível de ocupação e quanto espaço os snapshots de backup fixam. Enquanto um backup corre, o seu snapshot continua a referenciar dados partilhados, pelo que as eliminações e os trims libertam menos espaço até o ciclo terminar. Os snapshots obsoletos de backups interrompidos são removidos automaticamente, ou com `rdc machine prune`. Um segundo resumo dá o tamanho virtual, os dados únicos, os dados partilhados e a eficiência. Uma eficiência próxima de 100% é normal com muitos forks de um mesmo original.

A análise demora entre 5 e 15 segundos.

### Sobre a fragmentação

A coluna Frag aparece alta com cargas de bases de dados e contentores e não prevê a velocidade de leitura em SSD. Deliberadamente, não existe nenhum comando de desfragmentação: desfragmentar impediria os forks e os snapshots de partilhar dados e pode inflacionar a utilização do pool.

## Scrub semanal

Cada máquina executa semanalmente um scrub de integridade do seu datastore, ao domingo às 02:00 na hora da máquina, com um atraso aleatório até uma hora, com prioridade de E/S ociosa. Conte com cerca de 8 minutos por 100 GB em SSD. O agendamento é configurado automaticamente quando o agente Rediacc é instalado ou atualizado.

O último resultado aparece como `scrub_status` em `rdc machine status server-1 --system --output json`.

| Estado | Significado |
|---|---|
| `ok` | O último scrub não encontrou erros |
| `never_run` | O scrub está agendado mas ainda não foi executado |
| `overdue` | O último scrub foi há mais de 14 dias |
| `errors_found` | Incompatibilidades de somas de verificação; consulte `total_errors` e `uncorrectable` |
| `failed` | O scrub terminou com um erro |

Os blocos incorrigíveis não podem ser reparados, porque um datastore de um só disco não tem uma segunda cópia. Restaure o repositório afetado a partir do último backup ([Cópia de segurança e restauro](/pt/docs/backup-restore)).

### Executar um scrub agora

Depois de uma falha de energia ou de uma migração de disco:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

O comando termina quando o scrub está concluído e não imprime nenhum resultado. Leia o resultado em `scrub_status`.

## Relacionado

- [Monitorização](/pt/docs/monitoring)
- [Repositórios](/pt/docs/repositories)
- [Limites](/pt/docs/limits)
