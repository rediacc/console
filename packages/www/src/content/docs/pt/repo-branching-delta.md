---
title: "Push e pull delta"
description: "Transfira apenas os blocos alterados de um repositório entre máquinas, usando uma base imutável presente nas duas pontas."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: pt
sourceHash: "1631dbc469c9833a"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Push e pull delta

Quando a mesma base imutável existe em duas máquinas, o `rdc repo push` e o `rdc repo pull` movem apenas os blocos alterados em vez da imagem encriptada inteira. Um repositório de 1 GB com poucos blocos alterados transfere-se em megabytes.

## Delta automático

No caso normal não é preciso nenhuma opção. Depois de um push completo, a CLI mantém a imagem enviada como base imutável nas duas máquinas e regista-a. O push seguinte desse repositório envia apenas o delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Um novo push completo de um fork existente precisa de `--force`, porque substitui a imagem inteira.

## Fixar uma base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b9d8e
rdc repo pull my-app:work --from backup-1 --force
```

- O `--delta-base <guid>` indica um commit imutável que existe nas duas máquinas. Tem de ser idêntico nas duas pontas, o que um commit ou um fork `--immutable` garante.
- O `--strategy <auto|physical|shared>` controla como os blocos alterados são detetados. O `auto` serve em quase todos os casos.
- O `pull --force` substitui um repositório local existente.

## Limites

- A transferência delta funciona apenas entre máquinas. Um push para armazenamento de objetos na nuvem envia sempre a imagem completa.
- A base tem de estar presente e ser idêntica byte a byte nas duas máquinas.

Consulte o [tutorial de transferência delta](/pt/docs/tutorial-delta-transfer) para uma execução completa.

## Relacionado

- [Ramificação ao estilo Git](/pt/docs/repo-branching)
- [Migrar um repositório](/pt/docs/repositories-migrate)
