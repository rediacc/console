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
sourceHash: "e8f995153b58eca2"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Consola web

La consola web es una interfaz de navegador sobre la CLI `rdc`, en `/account/console`. Se genera a partir del contrato de la CLI, así que cada comando tiene un formulario, validación, selectores de recursos y un botón Run, y los comandos nuevos aparecen automáticamente.

La consola es una función de pago, oculta en el plan Gratis, y está limitada por roles para que un administrador de la organización controle quién la ve.

## Desbloquear la configuración

La consola lee las máquinas, los repositorios y otros recursos del [almacén de configuración](/es/docs/config-storage) cifrado y los descifra solo en el navegador.

- **Bloqueada**, se puede explorar el catálogo de comandos y todos los formularios.
- **Desbloqueada**, los comandos se ejecutan y los selectores se rellenan desde la configuración. Desbloquea con una passkey PRF o con el código de recuperación.

Un desbloqueo sirve a todas las pestañas abiertas, y una recarga sigue desbloqueada. Los secretos aparecen enmascarados, y se revela un valor cada vez durante 2 minutos. La configuración se bloquea a petición, al cerrar sesión o tras el tiempo de inactividad que elija el miembro (de 5 minutos a 4 horas, 30 por defecto), con el tope que fije la organización. Cuando un equipo tiene varias configuraciones, la consola abre la predeterminada del equipo. Consulta [Configuraciones por equipo](/es/docs/config-storage#configs-per-team).

## Ejecutar un comando

1. Busca el comando en el catálogo o con la paleta de comandos (Cmd-K o Ctrl-K).
2. Rellena el formulario. Los selectores listan máquinas, repositorios, datastores, almacenamientos, clústeres, proveedores de nube y estrategias de copia de seguridad, y también se acepta un valor escrito a mano.
3. Haz clic en **Run**. El comando y solo los secretos que necesita viajan cifrados al servicio de comandos, y la salida vuelve en flujo continuo.
4. Copia la línea de comandos equivalente de la CLI que muestra el formulario en una terminal o un script.

Los selectores filtran de forma dependiente: elegir una máquina acota a ella el selector de repositorios, y un generador de referencias compone `name:tag@machine`. Algunos selectores ejecutan un comando en vivo, por ejemplo los contenedores de una máquina.

Los comandos que solo editan la configuración, como crear la entrada de una máquina, no se ejecutan en remoto. La consola los envía a su editor de configuración, donde el cambio se cifra y se envía como cualquier edición de configuración. Consulta [Proxy y ejecutor](/es/docs/proxy-and-executor) para saber qué comandos se ejecutan en remoto.

## Aprobaciones

Un comando peligroso modifica o elimina datos en una máquina o un repositorio y necesita una aprobación.

- **Modo seguro (predeterminado).** La consola muestra el comando completo y pide una pulsación de la clave de aprobación, válida una sola vez para ese comando.
- **Dangerously allow.** Cuando la organización lo activa, un miembro lo enciende durante un periodo de 15 minutos a 8 horas. Un banner muestra la hora de fin, y termina antes si la configuración se bloquea.
- **No cubierto.** Los repositorios grand y el borrado de repositorios enteros preguntan también mientras Dangerously allow está activado, y Dangerously allow no cubre los comandos que propone una IA.

Por defecto, la passkey de desbloqueo también aprueba. Consulta [Claves de desbloqueo y claves de aprobación](/es/docs/config-storage#unlock-keys-and-approval-keys).

## Añadir una máquina

El servicio de comandos se conecta solo a las máquinas con una identidad de host registrada. Para una máquina nueva, un administrador confirma una sola vez la huella que muestra la consola. Una clave de host que cambia se rechaza hasta que un administrador confirma la nueva.

## Navegar

- **Las páginas de recursos** listan máquinas, repositorios y trabajos, con los comandos asociados como acciones.
- **El historial de ejecuciones** guarda las ejecuciones pasadas por sesión, para revisar la salida y volver a ejecutar con los mismos parámetros.

## Relacionado

- [Almacenamiento de configuración](/es/docs/config-storage)
- [Proxy y ejecutor](/es/docs/proxy-and-executor)
- [Modelo de seguridad](/es/docs/security-model)
