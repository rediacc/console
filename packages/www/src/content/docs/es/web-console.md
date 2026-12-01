---
title: Consola web
description: Ejecute toda la CLI rdc desde el navegador con formularios, selectores de recursos, aprobaciones e historial de ejecuciones
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: es
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Consola web

La consola web es una interfaz de navegador sobre toda la CLI `rdc`. Cada comando de la CLI aparece en la consola con un formulario, validación, selectores de recursos y un botón Ejecutar. La consola se genera a partir del contrato de la CLI, así que cualquier comando que tenga la CLI también lo tiene la consola, y los comandos nuevos aparecen automáticamente.

Está en el portal web, en `/account/console`.

## Disponibilidad

La consola web es una función de pago. Está incluida en los planes de pago y oculta en el plan Community. El acceso depende además del rol, de modo que un administrador de la organización decide quién la ve.

## Relación con el almacenamiento de configuración

La consola lee los recursos (máquinas, repositorios, etc.) del almacén de configuración cifrado y los descifra únicamente en el navegador.

- **Mientras está bloqueada**, el catálogo completo de comandos, el formulario de cada uno y sus parámetros se pueden explorar libremente.
- **Para ejecutar comandos y usar los selectores**, primero se desbloquea la configuración con una clave de desbloqueo: una passkey con PRF o el código de recuperación (véase [Almacenamiento de configuración](/es/docs/config-storage)).

La clave de la organización permanece dentro de un worker en segundo plano del navegador y no se puede exportar. Un solo desbloqueo sirve a todas las pestañas abiertas, y al recargar la página sigue desbloqueada. Los secretos aparecen enmascarados, y se muestra un valor cada vez durante 2 minutos. La configuración se bloquea a petición, al cerrar sesión o tras el tiempo de inactividad que elija el miembro (de 5 minutos a 4 horas, 30 por defecto), con el tope que fije la organización.

## Selectores de recursos

Una vez desbloqueada, los formularios de comandos sustituyen los campos de texto libre por selectores alimentados con la configuración descifrada: máquinas, repositorios, datastores, almacenamientos, clústeres, proveedores de nube y estrategias de backup. Algunos selectores se resuelven en vivo ejecutando un comando, por ejemplo los contenedores de una máquina o los snapshots de un datastore.

Los selectores se filtran entre sí: al elegir una máquina, el selector de repositorios se limita a esa máquina. Para las referencias de repositorio, un constructor de referencias compone la forma completa `name:tag@machine` a partir de cada elección. Los selectores son sugerencias, no restricciones, y también se acepta un valor escrito a mano.

## Ejecutar comandos

El botón Ejecutar envía el comando al servicio de comandos, sellado de extremo a extremo, junto con solo los secretos que ese comando necesita. El servicio lo ejecuta, devuelve la salida sellada en streaming y olvida los secretos cuando el comando termina. En [Proxy y Executor](/es/docs/proxy-and-executor) se explica cómo funciona y qué comandos se ejecutan así.

Los comandos que solo editan la configuración (por ejemplo, crear una entrada de máquina) no se ejecutan de forma remota. La consola los dirige al editor de configuración integrado, donde el cambio se cifra y se sube como cualquier otra edición de la configuración.

Cada formulario muestra además la línea de comandos equivalente de la CLI, de modo que todo lo preparado en la consola se puede copiar tal cual a una terminal o a un script.

## Aprobaciones

Un comando peligroso, es decir, uno que modifica o elimina datos en una máquina o repositorio, necesita una aprobación.

- **Modo seguro (por defecto).** La consola muestra el comando completo y pide un toque con la clave de aprobación. La aprobación cubre exactamente ese comando, una sola vez.
- **Dangerously allow.** Cuando la organización lo habilita, un miembro lo activa durante un periodo de 15 minutos a 8 horas. Los comandos peligrosos se ejecutan entonces sin toque, un banner muestra la hora de finalización en todas las páginas y termina antes si la configuración se bloquea.
- **Siempre pregunta.** Los repositorios grand, la eliminación de repositorios completos y todo comando que proponga una IA piden aprobación en cualquier modo.

Una clave de aprobación es cualquier passkey; por defecto, la passkey de desbloqueo también aprueba. Véase [Almacenamiento de configuración](/es/docs/config-storage#unlock-keys-and-approval-keys).

## Máquinas e identidad del host

El servicio de comandos solo se conecta a máquinas cuya identidad de host está registrada. Para una máquina nueva, un administrador la registra una vez: la consola escanea la clave de host de la máquina y muestra su huella, y el administrador la confirma. Una máquina cuya clave de host cambia se rechaza hasta que un administrador confirme la nueva.

## Cómo orientarse

- **Páginas de recursos**: las máquinas, los repositorios y los jobs tienen páginas de lista y de detalle, con los comandos pertinentes como acciones.
- **Paleta de comandos**: Cmd-K (Ctrl-K) lleva a cualquier comando o recurso por su nombre.
- **Historial de ejecuciones**: las ejecuciones anteriores se conservan por sesión, para revisar la salida y repetirlas con los mismos parámetros.

## Páginas relacionadas

- [Almacenamiento de configuración](/es/docs/config-storage), configuración y desbloqueo del almacén de configuración cifrado
- [Proxy y Executor](/es/docs/proxy-and-executor), el modelo de ejecución detrás del botón Ejecutar
- [Modelo de seguridad](/es/docs/security-model), aprobaciones, el servicio de comandos y qué protege el navegador
