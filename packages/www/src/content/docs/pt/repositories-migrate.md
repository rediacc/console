---
title: "Migrar um repositório"
description: "Migre em direto um repositório para outra máquina com o mínimo de indisponibilidade e limpe os restos depois de operações falhadas."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: pt
sourceHash: "b5faaa7a5979dccf"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Migrar um repositório

O `rdc repo migrate` move um repositório de uma máquina para outra enquanto este continua em execução. A indisponibilidade limita-se à sincronização final, normalmente de segundos a alguns minutos, consoante a velocidade a que os dados estão a ser escritos.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Como decorre uma migração

1. **Pré-cópia.** Os dados são transferidos enquanto o repositório continua a correr na origem.
2. **Comutação.** O repositório pára na origem, uma passagem final sincroniza as alterações restantes e o repositório arranca no destino.
3. **Mudança.** O encaminhamento passa a apontar para a nova máquina e o DNS é atualizado, a menos que se passe `--skip-dns`.

Por omissão, as imagens de origem são eliminadas depois de a mudança ter êxito. Passe `--keep-source` para as manter.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opções

| Opção | Descrição |
|---|---|
| `--to <place>` | Máquina ou cluster de destino |
| `--provision <provider>` | Aprovisiona primeiro o destino através de um fornecedor de nuvem, por exemplo `hetzner` ou `linode` |
| `--checkpoint` | Capta e restaura a memória dos processos com CRIU |
| `--bwlimit <limit>` | Limite de transferência, por exemplo `12.5M`, `12Mi` ou `100Mbps` |
| `--skip-dns` | Deixa os registos DNS inalterados |
| `--keep-source` | Mantém as imagens de origem depois de uma mudança bem-sucedida |
| `--delta-base <guid>`, `--strategy <strategy>` | Controlo avançado do delta da comutação. Consulte [transferência delta](/pt/docs/repo-branching-delta) |

## Push ou migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operação | Cópia | Mudança |
| Origem depois | Inalterada | Removida, a menos que se use `--keep-source` |
| Indisponibilidade | Nenhuma | Breve comutação |
| Atualização do DNS | Não | Sim, a menos que se use `--skip-dns` |
| Utilização típica | Backup, clone de staging | Substituição de uma máquina |

## Limpar os restos

Depois de eliminar repositórios ou de recuperar de operações falhadas, podem ficar diretórios de montagem órfãos e ficheiros de bloqueio. Pré-visualize e depois remova-os:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Só são removidos os recursos sem imagem de repositório correspondente, e os diretórios de montagem não vazios nunca são removidos. Consulte [Limpeza](/pt/docs/pruning) para o conjunto completo de opções.

## Relacionado

- [Repositórios](/pt/docs/repositories)
- [Tutorial de migração em direto](/pt/docs/tutorial-live-migration)
- [Guia de migração](/pt/docs/migration)
