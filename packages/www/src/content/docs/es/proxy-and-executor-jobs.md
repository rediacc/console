---
title: Trabajos, tickets y sondeo
description: Cómo se ejecutan como trabajos los comandos del plano de máquinas, cómo se reconectan los clientes y qué ocurre con los pasos posteriores
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: es
sourceHash: "5d54f2b562339fb8"
sourceCommit: "f7237bd431fa9f155c41dfb4eae3ee1551734c3b"
---

# Trabajos, tickets y sondeo

Todo comando del plano de máquinas se ejecuta en la máquina como un trabajo. Una conexión caída nunca detiene el trabajo, y cualquier cliente puede retomarlo por su id. Para el modelo de ejecución, consulta [Proxy y ejecutor](/es/docs/proxy-and-executor).

## Ventana de conexión

El ejecutor transmite los eventos de un trabajo durante un máximo de 20 segundos, con un latido cada 10 segundos mientras está en silencio.

- Un trabajo que termina dentro de la ventana devuelve su resultado en la misma petición.
- Un trabajo más largo devuelve `state: running` con el id del trabajo, tras una línea que nombra la máquina y los trabajos que se solapan.

El cliente consulta entonces los eventos posteriores a la última línea que vio, espaciando las consultas entre respuestas vacías, y puede cancelar el trabajo. Ambas llamadas aplican la misma política que el comando que lo inició.

## Gestionar trabajos desde la CLI

Cada invocación escribe un ticket en el directorio de configuración de la CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` termina con el código de salida del trabajo. Si el trabajo tuvo éxito pero un paso posterior falló o sigue pendiente, el comando termina con 1. Ctrl-C durante un seguimiento se desconecta sin cancelar.

## Pasos posteriores

El trabajo que sigue a un trabajo, como anotar un resultado en la configuración o imprimir un listado, es un **paso** registrado en el ticket y en la máquina. Un paso se ejecuta una vez, en el primer lugar que ve terminar el trabajo: el propio comando, `rdc job wait`, el aviso que imprime el siguiente comando o el sondeo del ejecutor.

- Un paso de éxito se ejecuta solo cuando el trabajo tuvo éxito. Un paso de fallo, como una reversión, se ejecuta solo cuando falló o se canceló.
- Un trabajo que termina dentro de la ventana de conexión completa sus pasos aunque el cliente se haya desconectado.
- Los pasos se ejecutan solo para la configuración que inició el trabajo. Cualquier otra configuración muestra `N steps pending for config <name>`.
- El aviso del siguiente comando ejecuta los pasos pendientes durante un máximo de 20 segundos, solo en ejecuciones interactivas de texto. Con `-o json`, `-q` o MCP no ejecuta nada e imprime `steps pending: rdc job wait <id>` en stderr.
- Un paso que se ejecuta después de que su comando haya terminado no hace nada si aquello a lo que estaba destinado ha cambiado desde entonces. Antes de eliminar algo definitivamente, pregunta a una persona en una terminal; cuando ninguna persona puede responder, no lo elimina e indica el comando que hay que ejecutar.
- Mientras los pasos esperan, el servicio sigue funcionando, pero se retrasan los nombres DNS, la sincronización de certificados, el listado de URL tras `repo up`, las programaciones de copia de un fork, una migración o una restauración, y el registro base del siguiente envío. `rdc job list` muestra `steps pending`.

## Trabajos que se solapan

Un inicio que se solapa con un trabajo activo en el mismo repositorio o máquina imprime una advertencia con el comando que se conecta a él. Cuando la política de solapamiento rechaza el inicio, el comando termina con 15 (`BUSY`) y el rechazo lista los trabajos que se solapan.

## Comandos que no son trabajos

Los comandos interactivos (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), las transferencias del lado del cliente (`repo sync upload`, `download` y `status`, `backup upload` y `download`), los comandos `job`, `serve`, `cluster kubeconfig` y `machine access push` no se ejecutan como trabajos. Las fases locales de OpenTofu de `machine provision` y `deprovision` se ejecutan en el cliente. Cualquier otro comando del plano de máquinas es un trabajo.

## Retención

| Trabajo | Se conserva durante |
|---|---|
| Trabajo de solo lectura terminado | 1 hora |
| Cualquier otro trabajo terminado | 7 días |
| Trabajo con un paso sin reclamar | 7 días |
| Trabajo en ejecución | Nunca se recoge |

El spool guarda como máximo 2000 trabajos terminados y 256 MiB, empezando por los más antiguos y omitiendo los trabajos con pasos sin reclamar. La recogida se ejecuta cuando se inicia un trabajo, como máximo una vez por hora.

## Relacionado

- [Proxy y ejecutor](/es/docs/proxy-and-executor)
- [Consola web](/es/docs/web-console)
- [Acceso y pases de máquina](/es/docs/proxy-and-executor-access)
