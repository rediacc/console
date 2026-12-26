---
title: Reglas de migración en vivo
description: "Qué hace rdc con --checkpoint y --skip-checkpoint en esta versión, y qué requería la opción hasta ahora."
category: Guides
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: es
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Reglas de migración en vivo

> `--checkpoint` no se acepta en esta versión. La aplicación arranca desde su disco. Esta página describe lo que podría volver en una versión posterior.

| Comando | Efecto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Se rechaza en esta versión. La aplicación arranca desde su disco. |
| `rdc repo up <repo> --skip-checkpoint` | Sin efecto en esta versión: la aplicación siempre arranca desde su disco. |

## En una versión posterior

La opción podría volver en una versión posterior. Esto es lo que requería hasta ahora.

El punto de control y la restauración (CRIU) guarda el estado de memoria de los contenedores en ejecución para que continúen donde se detuvieron, en la misma máquina o en otra. Es opcional por contenedor, y las aplicaciones deben tolerar los reinicios de conexión que provoca una restauración.

### Activarlo con una etiqueta

Añade `rediacc.checkpoint=true` a cada contenedor cuyo estado de proceso deba conservarse. Los contenedores sin la etiqueta, como las bases de datos y las cachés, arrancan de cero y se recuperan con sus propios mecanismos (un registro de escritura anticipada o un archivo de solo anexado). CRIU lo instala `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

No definas a mano las capacidades de CRIU. `renet compose` añade lo mínimo que necesita un contenedor etiquetado: un pequeño conjunto de capacidades adicionales, sin confinamiento de AppArmor y con el espacio de nombres de usuario del host. Los contenedores sin la etiqueta mantienen la postura predeterminada más estricta. El perfil seccomp predeterminado de Docker se mantiene.

### Flujos de puntos de control

`repo up` restaura automáticamente los datos del punto de control cuando existen. La imagen de memoria solo se vuelve a cargar si no se ha ejecutado nada en el disco desde que se tomó. En caso contrario, la aplicación arranca desde su disco, y rdc lo indica. La restauración sigue el `depends_on` de compose: primero arrancan las bases de datos y pasan a estar sanas, y después se restauran los contenedores de aplicación etiquetados.

Los procesos restaurados que tienen las direcciones del original llegan en su lugar a los servicios del propio fork, de modo que usan los datos del fork y nunca los del original.

### Escribir aplicaciones que sobrevivan a una restauración

- **Las conexiones TCP quedan obsoletas tras una restauración.** Ningún flujo compatible conserva las conexiones establecidas, así que toda conexión persistente (pools de bases de datos, websockets, colas) debe gestionar `ECONNRESET` y volver a conectarse.
- Usa bibliotecas de pools de conexiones que se reconecten automáticamente.
- Añade una red de seguridad para los errores de sockets obsoletos que lanzan las partes internas de las bibliotecas, como un manejador `uncaughtException` en Node.js.
- No toques las políticas de reinicio. Se gestionan automáticamente.
- Conéctate a otros servicios por el nombre del servicio, no por los nombres DNS de Docker.

La [plantilla heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) es una implementación de referencia.

### Límites de los puntos de control y la restauración

Los puntos de control tienen estas restricciones:

- **Kernel.** Linux 6.1 o posterior en ambas máquinas.
- **Red del host.** Los contenedores con configuraciones de red personalizadas no admiten puntos de control.
- **Memoria.** El punto de control ocupa tanto como la memoria residente del proceso. Un proceso que guarda 4 GB en caché produce un punto de control de 4 GB.
- **Fork en vivo en la misma máquina.** `rdc repo fork <name> --tag <tag> --checkpoint` seguido de `rdc repo up` funciona mientras el original sigue en marcha. Los procesos restaurados se redirigen de las direcciones del original a las del propio fork, y la primera reutilización de una conexión TCP restaurada sigue fallando.

## Relacionado

- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Repositorios](/es/docs/repositories)
- [Tutorial de migración en vivo](/es/docs/tutorial-live-migration)
