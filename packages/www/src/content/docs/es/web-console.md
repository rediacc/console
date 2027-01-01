---
title: Consola web
description: Ejecuta toda la CLI rdc desde el navegador con formularios, selectores de recursos, aprobaciones e historial de ejecuciones
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: es
sourceHash: "e6ce3d4fb23bbd02"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# Consola web

La consola web es una interfaz de navegador sobre la CLI `rdc`, en `/account/console`. Se genera a partir del contrato de la CLI, así que cada comando tiene un formulario con validación y selectores de recursos, y los comandos nuevos aparecen automáticamente. Cada comando que puede [ejecutarse a través de un proxy](/es/docs/proxy-and-executor#what-can-run-through-a-proxy) tiene además un botón **Ejecutar**.

La consola es una función de pago, oculta en el plan Gratis, y está limitada por roles para que un administrador de la organización controle quién la ve.

## Desbloquear la configuración

La consola lee las máquinas, los repositorios y otros recursos del [almacén de configuración](/es/docs/config-storage) cifrado y los descifra en el navegador.

- **Bloqueada**, se puede explorar el catálogo de comandos y todos los formularios.
- **Desbloqueada**, los comandos se ejecutan y los selectores se rellenan desde la configuración. Desbloquea con una clave de desbloqueo o con el código de recuperación.

Un desbloqueo sirve a todas las pestañas abiertas, y una recarga sigue desbloqueada. Los secretos aparecen enmascarados, y se revela un valor cada vez durante 2 minutos. La configuración se bloquea a petición, al cerrar sesión o tras el tiempo de inactividad que elija el miembro (de 5 minutos a 4 horas, 30 minutos por defecto), con el tope que fije la organización. Cuando un equipo tiene varias configuraciones, la consola abre la predeterminada del equipo. Consulta [Configuraciones por equipo](/es/docs/config-storage#configs-per-team).

## Ejecutar un comando

1. Busca el comando en el catálogo o con la paleta de comandos (Cmd-K o Ctrl-K).
2. Rellena el formulario. Los selectores listan máquinas, repositorios, datastores, almacenamientos, clústeres, proveedores de nube y estrategias de copia de seguridad, y también se acepta un valor escrito a mano.
3. Haz clic en **Ejecutar**. Cuando el comando pregunta primero, la pregunta aparece en la página debajo del formulario ([Aprobaciones](#approvals)). El comando y las claves de las partes de la configuración que el servicio abre para él viajan cifrados al servicio de comandos, y la salida vuelve en flujo continuo. Consulta [qué abre el servicio de comandos alojado, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Copia la línea de comandos equivalente de la CLI que muestra el formulario en una terminal o un script.

Cada ejecución se muestra como una tarjeta, con sus pasos y su resultado en **Ejecución** y el texto impreso en **Salida**. Un comando largo sigue en segundo plano, y se puede salir de la página. Si la configuración se bloquea mientras tanto, la tarjeta pide el desbloqueo y después continúa.

Los selectores filtran de forma dependiente: elegir una máquina acota a ella el selector de repositorios, y un generador de referencias compone `name:tag@machine`. Algunos selectores ejecutan un comando en vivo, por ejemplo los contenedores de una máquina.

Muchos comandos que cambian la configuración, como `config set` o `machine add`, se ejecutan también en el servicio de comandos. El servicio devuelve el cambio, y el navegador lo comprueba y lo guarda. Los comandos que no pueden ejecutarse allí, como `config edit`, van al editor de configuración de la consola, donde el cambio se cifra y se envía. Consulta [Proxy y ejecutor](/es/docs/proxy-and-executor) para saber qué comandos se ejecutan en remoto.

## Escribir un comando

El cuadro de texto del asistente también admite comandos, en su propia página y en el panel junto a cualquier otra página. Una línea que empieza por `rdc` se ejecuta directamente, y no se consulta a ningún modelo. Al escribir `/` se abre un menú con los comandos y las recetas. Consulta [Comandos en el cuadro de texto](/es/docs/ai-console#commands-in-the-text-box).

## Recetas

Una receta guía por una tarea con una pregunta cada vez, por ejemplo un primer servidor, una copia de una aplicación o una copia de seguridad con su prueba. Las recetas están encima de la lista de todos los comandos, en **Primeros pasos**, en un chat vacío y en el menú que abre `/`.

1. Elige una receta. Una tarjeta dice qué hace, qué comandos ejecuta aquí y qué queda después.
2. Responde a cada pregunta con **Sí** o **Ahora no**. Solo se pregunta por lo que falta en este sistema, y cada comando pide las aprobaciones que siempre necesita.
3. Al final, la receta ofrece eliminar lo que ha creado o conservarlo.

Una receta continúa cuando se abre otra página. **Ahora no** la termina y nombra lo que se ha creado hasta entonces.

## Aprobaciones

Un comando peligroso modifica o elimina datos en una máquina o un repositorio y necesita una aprobación.

- **Modo seguro (predeterminado).** La consola muestra el comando completo y pide una pulsación de la clave de aprobación, válida una sola vez para ese comando. Un comando que destruye algo pide además el nombre de su objetivo, escrito a mano.
- **Permitir con riesgo.** Cuando la organización lo activa, un miembro lo enciende durante un periodo de 15 minutos a 8 horas. Un banner muestra la hora de fin, y termina antes si la configuración se bloquea.
- **No cubierto.** Los repositorios grand y el borrado de repositorios enteros preguntan también mientras Permitir con riesgo está activado, y Permitir con riesgo no cubre los comandos que propone una IA. La IA te pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar.

Por defecto, la passkey de desbloqueo también aprueba. Consulta [Claves de desbloqueo y claves de aprobación](/es/docs/config-storage#unlock-keys-and-approval-keys).

## Añadir una máquina

El servicio de comandos se conecta solo a las máquinas con una identidad de host registrada. Para una máquina nueva, la consola muestra la huella y un administrador la confirma una sola vez. Una clave de host que cambia se rechaza hasta que un administrador confirma la nueva.

## Navegar

- **Comandos**, en el menú, reúne las recetas, una tarjeta para cada tipo de recurso y todos los comandos.
- **Las páginas de recursos** listan máquinas, repositorios y trabajos, con los comandos asociados como acciones.
- **[Trabajos](/es/docs/portal-runs)** conserva los comandos de los últimos 30 días, para revisar un resultado y volver a ejecutar un comando.

## Relacionado

- [Almacenamiento de configuración](/es/docs/config-storage)
- [Proxy y ejecutor](/es/docs/proxy-and-executor)
- [Modelo de seguridad](/es/docs/security-model)
