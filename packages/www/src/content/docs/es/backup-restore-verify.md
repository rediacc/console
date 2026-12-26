---
title: Verificar y reparar copias de seguridad
description: "Comprueba que las instantáneas se restauran, demuestra que la clave de disco funciona, repara fragmentos dañados, recupera lo que quede y lee las alertas de fallo."
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: es
sourceHash: "c85e91efbd4a61a6"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Verificar y reparar copias de seguridad

Una instantánea que se subió todavía no es una instantánea que se restaura. Cada instantánea lleva un estado de verificación, y las comprobaciones siguientes lo hacen avanzar.

| Estado | Lo fija | Demuestra |
|-------|--------|--------|
| `unverified` | Toda instantánea nueva | Todavía nada |
| `verified` | La comprobación por muestreo tras una ejecución, `--deep` o una pasada `--store` limpia | El ancla o los fragmentos almacenados coinciden con sus hashes |
| `proven` | `rdc backup check` o `--restore-test` | La clave de disco abre contenido real |
| `failed` | Cualquier comprobación que encontró un problema | No se puede confiar en ella |

Una instantánea `failed` sigue así hasta que pasa una comprobación que haya leído los mismos datos. La retención también conserva la instantánea `verified` más reciente y la `proven` más reciente de cada flujo, y borrar cualquiera de ellas se rechaza.

## Ejecutar una comprobación

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` vuelve a calcular el hash de todas las celdas en la máquina.
- `--store` hace que el servidor recalcule el hash de todos los fragmentos almacenados y nombre los que falten o estén dañados. Abarca el repositorio con sus forks y sus copias en otras máquinas, porque comparten fragmentos.
- `--restore-test` restaura desde el almacén la instantánea del ancla con un nombre desechable, la compara y elimina la copia. `--restore-to <machine>` lo ejecuta en otra máquina cuando el origen no tiene espacio libre.
- `rdc backup check` toma la instantánea más reciente de este repositorio procedente de su máquina, abre su listado con la clave de disco y restaura un archivo en un directorio temporal. Comprueba un fork como `name:tag`. `--path <file>` elige el archivo. Una instantánea sin listado almacenado no llega a `proven`.

Las tres primeras no se pueden combinar. Las unidades programadas no tienen clave de disco, así que `check` y `--restore-test` se ejecutan desde la CLI. Un `check` cada mes y un `--restore-test` cada trimestre son una cadencia razonable.

## Verificación programada

`rdc backup schedule` añade una comprobación por muestreo de celdas aleatorias tras cada ejecución y un temporizador diario que verifica por completo un repositorio por ejecución, rotando entre todos. El bloque `verify` de una estrategia lo ajusta.

## Demostrar la restauración en cada máquina

Una máquina que nunca ha hecho el recorrido completo no tiene copia de seguridad.

1. Ejecuta `rdc backup snapshot my-app`.
2. Confírmala con `rdc backup manifests my-app -o json`.
3. Ejecuta `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Compara la copia y después ejecuta `rdc repo delete my-app-drill --yes`.

El repositorio activo no se toca. Mantén en marcha cualquier sistema de copias anterior hasta que esto haya pasado.

## Reparar y recuperar

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` hace que el servidor vuelva a leer cada objeto dañado, lo elimine solo si sigue siendo incorrecto y vuelva a subir la celda desde el ancla de la máquina. Se rechaza mientras una copia retiene el linaje, marca como `failed` las instantáneas afectadas y termina con un código distinto de cero cuando el ancla no tiene un fragmento. `--dry-run` no cambia nada.

`--salvage` es para instantáneas que no se pueden reparar. Restaura solo con un nombre nuevo, escribe las celdas dañadas como huecos, las lista por rango de bytes y termina con un código distinto de cero con `restored-damaged`. Un hueco en la cabecera de cifrado del repositorio deja la imagen sin poder abrirse, pero un archivo suelto alejado de una celda dañada se sigue restaurando con `--path`.

## Claves de listado

Los listados de instantáneas se sellan con una clave pública que instala la CLI cuando se despliega la programación. `rdc backup toc-key sync my-app --dry-run` la comprueba, y `--replace` cambia una distinta. Una instantánea sin listado se sigue restaurando entera.

## Alertas de fallo

Una instantánea o verificación fallida, o un flujo que deja de informar, llega a la cuenta como un único correo de resumen diario por suscripción, controlado por la preferencia de salud de las copias en la página Notifications del portal. `rdc machine health` muestra una verificación fallida y termina con un código distinto de cero. Los objetivos añaden sus propias alertas, consulta [Copias de seguridad de nivel crítico](/es/docs/backup-restore-critical).

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Instantáneas de copia de seguridad](/es/docs/backup-restore-snapshots)
