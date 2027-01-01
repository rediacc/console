---
title: Reglas de migración en vivo
description: "La memoria de los contenedores no se guarda en esta versión: qué hace --checkpoint y qué significa eso para una aplicación."
category: Guides
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: es
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reglas de migración en vivo

> La memoria de los contenedores en ejecución no se guarda ni se vuelve a cargar en esta versión. Todas las aplicaciones arrancan desde su disco.

| Comando | Efecto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo up <repo> --skip-checkpoint` | Sin efecto en esta versión: la aplicación siempre arranca desde su disco. |
| `renet hub start --checkpoint` y la etiqueta `rediacc.hub.checkpoint` | Sin efecto en esta versión: un contenedor inactivo se elimina y su espacio de trabajo se conserva. |
| La etiqueta `rediacc.checkpoint=true` | Sin efecto en esta versión: no guarda nada y no da al contenedor ningún derecho adicional. El arranque de la aplicación lo indica. |

## Qué significa esto para una aplicación

- **La memoria termina con una parada.** Lo que un contenedor tiene solo en memoria se pierde tras una parada, un traslado o un arranque en otra máquina, y un fork no lo recibe. Guarda en un volumen todo lo que deba sobrevivir.
- **Las conexiones también terminan.** Toda conexión duradera (pools de bases de datos, websockets, colas) debe volver a conectarse por sí sola. Usa bibliotecas que lo hagan.
- **Una copia de una aplicación en marcha** contiene lo que hay en el disco en ese momento, como después de un corte de energía. Para una copia que lo contenga todo, detén primero la aplicación.
- **Derechos.** Un servicio que necesita para sí una capacidad como `NET_ADMIN` la indica en su archivo compose con `cap_add`. [Etiquetas de capacidades](/es/docs/services-privileges#capability-labels) dice cuáles se aceptan.
- **Las políticas de reinicio** se gestionan automáticamente. No las toques.
- **Direcciones.** Conéctate a otros servicios por el nombre del servicio, no por los nombres DNS de Docker.

## Memoria guardada por una versión anterior

Una aplicación todavía puede tener memoria que guardó una versión anterior. El siguiente arranque no la usa: la aparta dentro del volumen, y la aplicación arranca desde su disco. El arranque indica el comando que la elimina.

## Relacionado

- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Repositorios](/es/docs/repositories)
- [Tutorial de migración en vivo](/es/docs/tutorial-live-migration)
