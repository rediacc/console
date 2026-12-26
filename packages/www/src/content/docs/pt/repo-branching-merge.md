---
title: "Fundir e limpar commits"
description: "Funda um fork ou commit noutro sem alterar um repositório ativo, e recolha depois os commits inalcançáveis e verifique as refs."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: pt
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Fundir e limpar commits

O `rdc repo merge` traz um commit ou fork de origem para um fork de trabalho de destino. O resultado é construído numa cópia e trocado, pelo que um merge interrompido deixa o destino original intacto. O `rdc repo gc` e o `rdc repo admin fsck` mantêm arrumado o armazenamento de commits. Para o modelo por trás dos commits e dos ramos, consulte [Ramificação ao estilo Git](/pt/docs/repo-branching).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opção | Descrição |
|---|---|
| `--from <source>` | Commit ou fork de origem. Obrigatório |
| `--force` | Pára primeiro um destino montado ou em execução e depois faz o merge. Sem ela, esse destino é recusado |
| `--resolve <ours\|theirs>` | Merge de três vias por ficheiro. Os ficheiros alterados nos dois lados mantêm a versão do destino (`ours`) ou ficam com a da origem (`theirs`) |
| `--base <guid>` | Antepassado comum para o merge de três vias. Por omissão, o pai do commit de origem, ou o commit atual do destino |

Sem `--resolve`, o merge leva a imagem de origem inteira, pelo que o destino passa a ser a origem. Com `--resolve`, os ficheiros alterados apenas num dos lados são tirados desse lado, e os ficheiros alterados nos dois lados seguem a opção. Os caminhos em conflito são reportados:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

A resolução trabalha com ficheiros inteiros. Não produz hunks ao nível da linha nem marcadores de conflito.

## Recolher commits inalcançáveis

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Um commit é alcançável quando a ponta de um ramo ou o `HEAD` leva até ele pela cadeia de pais. O `gc` lista os commits na máquina que nenhuma ref alcança e só os elimina com `--apply`. Um commit montado ou um fork de trabalho nunca é recolhido. Os dados que uma promoção substituiu também não são recolhidos: o `gc` lista estas entradas `pre-promote-` à parte, e o `rdc repo delete <name>:pre-promote-<date>` elimina uma que já não seja necessária. Escreva sempre a parte depois dos dois pontos: sem ela, o nome designa a própria aplicação. O comando é então recusado enquanto a configuração tiver um fork da aplicação e, caso contrário, elimina a aplicação.

## Verificar as refs

```bash
rdc repo admin fsck -m server-1
```

O `fsck` é só de leitura. Reporta as refs soltas (um ramo ou o `HEAD` a apontar para um commit que não está na máquina) e os commits órfãos (commits que nenhuma ref alcança). Para eliminar os commits órfãos, veja primeiro a pré-visualização do `rdc repo gc -m server-1` e só depois acrescente `--apply`.

## Relacionado

- [Ramificação ao estilo Git](/pt/docs/repo-branching)
- [rdc repo diff](/pt/docs/repo-diff)
