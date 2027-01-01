---
title: Fusionar y limpiar commits
description: "Fusiona un fork o un commit en otro sin modificar un repositorio activo, y después recoge los commits inalcanzables y comprueba las referencias."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: es
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Fusionar y limpiar commits

`rdc repo merge` incorpora un commit o un fork de origen a un fork de trabajo de destino. El resultado se construye en una copia y se intercambia, de modo que una fusión interrumpida deja intacto el destino original. `rdc repo gc` y `rdc repo admin fsck` mantienen ordenado el almacén de commits. Para el modelo que hay detrás de los commits y las ramas, consulta [Ramificación al estilo git](/es/docs/repo-branching).

## Fusionar

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opción | Descripción |
|---|---|
| `--from <source>` | Commit o fork de origen. Obligatorio |
| `--force` | Apaga primero un destino montado o en ejecución y después fusiona. Sin ella, un destino así se rechaza |
| `--resolve <ours\|theirs>` | Fusión a tres bandas por archivo. Los archivos modificados en ambos lados conservan la versión del destino (`ours`) o toman la del origen (`theirs`) |
| `--base <guid>` | Ancestro común para la fusión a tres bandas. Por defecto, el padre del commit de origen o el commit actual del destino |

Sin `--resolve`, la fusión toma la imagen de origen completa, así que el destino pasa a ser el origen. Con `--resolve`, los archivos modificados solo en un lado se toman de ese lado, y los modificados en ambos lados siguen la opción. Las rutas en conflicto se notifican:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

La resolución trabaja con archivos completos. No produce fragmentos a nivel de línea ni marcadores de conflicto.

## Recoger los commits inalcanzables

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Un commit es alcanzable cuando la punta de una rama o `HEAD` llega a él por la cadena de padres. `gc` lista los commits de la máquina a los que no llega ninguna referencia y los elimina solo con `--apply`. Un commit montado o un fork de trabajo nunca se recoge. Tampoco se recogen los datos que un promote ha sustituido: `gc` muestra estas entradas `pre-promote-` en una lista aparte, y `rdc repo delete <name>:pre-promote-<date>` elimina una que ya no haga falta. Escribe siempre la parte que sigue a los dos puntos: sin ella, el nombre designa la propia aplicación. En ese caso, el comando se rechaza mientras la configuración contenga un fork de la aplicación y, en caso contrario, elimina la aplicación.

## Comprobar las referencias

```bash
rdc repo admin fsck -m server-1
```

`fsck` es de solo lectura. Notifica referencias colgantes (una rama o `HEAD` que apunta a un commit que no está en la máquina) y commits huérfanos (commits a los que no llega ninguna referencia). Para eliminar los commits huérfanos, revisa primero la vista previa de `rdc repo gc -m server-1` y después añade `--apply`.

## Relacionado

- [Ramificación al estilo git](/es/docs/repo-branching)
- [rdc repo diff](/es/docs/repo-diff)
