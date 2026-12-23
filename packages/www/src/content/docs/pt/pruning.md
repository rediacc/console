---
title: "Limpeza"
description: "Remova artefactos órfãos do datastore, imagens de repositórios desconhecidos e restos da configuração local para recuperar espaço em disco e manter o estado coerente."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: pt
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Limpeza

A limpeza remove o estado que já não corresponde a um recurso ativo. Dois comandos cobrem dois âmbitos, e cada um corre sem o outro. Ambos aplicam as alterações por omissão, por isso execute primeiro `--dry-run`.

| Comando | Limpa |
|---|---|
| `rdc machine prune <machine>` | Artefactos do datastore na máquina e, opcionalmente, imagens de repositórios órfãs ou desconhecidas |
| `rdc config prune` | Restos na configuração local: cache de certificados, arquivos expirados, referências soltas |

Os snapshots no armazenamento de chunks não são limpos aqui. O servidor limpa-os ao abrigo de uma [política de retenção](/pt/docs/backup-restore-retention). Para recuperar espaço dentro de repositórios ativos, use o [`rdc repo trim`](/pt/docs/repositories-storage#reclaim-space-with-trim).

## Limpeza da máquina

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

A execução base limpa o que os repositórios eliminados deixam para trás: diretórios de montagem vazios, ficheiros de bloqueio obsoletos, snapshots de execuções de backup terminadas à força, sandboxes órfãs do VS Code, cadeias de firewall órfãs e entradas órfãs de `authorized_keys` SSH de repositórios que já não estão ativos. Algumas categorias expõem outras, pelo que uma segunda execução apanha a cascata. Um datastore limpo termina a simulação com `No orphaned resources found. Datastore is clean.`

### Eliminar imagens de repositórios

Duas opções por adesão eliminam também imagens de repositórios. Ambas verificam primeiro: um repositório montado ou em execução na máquina é reportado e ignorado, e o `--force-delete-mounted` substitui isso.

- O `--orphaned-repos` é grosseiro. Elimina todas as imagens ausentes de todos os ficheiros de configuração em `~/.config/rediacc/`, incluindo os forks feitos por outras ferramentas.
- O `--prune-unknown` é cirúrgico, e a escolha para a limpeza de rotina. Elimina apenas as imagens que não estão em nenhuma configuração e não têm marca de fork no espelho de estado da máquina.

### Fase 3: `--prune-unknown` (cirúrgico)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Os repositórios criados antes de existir o espelho de estado e não montados de novo desde então aparecem como `unknown` em `rdc repo list -m`, sejam eles o que forem. Reveja a simulação antes de eliminar.

## Limpeza da configuração

O `rdc config prune` trabalha apenas sobre o ficheiro de configuração local, sem SSH. Limpa três grupos:

1. **Entradas da cache de certificados** cujo repositório, máquina ou GUID já não está na configuração.
2. **Repositórios arquivados expirados**, eliminados há mais de 90 dias. As entradas mais recentes são mantidas e reportadas com os dias restantes, porque cada uma contém a chave de disco que abre os backups do seu repositório.
3. **Referências soltas**: uma máquina associada a uma estratégia que já não existe, e filtros de estratégias que indicam um repositório que já não existe.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opção | Efeito |
|------|--------|
| `--purge-archived` | Elimina todos os repositórios arquivados com a sua chave de disco, independentemente da tolerância. Os backups destes repositórios deixarão de poder ser abertos. Pergunta antes e recusa agentes |
| `--orphan-repos` | Remove as entradas de repositórios colocadas em nenhuma máquina. As suas credenciais perdem-se para sempre, por isso execute primeiro `rdc config reconcile` |
| `--gone-machine-repos` | Arquiva as entradas colocadas numa máquina que já não está na configuração. Seleciona apenas este grupo |

Os recursos ativos, as credenciais, o bloco da conta e os known hosts nunca são tocados.

## Migração: preenchimento do espelho de estado

O espelho por trás do `--prune-unknown` é escrito no momento do fork e a cada gravação do estado de um repositório, pelo que um repositório antigo nunca montado de novo não tem nenhum. O preenchimento é uma tarefa do operador na máquina: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Segurança

- **Várias configurações.** O `--orphaned-repos` lê todos os ficheiros de configuração, pelo que um repositório em `production.json` sobrevive a uma limpeza feita contra `staging.json`. Uma configuração desatualizada perde essa proteção.
- **Entradas arquivadas.** Um repositório removido com `--archive-config` pode ser restaurado com `rdc repo admin archive restore <guid>` durante 90 dias, o tempo em que os seus backups são mantidos. Depois, ambos os comandos de limpeza eliminam a entrada.
- **Período de tolerância das imagens.** O `rdc machine prune --orphaned-repos` deixa a imagem de um repositório arquivado na máquina durante 7 dias. O `--grace-days` prevalece sobre `defaults.pruneGraceDays`, que prevalece sobre 7. Defina o valor predefinido com `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Isso não encurta os 90 dias.

## Relacionado

- [Retenção e armazenamento](/pt/docs/backup-restore-retention)
- [Repositórios](/pt/docs/repositories)
- [Transferência de Backups](/pt/docs/backup-download)
