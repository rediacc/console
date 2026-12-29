---
title: Detalles de ejecución del portal
description: La página de una ejecución, con su estado, autor, duración, pasos y salida, y los botones Ejecutar de nuevo y Ejecutar ahora.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: es
sourceHash: "774576272a299b44"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Detalles de ejecución del portal

Cada ejecución guardada tiene una página en **/account/console/runs/:runId**, a la que se llega desde el enlace **Detalles del trabajo** de una fila de [Ejecuciones](/es/docs/portal-runs). Su título dice «comando en máquina», con el ID de la ejecución en letra pequeña debajo.

## Configuración bloqueada

La salida de una ejecución está cifrada con la clave de configuración de la organización. Mientras la configuración está bloqueada, la página solo muestra un candado y **Desbloquea para ver esta ejecución**, con la petición de desbloqueo. No se lee ni se dibuja nada de la ejecución hasta que se desbloquea la configuración, porque incluso el comando y el estado revelarían lo que se ejecutó.

## Datos

Una vez desbloqueada, la página muestra:

- **Estado**, como texto y como insignia.
- **Ejecutada por**, el usuario con la sesión abierta o un compañero de equipo.
- **Inicio**, en la hora local del navegador.
- **Duración**, o **En curso** mientras la ejecución sigue en marcha.
- **Código de error**, en una ejecución que falló.

Debajo de los datos está la tarjeta de la ejecución. El chat y la página de un comando muestran una ejecución con la misma tarjeta.

## Resultado y salida

La tarjeta tiene dos pestañas:

- **Ejecución** muestra los pasos, con el tiempo de cada paso que lo haya indicado, y el resultado. Una ejecución fallida dice por qué falló y qué dejó atrás.
- **Salida** muestra el texto tal como se imprimió, como máximo los últimos 8 KB. **Copiar** lo lleva al portapapeles, y el botón dice **Copiar (parcial)** cuando la salida era más larga.

La salida guardada de un comando que ejecutó el asistente se abre con una sola pulsación en **Mostrar la salida**, ya que puede contener valores que se ocultaron al asistente. Una ejecución que no imprimió nada dice **No se registró ninguna salida.** Una salida que la clave actual no abre dice **No se pudo abrir la salida.**

## Un trabajo que continúa

Una ejecución desacoplada que sigue en marcha va siguiendo su trabajo en la máquina, y los pasos aparecen en la tarjeta a medida que llegan. Una ejecución terminada nunca consulta al ejecutor, de modo que una máquina que ya no conoce el trabajo no puede convertir una respuesta guardada en un error.

## Ejecutar de nuevo y Ejecutar ahora

**Ejecutar de nuevo** escribe la línea de comandos guardada en el cuadro de texto del asistente y no ejecuta nada, de modo que al pulsar Intro siguen aplicándose todas las comprobaciones habituales. Las opciones que el enmascaramiento de secretos eliminó quedan vacías y se nombran bajo **Vuelve a introducir**, y las opciones que esta versión ya no tiene se descartan y también se nombran. El botón espera a que la ejecución haya respondido y se desactiva, con el motivo, cuando el comando ya no existe.

**Ejecutar ahora** solo aparece para el autor de la ejecución, y solo en un comando que no es destructivo y no tenía ningún argumento enmascarado. Un clic envía los argumentos guardados y abre la página de la nueva ejecución. En una ejecución iniciada por el asistente aparece en su lugar **Abrir la conversación**.

## Ejecuciones no disponibles

Una ejecución purgada tras 30 días, que nunca existió o que pertenece a un equipo que quien consulta no puede ver recibe una única página neutra: **Esta ejecución no está disponible. Las ejecuciones se conservan durante 30 días.** con el enlace **Volver a Trabajos**. La respuesta es la misma en cada caso, así que no revela nada sobre las ejecuciones de otro equipo. Una lectura que falla por otro motivo muestra una frase y **Recargar**, que solo vuelve a leer.
