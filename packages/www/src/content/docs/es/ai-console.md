---
title: IA en el portal web
description: El chat del asistente de la consola, la lista de proveedores de IA y la página de uso y créditos de IA en el portal web de Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 13
language: es
sourceHash: "ec4ebd23e579d14a"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# IA en el portal web

El portal web incluye tres páginas de IA: el chat del asistente, la lista de proveedores en la que se apoya el chat y una página que informa del uso de modelos y del saldo de créditos de Rediacc AI. Cada sección indica para qué sirve la página y cuáles son sus acciones principales.

## Chat del asistente

El chat del asistente, en **/account/console/ai**, es una conversación con un modelo que puede leer y operar la infraestructura de la organización con los mismos comandos que ofrece la [consola web](/es/docs/web-console). Sirve para preguntas como qué repositorios están en marcha, cuándo se hizo cada copia de seguridad por última vez o si algo no va bien, y para actuar según la respuesta.

Acciones principales:

- **Preguntar o dar una instrucción.** El cuadro de escritura envía el mensaje, y Detener corta una respuesta que aún se está transmitiendo. Las sugerencias del chat vacío cubren máquinas, repositorios, copias de seguridad y estado de salud.
- **Añadir contexto.** Un chat abierto desde la página de una máquina o de un repositorio puede adjuntar ese recurso, así que la pregunta no necesita nombres.
- **Elegir modelo y esfuerzo.** Ambos selectores toman por defecto el ajuste del perfil del proveedor y se aplican al siguiente mensaje.
- **Aprobar comandos.** Cada comando que propone el asistente y que modifica o elimina datos pide su propia aprobación: el chat muestra el comando completo, y un toque con la clave de aprobación ejecuta exactamente ese comando, una sola vez. Esto se cumple en todos los modos, incluido Dangerously allow, así que el asistente nunca ejecuta un comando peligroso sin el toque de una persona. Véase [Aprobaciones](/es/docs/config-storage#approvals).
- **Editar y ramificar.** Un mensaje editado conserva la versión anterior, y las flechas de versión se mueven entre ramas.
- **Gestionar el historial.** Las conversaciones se ordenan por uso reciente y se pueden fijar, reabrir y eliminar. Abrir una conversación guardada exige que la configuración esté desbloqueada.

El chat lee su perfil de IA de la configuración cifrada, por lo que el envío queda desactivado mientras la configuración esté bloqueada. Consulte [Almacenamiento de configuración](/es/docs/config-storage) para desbloquearla. Los contadores de tokens junto a una respuesta muestran los tokens de entrada y de salida, y un indicador de créditos muestra el saldo cuando el proveedor es Rediacc AI.

## Proveedores de IA

La lista de proveedores, en **/account/console/ai-providers**, decide qué modelos puede usar el asistente. Cada proveedor es un perfil formado por un preajuste (por ejemplo Anthropic o un endpoint propio), una URL base, un modelo, un tamaño máximo de salida y un esfuerzo predeterminado opcional. Las claves se escriben en la configuración cifrada y nunca se envían a Rediacc.

Acciones principales:

- **Añadir proveedor** abre el formulario del perfil, y Editar modifica un perfil existente. Una clave que se deja en blanco conserva la almacenada.
- **Probar** ejecuta una llamada real en la que el modelo debe invocar una herramienta de prueba y responder. El resultado indica éxito o fallo con su motivo, el estado HTTP, la latencia y las capacidades observadas (streaming, herramientas).
- **Hacer predeterminado** marca el perfil con el que arranca el asistente.
- **Eliminar** borra el perfil de la configuración.

Los proveedores pertenecen a una configuración. Los de la organización se aplican a todos los equipos que no tienen uno propio, y los de equipo tienen prioridad para ese equipo. Propietarios y administradores gestionan los proveedores de la organización, y los administradores de equipo los de su equipo. La organización también puede restringir qué modelos pueden usar sus miembros desde el bloque de política de modelos de la misma página.

## Uso y créditos de IA

La página de **/account/ai-credits**, que aparece como la pestaña IA de los ajustes de la cuenta, informa de para qué se usaron los modelos y de cuál es el saldo de créditos de Rediacc AI. Sirve para revisar el coste y detectar un gasto inesperado.

Acciones principales:

- **Elegir un periodo.** El selector de periodo fija la ventana de todas las tablas.
- **Leer el uso.** El uso se desglosa por día, por modelo y por miembro, con llamadas, llamadas fallidas y tokens de entrada, de salida y en caché. Un propietario o administrador ve a todos los miembros en todos los proveedores, y un miembro solo ve su uso personal.
- **Exportar CSV** descarga el uso del periodo.
- **Leer el saldo de créditos.** En los planes que incluyen Rediacc AI, el saldo y los lotes de créditos muestran qué se concedió, cuándo caduca cada lote y su estado (activo, caducado o reembolsado). Un saldo bajo se señala, y los créditos se añaden a través del soporte. Cuando Rediacc AI está desactivado para la organización o en pausa para todos, la página lo indica.

Aquí también se informa del uso con las claves de proveedor propias de la organización, tanto si el plan incluye créditos de Rediacc AI como si no.
