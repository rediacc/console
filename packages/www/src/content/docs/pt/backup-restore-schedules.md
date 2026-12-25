---
title: "Backups Agendados"
description: "Defina estratégias de backup com nome, associe-as a máquinas, implemente-as como agendamentos na máquina e execute, inspecione ou cancele backups."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: pt
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# Backups Agendados

Uma estratégia é uma agenda com nome, com um modo de backup, um limite de largura de banda opcional, filtros de repositórios e uma política de retenção. As estratégias são associadas a máquinas, e uma implementação transforma as associadas em temporizadores agendados na máquina.

Uma configuração comum é uma estratégia a quente de hora a hora para todos os repositórios mais uma a frio semanal para os repositórios que precisam de [snapshots consistentes com a aplicação](/pt/docs/backup-restore-cold). As células partilhadas são guardadas uma só vez.

## Definir uma estratégia

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| Opção | Efeito |
|--------|--------|
| `--destination <name>` | Uma etiqueta para o destino. Acrescente `--target <storeId>` para escolher um armazenamento, consulte [Destinos de Backup](/pt/docs/backup-destinations) |
| `--cron <expression>` | Agenda, como `"0 2 * * *"` |
| `--mode <hot\|cold>` | Modo de backup |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Limites de envio, de leitura de disco e de CPU. `none` limpa os dois últimos |
| `--include <repos>`, `--exclude <repos>` | Filtros separados por vírgulas. Definir um limpa o outro, e `none` limpa um filtro |
| `--retention <spec>` | Por exemplo `last=7,daily=7,weekly=4,monthly=6`. `none` remove-a |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Consulte [Backups de nível crítico](/pt/docs/backup-restore-critical) |
| `--enable`, `--disable` | Liga ou desliga a estratégia |

Sem `--include`, uma estratégia abrange todos os repositórios do datastore. Um nome simples abrange o repositório e os seus forks, e `name:tag` um fork. Os nomes desconhecidos são recusados quando a estratégia é guardada.

Liste e inspecione com `rdc backup strategy list` e `rdc backup strategy show <name>`. Remova com `rdc backup strategy remove <name>`, acrescente `--unbind` para a retirar de todas as máquinas, ou `--destination <name>` para remover apenas um destino.

## Associar e implementar

Uma estratégia associada a nenhuma máquina nunca é implementada. A associação altera apenas a configuração local, pelo que a máquina não é tocada até uma implementação.

1. Associe: `rdc backup strategy bind hourly-hot --machine server-1`. Desfaça com `unbind`.
2. Pré-visualize: `rdc backup schedule -m server-1 --dry-run`. Lista cada estratégia como `created`, `updated`, `unchanged` ou `removed`.
3. Implemente: `rdc backup schedule -m server-1`. Repita depois de cada alteração de estratégia ou de associação. Depois de a última estratégia ser desativada ou desassociada, este comando remove os temporizadores da máquina. Até lá, continuam a correr. O comando pergunta primeiro, porque isto para todos os backups agendados nessa máquina, e os temporizadores de outra configuração podem ter o mesmo aspeto. Um script confirma-o com `--adopt-origin`.

A implementação só toca nos agendamentos cujo conteúdo mudou, pelo que repeti-la não faz nada. Se estiver a correr um backup de uma estratégia prestes a mudar, a implementação pára com uma indicação para o cancelar ou passar `--force`, que aplica a alteração no ciclo seguinte sem terminar a execução. O `--reset-failed` limpa o registo da máquina de execuções falhadas anteriores depois de uma implementação bem-sucedida e está desativado por omissão, para que as falhas anteriores continuem visíveis para os alertas.

## Executar, inspecionar e cancelar

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

O `run` inicia um backup agora, mesmo sem temporizadores implementados. O `status` mostra os temporizadores, os resultados recentes e uma linha por destino, e nomeia todos os repositórios cujo próprio backup parou. Omita o nome da estratégia para atuar sobre todas.

## Manter os repositórios grandes fora das estratégias frequentes

Um repositório grande e totalmente regenerável, ou um cujo backup duraria mais do que o intervalo, pertence a uma estratégia semanal através de `--include`, já que um excesso de tempo descarta todos os disparos de temporizador durante ele ([Snapshots a frio](/pt/docs/backup-restore-cold)). Muitas vezes basta fazer backup apenas das fontes em bruto.

## Espaço do pool e interrupções

Cada execução trabalha a partir de um snapshot momentâneo do datastore, pelo que os dados são consistentes enquanto os repositórios continuam a escrever. Até a execução terminar, esse snapshot fixa blocos partilhados, pelo que as eliminações e os [trims](/pt/docs/repositories-storage#reclaim-space-with-trim) libertam menos espaço. O [relatório de saúde do armazenamento](/pt/docs/monitoring#storage-health) mostra quanto está fixado. Uma paragem ou reinício aborta a transferência, e a execução seguinte continua a partir das células já guardadas.

## Relacionado

- [Cópia de Segurança e Restauro](/pt/docs/backup-restore)
- [Destinos de Backup](/pt/docs/backup-destinations)
- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
