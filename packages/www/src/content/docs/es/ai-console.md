---
title: La IA en el portal web
description: El chat del asistente de la consola, la lista de proveedores de IA y la página de uso y créditos de IA en el portal web de Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: es
sourceHash: "07363a9a4d1aebb3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

El portal web incluye tres páginas de IA: el chat del asistente, la lista de proveedores que usa el chat y una página que informa del uso de modelos y del saldo de créditos de Rediacc AI. El chat lee su perfil de IA de la configuración cifrada, por lo que el envío queda desactivado mientras la configuración está bloqueada ([Almacenamiento de configuración](/es/docs/config-storage)).

## Chat del asistente

El chat en **/account/console/ai** es una conversación con un modelo que puede leer y operar la infraestructura de la organización con los mismos comandos que la [consola web](/es/docs/web-console). Responde a preguntas como qué repositorios están en marcha, cuándo se ejecutó por última vez cada copia de seguridad o si algo no está sano, y actúa según la respuesta.

1. Abre el chat y escribe una pregunta o una instrucción. Stop detiene una respuesta que aún se está generando.
2. Para no tener que nombrar un recurso, abre el chat desde la página de una máquina o de un repositorio, que lo adjunta como contexto.
3. Si quieres, elige el modelo y el esfuerzo. Ambos toman por defecto el perfil del proveedor y se aplican al siguiente mensaje.
4. Revisa cada comando que el chat retenga a la espera de aprobación. El chat muestra el comando completo, y una aprobación ejecuta ese comando una vez. Algunas aprobaciones requieren una pulsación de la passkey. Dangerously allow no cubre los comandos que propone la IA ([Aprobaciones](/es/docs/config-storage#approvals)).

La IA puede equivocarse. Pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar: lee registros y archivos, toma instantáneas de copia de seguridad, crea forks y hace en un fork cambios que se pueden deshacer. Un comando de shell permitido en un fork puede eliminar archivos allí. Ten una copia de seguridad probada antes de empezar.

Un mensaje editado conserva la versión anterior, y las flechas de versión permiten moverse entre ramas. Las conversaciones se listan por uso reciente y se pueden fijar, reabrir y eliminar. Abrir una conversación guardada requiere la configuración desbloqueada. Los contadores de tokens junto a una respuesta muestran los tokens de entrada y de salida, y una etiqueta de créditos muestra el saldo cuando el proveedor es Rediacc AI.

## Proveedores de IA

La lista en **/account/console/ai-providers** decide qué modelos puede usar el asistente. Un proveedor es un perfil: un preajuste (como Anthropic o un endpoint personalizado), una URL base, un modelo, un tamaño máximo de salida y un esfuerzo predeterminado opcional. Las claves se escriben en la configuración cifrada. Si usas nuestro servicio de comandos alojado, este las abre en su memoria de trabajo para llamar a tu proveedor; nuestro servidor de cuentas solo las guarda cifradas. Si ejecutas tu propio servicio, permanecen en tus servidores.

1. Selecciona **Add provider**, rellena el perfil y guarda. Edit modifica un perfil existente, y dejar la clave en blanco conserva la almacenada.
2. Selecciona **Test**. Una llamada real debe usar una herramienta de prueba y responder. El resultado muestra si ha pasado o fallado con un motivo, el estado HTTP, la latencia y las capacidades observadas (streaming, herramientas).
3. Selecciona **Make default** para fijar el perfil con el que arranca el asistente. **Remove** lo elimina de la configuración.

Los proveedores se aplican a una configuración. Los proveedores de la organización valen para todos los equipos que no tengan uno propio, y los proveedores del equipo tienen preferencia en ese equipo. Los propietarios y administradores gestionan los proveedores de la organización, y los administradores de equipo gestionan los de su equipo. El bloque de política de modelos de la misma página restringe qué modelos pueden usar los miembros.

## Uso y créditos de IA

La página **/account/ai-credits**, que se muestra como la pestaña AI de los ajustes de la cuenta, informa del uso de modelos y del saldo de créditos de Rediacc AI.

1. Elige un periodo. Define la ventana de todas las tablas.
2. Consulta el uso por día, por modelo y por miembro: llamadas, llamadas fallidas, y tokens de entrada, de salida y en caché. Los propietarios y administradores ven a todos los miembros, y los miembros solo ven lo suyo.
3. Selecciona **Export CSV** para descargar el periodo.

En los planes que incluyen Rediacc AI, los lotes de créditos muestran lo concedido, cuándo vence cada uno y su estado (activo, caducado o reembolsado). Un saldo bajo se señala, y los créditos se añaden a través del soporte. La página indica cuándo Rediacc AI está desactivado para la organización o en pausa para todos. El uso con las claves de proveedor propias de la organización también aparece aquí.

## Relacionado

- [Operaciones con agentes](/es/docs/agentic-operations)
- [Consola web](/es/docs/web-console)
- [Almacenamiento de configuración](/es/docs/config-storage)
