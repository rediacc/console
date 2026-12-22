---
title: Inventario del portal
description: La página de inicio Inventario, con la franja de uso de almacenamiento de copias, plazas de máquina y créditos de IA, y una tarjeta de estado por máquina.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: es
sourceHash: "73778dfdcc7a63a1"
sourceCommit: "179579d10a0f5e61d32cf703b58c6ba864638a9a"
---

# Inventario del portal

El inventario es la página de inicio del portal, en **/account/dashboard**. Responde de un vistazo a dos preguntas: cuánto del plan está en uso y si cada máquina está sana.

## Franja de uso

La franja situada sobre las tarjetas tiene tres mosaicos, en este orden:

- **Almacenamiento de copias** muestra el espacio de copias alojado que se usa respecto a la cuota del plan. Si las máquinas informan de copias fallidas en las últimas 24 horas, el mosaico añade el recuento y cuántas máquinas han respondido.
- **Plazas de máquina** muestra las plazas ocupadas respecto al total de la suscripción. Una máquina ocupa una plaza mientras se emite o renueva una licencia en ella y durante las 5 horas siguientes. Una segunda línea cuenta las máquinas distintas de este mes (UTC) frente al límite mensual y se pone en ámbar al acercarse a él.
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

## Solicitar más

Cada mosaico de uso incluye un botón **Solicitar más** para los administradores de la organización. Abre un cuadro de diálogo donde se indica la cantidad deseada y, si se quiere, una nota. Al enviarlo se registra la solicitud, y el mosaico muestra la cantidad pendiente en lugar del botón. Solo puede haber una solicitud abierta por tipo.
