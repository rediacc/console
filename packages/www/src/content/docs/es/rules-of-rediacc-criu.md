---
title: Reglas de migración en vivo
description: "Etiqueta los contenedores para el punto de control y la restauración, y escribe aplicaciones que sobrevivan a una restauración."
category: Guides
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: es
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Reglas de migración en vivo

El punto de control y la restauración (CRIU) guarda el estado de memoria de los contenedores en ejecución para que continúen donde se detuvieron, en la misma máquina o en otra. Es opcional por contenedor, y las aplicaciones deben tolerar los reinicios de conexión que provoca una restauración.

## Activarlo con una etiqueta

Añade `rediacc.checkpoint=true` a cada contenedor cuyo estado de proceso deba conservarse. Los contenedores sin la etiqueta, como las bases de datos y las cachés, arrancan de cero y se recuperan con sus propios mecanismos (un registro de escritura anticipada o un archivo de solo anexado). CRIU lo instala `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

No definas a mano las capacidades de CRIU. `renet compose` añade lo mínimo que necesita un contenedor etiquetado: un pequeño conjunto de capacidades adicionales, sin confinamiento de AppArmor y con el espacio de nombres de usuario del host. Los contenedores sin la etiqueta mantienen la postura predeterminada más estricta. El perfil seccomp predeterminado de Docker se mantiene.

## Flujos de puntos de control

| Comando | Efecto |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Guarda el estado de los procesos antes de detener. El siguiente `repo up` lo restaura. Es el flujo principal en la misma máquina. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Captura el estado de memoria y de disco de los contenedores etiquetados y transfiere el volumen. Restaura en el destino. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Clona en un fork el estado del original en ejecución. El `repo up` del fork lo restaura mientras el original sigue funcionando. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Mueve un repositorio con el estado de sus procesos. |
| `rdc repo up <repo> --skip-checkpoint` | Ignora el estado guardado y arranca de cero. |

`repo up` restaura automáticamente los datos del punto de control cuando existen. La restauración sigue el `depends_on` de compose: primero arrancan las bases de datos y pasan a estar sanas, y después se restauran los contenedores de aplicación etiquetados.

Los procesos restaurados que tienen las direcciones de loopback del original se redirigen a las direcciones del propio fork, de modo que usan los datos del fork y nunca los del original.

## Escribir aplicaciones que sobrevivan a una restauración

- **Las conexiones TCP quedan obsoletas tras una restauración.** Ningún flujo compatible conserva las conexiones establecidas, así que toda conexión persistente (pools de bases de datos, websockets, colas) debe gestionar `ECONNRESET` y volver a conectarse.
- Usa bibliotecas de pools de conexiones que se reconecten automáticamente.
- Añade una red de seguridad para los errores de sockets obsoletos que lanzan las partes internas de las bibliotecas, como un manejador `uncaughtException` en Node.js.
- No toques las políticas de reinicio. Se gestionan automáticamente.
- Conéctate a otros servicios por el nombre del servicio, no por los nombres DNS de Docker.

La [plantilla heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) es una implementación de referencia.

## Relacionado

- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Repositorios](/es/docs/repositories)
- [Tutorial de migración en vivo](/es/docs/tutorial-live-migration)
