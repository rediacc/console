---
title: Inventario del portal
description: "Comprueba de un vistazo si cada servidor está sano: una tarjeta de estado por máquina, y cuánto se usa de almacenamiento de copias, máquinas y créditos de IA."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: es
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventario del portal

El inventario es la página de inicio del portal, en **/account/dashboard**. Responde de un vistazo a dos preguntas: cuánto del plan está en uso y si cada máquina está sana.

## Franja de uso

La franja situada sobre las tarjetas tiene tres mosaicos, en este orden:

- **Almacenamiento de copias** muestra el espacio de copias alojado que se usa respecto a la cuota del plan. Si las máquinas informan de copias fallidas en las últimas 24 horas, el mosaico añade el recuento y cuántas máquinas han respondido.
- **Máquinas** muestra las máquinas que cuentan respecto al número que cubre el plan, y cuántas son nuevas. Una máquina nueva cuenta a partir de los 7 días.
- **Créditos de IA** muestra los créditos que quedan, o `Con tu propio proveedor` cuando la organización usa su propio proveedor de modelos.

Cada mosaico se rellena cuando llega su respuesta, así que una respuesta lenta nunca bloquea a las demás.

## Tarjetas de máquina

Debajo de la franja, cada máquina de la configuración desbloqueada tiene su tarjeta. Una tarjeta de una máquina en línea muestra:

- Los indicadores de **Datastore**, **Memoria** y **Contenedores**.
- El sistema operativo, el número de vCPU y el tiempo en marcha.
- Los repositorios agrupados por estado: en marcha, montados o detenidos.
- **Copias de seguridad**: el número de repositorios con copia verificada, la antigüedad de la última ejecución y un aviso cuando un repositorio en marcha no tiene copia.
- Chips con los certificados y su próxima caducidad, el último scrub del almacenamiento y las licencias válidas.

Una máquina que no responde aparece como una tarjeta «Sin conexión», con una indicación para comprobar que está encendida y accesible. El botón de actualizar de una tarjeta vuelve a leer solo esa máquina. **Ver máquina** abre la página propia de la máquina.

Las tarjetas necesitan que la configuración esté desbloqueada. Mientras está bloqueada, la página muestra en su lugar el aviso de bloqueo. Si el plan no incluye la consola web, la página muestra un enlace al plan, y si la configuración desbloqueada no contiene ninguna máquina, lo indica.

## La página de una máquina o de un repositorio

Las dos páginas empiezan por cómo está todo. Las cifras vienen de la propia máquina, unos segundos después de abrir la página.

Debajo está lo que más se hace, como una copia, una copia de seguridad con prueba o un vistazo al registro. Esta máquina o este repositorio ya viene rellenado. Después, la página de una máquina enumera sus repositorios y la página de un repositorio muestra sus últimas ejecuciones. La lista completa de comandos se abre desde una línea más abajo.

**Nombres sin app** enumera los repositorios que los ajustes indican para una máquina y que la máquina no tiene. **Quitar el nombre** comprueba la máquina una vez más y pide confirmación antes de cambiar nada.

## Solicitar más

Cada mosaico de uso incluye un botón **Solicitar más** para los administradores de la organización. Abre un cuadro de diálogo donde se indica la cantidad deseada y, si se quiere, una nota. Al enviarlo se registra la solicitud, y el mosaico muestra la cantidad pendiente en lugar del botón. Solo puede haber una solicitud abierta por tipo.
