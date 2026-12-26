---
title: Push y pull con delta
description: "Transfiere solo los bloques modificados de un repositorio entre máquinas, usando una base inmutable presente en ambos extremos."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: es
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# Push y pull con delta

Cuando la misma base inmutable existe en dos máquinas, `rdc repo push` y `rdc repo pull` mueven solo los bloques modificados en lugar de toda la imagen cifrada. Un repositorio de 1 GB con unos pocos bloques modificados se transfiere en megabytes.

## Delta automático

En el caso normal no hace falta ninguna opción. Tras un push completo, la CLI conserva la imagen enviada como base inmutable en ambas máquinas y la registra. El siguiente push de ese repositorio envía solo el delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Un nuevo push completo de un fork existente necesita `--force`, porque sustituye toda la imagen.

## Fijar una base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nombra un commit inmutable que existe en ambas máquinas. Debe ser idéntico en ambos extremos, lo que garantiza un commit o un fork `--immutable`.
- `--strategy <auto|physical|shared>` controla cómo se detectan los bloques modificados. `auto` es lo correcto en casi todos los casos.
- `pull --force` sobrescribe un repositorio local existente.

## Límites

- La transferencia con delta funciona solo entre máquinas. Un push al almacenamiento de objetos en la nube siempre envía la imagen completa.
- La base debe estar presente y ser idéntica byte a byte en ambas máquinas.

Consulta el [tutorial de transferencia con delta](/es/docs/tutorial-delta-transfer) para ver un ejemplo completo.

## Relacionado

- [Ramificación al estilo git](/es/docs/repo-branching)
- [Migrar un repositorio](/es/docs/repositories-migrate)
