---
title: "rdc repo diff"
description: "Mostre um diff ao nível dos ficheiros, ao estilo git, entre dois repositórios com fork copy-on-write, sem montar nem percorrer à mão as duas árvores."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: pt
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

O `rdc repo diff` lista os ficheiros que mudaram entre dois repositórios relacionados: um fork e o seu original, ou quaisquer dois repositórios que partilhem um antepassado copy-on-write. O comando é só de leitura. Corre na máquina, e o seu custo acompanha o número de blocos alterados e não o tamanho do repositório, pelo que um repositório de 1 GB e um de 100 GB com as mesmas edições demoram o mesmo.

## Quando usar

- Ver que ficheiros um agente de IA tocou num fork da produção antes de fundir a alteração de volta.
- Depois de um restauro, confirmar que o conjunto de ficheiros esperado voltou e que mais nada se desviou.
- Inspecionar a divergência acumulada de um fork de longa duração.

Os dois lados têm de partilhar um antepassado copy-on-write, pelo que repositórios sem relação não podem ser comparados.

## Executar um diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

A ref posicional é o destino (o lado novo). O `--base` é o lado antigo e assume por omissão o pai registado na configuração local.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` é acrescentado, `M` modificado, `D` eliminado e `R` renomeado.

## Opções

| Opção | Descrição |
|---|---|
| `--base <ref>` | Repositório com que comparar |
| `--name-only` | Um caminho por linha, sem letra de estado |
| `--stat` | Alteração em bytes e blocos por ficheiro, com um total |
| `--content [path]` | Diff unificado de um ficheiro de texto. Os ficheiros binários reportam `Binary files differ` |
| `--fast` | Dispensa a confirmação do conteúdo. Mais rápido, mas um ficheiro pode ser reportado em excesso como modificado |
| `-o json` | Saída estruturada para scripts e agentes |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Saída JSON

O resultado está em `data` do envelope padrão ([referência da saída JSON](/pt/docs/ai-agents-json-output)): as contagens `added`, `modified`, `deleted` e `renamed`, `total_bytes_changed` e um array `entries`. O progresso vai para o stderr, pelo que o stdout fica limpo para o `jq`.

| Campo da entrada | Descrição |
|---|---|
| `status` | `A`, `M`, `D` ou `R` |
| `path`, `old_path` | Caminho no lado de destino. O `old_path` aparece nas renomeações |
| `type` | `file`, `dir`, `symlink` ou `other` |
| `old_size`, `size` | Tamanho em bytes em cada lado |
| `bytes_changed`, `blocks_changed` | Quantidade de dados alterados, arredondada para blocos inteiros |
| `content_changed` | Se o conteúdo mudou, e não só os metadados |
| `mode_changed`, `uid_changed`, `gid_changed` | Alterações de metadados, com o valor antigo e o novo ao lado quando verdadeiro |
| `old_target`, `new_target` | Destinos de symlinks, para symlinks alterados |

## Limitações

- Uma renomeação só é detetada quando o mesmo ficheiro mantém a sua identidade. Eliminar e recriar aparece como uma eliminação mais um acréscimo.
- O `--content` trata apenas ficheiros de texto.
- Um sistema de ficheiros muito fragmentado prolonga a execução mesmo quando poucos bytes mudaram.

## Relacionado

- [Ramificação ao estilo Git](/pt/docs/repo-branching)
- [Repositórios](/pt/docs/repositories)
- [Git diff para imagens de disco encriptadas](/pt/blog/git-diff-for-encrypted-disk-images)
