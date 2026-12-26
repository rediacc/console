---
title: "Migrar um repositório"
description: "Mova um repositório para outra máquina com uma breve indisponibilidade e limpe os restos depois de operações falhadas."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: pt
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# Migrar um repositório

O `rdc repo migrate` move um repositório de uma máquina para outra. A primeira cópia é feita enquanto a aplicação está em execução. Depois a aplicação para, seguem-se as alterações feitas entretanto, e ela arranca na nova máquina. A indisponibilidade é o encerramento da aplicação, essa última cópia e o arranque na nova máquina, normalmente de segundos a alguns minutos.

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
| `--checkpoint` | Por agora não é aceite. No destino, a aplicação arranca de novo a partir do seu disco |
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
