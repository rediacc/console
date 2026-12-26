---
title: Ramificación al estilo git
description: "Trata los forks como commits de git: congela un fork en un commit inmutable, nombra ramas, obtén commits en forks escribibles y recorre el historial."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: es
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Ramificación al estilo git

Rediacc convierte los forks instantáneos en un historial al estilo git. Un **commit** es un fork congelado y estable byte a byte que se niega a montarse. Una **rama** es un nombre que apunta a un commit. `rdc repo checkout` convierte un commit de nuevo en un fork escribible, y `rdc repo merge` combina dos líneas de historial.

La máquina guarda los commits. La configuración local de la CLI guarda los nombres de las ramas, `HEAD` y el reflog, que es la misma división que hace git entre objetos y referencias.

## Cuándo usarlo

- Congela un fork que merece la pena conservar, como el resultado de una ejecución de un agente de IA en un fork de producción, y ponle nombre.
- Haz un commit antes de una migración arriesgada para tener un punto de reversión que no puede cambiar.
- Compara dos commits cualesquiera con [`rdc repo diff`](/es/docs/repo-diff).
- Fusiona de vuelta una línea de trabajo revisada con [`rdc repo merge`](/es/docs/repo-branching-merge).

Un simple `rdc repo fork` basta para una copia desechable. Los commits compensan cuando un estado merece nombre o envío.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

El fork debe estar montado. El commit registra el mensaje, el autor, la hora y el padre, y el fork de trabajo continúa sin cambios. Hacer un commit de un repositorio inmutable se rechaza: primero hay que obtenerlo en un fork escribible.

## Rama

```bash
rdc repo branch my-app:work --branch staging
```

Esto solo registra un nombre en la configuración local. El fork necesita al menos un commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

La primera forma obtiene un commit por su GUID completo, que `rdc repo commit` muestra. Un GUID abreviado no se encuentra. Con `--from`, el primer argumento es el nombre de una rama de ese fork de trabajo. El checkout es casi instantáneo con cualquier tamaño de repositorio.

## Recorrer el historial

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` lee la cadena de padres registrada al hacer el commit sin montar nada, del más reciente al más antiguo. El resultado JSON tiene `success`, `start` y un array `entries`. Cada entrada tiene `guid`, `parent`, `immutable` y, cuando están definidos, `message`, `author` y `committed_at`.

## Forks inmutables

`rdc repo fork --immutable` crea un fork congelado en un solo paso, sin un commit aparte. Es útil como base que debe ser idéntica en dos máquinas para la [transferencia con delta](/es/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limitaciones

- Los nombres de las ramas, `HEAD` y el reflog viven en la configuración local, no en la máquina. Enviar un commit envía el commit, no el nombre de la rama.
- Un commit no se puede montar. Obtenlo con checkout para ejecutarlo o editarlo.
- El historial es una única cadena de padres. `log` se detiene en un commit cuyos metadatos faltan en la máquina consultada.

## Relacionado

- [Fusionar y limpiar](/es/docs/repo-branching-merge)
- [Push y pull con delta](/es/docs/repo-branching-delta)
- [rdc repo diff](/es/docs/repo-diff)
- [Repositorios](/es/docs/repositories)
- [Tutorial de ramificación](/es/docs/tutorial-branching)
