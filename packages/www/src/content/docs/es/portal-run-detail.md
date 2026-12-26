---
title: Detalles de ejecución del portal
description: La página de una ejecución, con su estado, autor, duración, pasos y salida, y los botones Ejecutar de nuevo y Ejecutar ahora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: es
sourceHash: "b631255504a41703"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Detalles de ejecución del portal

Cada ejecución guardada tiene una página en **/account/console/runs/:runId**, a la que se llega desde el enlace **Detalles del trabajo** de una fila de [Ejecuciones](/es/docs/portal-runs). Su título dice «comando en máquina», con el ID de la ejecución en letra pequeña debajo.

## Configuración bloqueada

La salida de una ejecución está cifrada con la clave de configuración de la organización. Mientras la configuración está bloqueada, la página solo muestra un candado y **Desbloquea para ver esta ejecución**, con la petición de desbloqueo. No se lee ni se dibuja nada de la ejecución hasta que se desbloquea la configuración, porque incluso el comando y el estado revelarían lo que se ejecutó.

## Datos y pasos

Una vez desbloqueada, una tarjeta muestra:

- **Estado**, como texto y como insignia.
- **Ejecutada por**, el usuario con la sesión abierta o un compañero de equipo.
- **Inicio**, en la hora local del navegador.
- **Duración**, o **En curso** mientras la ejecución sigue en marcha.
- **Código de error**, en una ejecución que falló.

Una ejecución que informó de pasos cronometrados añade una tarjeta **Pasos** con el tiempo de cada uno.

## Salida

La tarjeta **Salida** muestra los últimos 8 KB de lo que imprimió la ejecución. Si la salida era más larga, una línea indica que solo se muestran los últimos 8 KB. Si la ejecución no imprimió nada, dice **No se registró ninguna salida.**, y una salida que no se puede abrir con la clave actual lo indica en rojo.

## Trabajo en vivo

Una ejecución desacoplada que sigue en marcha añade una sección **Trabajo en vivo** que sigue el trabajo en su máquina, con sus pasos y su registro. Una ejecución terminada nunca consulta al ejecutor, de modo que una máquina que ya no conoce el trabajo no puede convertir una respuesta guardada en un error.

## Ejecutar de nuevo y Ejecutar ahora

**Ejecutar de nuevo** escribe la línea de comandos guardada en el Terminal y no ejecuta nada, de modo que al pulsar Intro siguen aplicándose todas las comprobaciones habituales. Las opciones que el enmascaramiento de secretos eliminó quedan vacías y se nombran bajo **Vuelve a introducir**, y las opciones que esta versión ya no tiene se descartan y también se nombran. El botón espera a que la ejecución haya respondido y se desactiva, con el motivo, cuando el comando ya no existe.

**Ejecutar ahora** solo aparece para el autor de la ejecución, y solo en un comando que no es destructivo y no tenía ningún argumento enmascarado. Un clic envía los argumentos guardados y abre la página de la nueva ejecución. En una ejecución iniciada por el asistente aparece en su lugar **Abrir la conversación**.

## Ejecuciones no disponibles

Una ejecución purgada tras 30 días, que nunca existió o que pertenece a un equipo que quien consulta no puede ver recibe una única página neutra: **Esta ejecución no está disponible. Las ejecuciones se conservan durante 30 días.** con un enlace de vuelta a Ejecuciones. La respuesta es la misma en cada caso, así que no revela nada sobre las ejecuciones de otro equipo. Una lectura que falla por otro motivo muestra una frase y **Recargar**, que solo vuelve a leer.
