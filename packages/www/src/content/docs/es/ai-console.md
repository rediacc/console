---
title: La IA en el portal web
description: "El chat de IA del portal: qué puede hacer, cuándo pregunta antes de cambiar algo y cuándo no, los proveedores de IA, el uso y los créditos."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: es
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

El portal web incluye tres páginas de IA: el chat del asistente, la lista de proveedores que usa el chat y una página que informa del uso de modelos y del saldo de créditos de Rediacc AI. El chat lee su perfil de IA de la configuración cifrada, por lo que el envío queda desactivado mientras la configuración está bloqueada ([Almacenamiento de configuración](/es/docs/config-storage)).

**¿El chat cambia cosas sin preguntar?** Algunas cosas, sí. Pregunta antes de algunos pasos y hace otros cambios sin preguntar, como instantáneas de copia de seguridad, forks y cambios dentro de un fork. Las reglas están en [Chat del asistente](#assistant-chat).

## Chat del asistente

El chat en **/account/console/ai** es una conversación con un modelo que puede leer y operar la infraestructura de la organización con los mismos comandos que la [consola web](/es/docs/web-console). Responde a preguntas como qué repositorios están en marcha, cuándo se ejecutó por última vez cada copia de seguridad o si algo no está sano, y actúa según la respuesta.

1. Abre el chat y escribe una pregunta o una instrucción. Stop detiene una respuesta que aún se está generando. Los [comandos](#commands-in-the-text-box) van en el mismo cuadro.
2. Para no tener que nombrar un recurso, abre el chat desde la página de una máquina o de un repositorio, que lo adjunta como contexto.
3. Si quieres, elige el modelo y el esfuerzo. Ambos toman por defecto el perfil del proveedor y se aplican al siguiente mensaje.
4. Revisa cada comando que el chat retenga a la espera de aprobación. El chat muestra el comando completo, y una aprobación ejecuta ese comando una vez. Algunas aprobaciones requieren una pulsación de la passkey. Permitir con riesgo no cubre los comandos que propone la IA ([Aprobaciones](/es/docs/config-storage#approvals)).

La IA puede equivocarse. Pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar: lee registros y archivos, toma instantáneas de copia de seguridad, crea forks y hace en un fork cambios que se pueden deshacer. Un comando de shell permitido en un fork puede eliminar archivos allí. Ten una copia de seguridad probada antes de empezar.

Un mensaje editado conserva la versión anterior, y las flechas de versión permiten moverse entre ramas. Las conversaciones se listan por uso reciente y se pueden fijar, reabrir y eliminar. Abrir una conversación guardada requiere la configuración desbloqueada. Los contadores de tokens junto a una respuesta muestran los tokens de entrada y de salida, y una etiqueta de créditos muestra el saldo cuando el proveedor es Rediacc AI.

## Comandos en el cuadro de texto

El cuadro de texto del chat admite comandos además de palabras. Un comando se ejecuta directamente, y no se consulta a ningún modelo. Esto funciona también donde no hay ningún proveedor de IA configurado.

1. Escribe `rdc` y un espacio. El cuadro se convierte en una línea de comandos con sugerencias. O escribe `/` para ver un menú con lo que puede hacer el chat, como los comandos, las recetas, los trabajos, un chat nuevo y la ayuda. Si sigues escribiendo, también se encuentra el comando que coincide.
2. Pulsa Intro para ejecutar la línea. Un comando que necesita una aprobación pregunta primero, como en toda la consola. Una línea a la que le falta algo no se ejecuta, y **Rellenar en un formulario** abre su formulario allí mismo.
3. Pega varias líneas que empiecen cada una por `rdc` para obtener una lista. Muestra cada paso y lo que se interpone antes de que se ejecute el primero, y el primero que falla detiene los demás.
4. Pulsa la flecha arriba en el cuadro vacío para recuperar el último comando.

Un comando conocido sin `rdc` solo se ofrece como comando. Intro lo envía al asistente como palabras. **Preguntar al asistente en su lugar** hace lo mismo con una línea que empieza por `rdc`.

**¿Lee el asistente estos comandos?** Con el siguiente mensaje, sí: el comando y hasta 4000 caracteres de su salida van al proveedor de IA. Cada comando lo indica, y una sola pulsación lo oculta al asistente. **Ocultar mis comandos al asistente**, en el menú de ajustes del chat, lo hace con todos los comandos de una persona. Los propietarios y administradores pueden hacerlo para todos los miembros en la página de proveedores de IA.

Los comandos que se ejecutan sin ninguna conversación abierta están en **Mis comandos**. El asistente no los lee nunca.

**¿Qué se está ejecutando?** Mientras un comando se ejecuta, ha fallado sin que nadie lo haya visto o espera una respuesta, un pequeño indicador junto al botón de enviar lo señala. Al pulsarlo, o al escribir `/runs` en el cuadro vacío, se abre sobre el cuadro una lista corta desde la que se abre cada trabajo. En otras páginas, el indicador está junto al botón del asistente. Todos los trabajos de los últimos 30 días están en [Trabajos](/es/docs/portal-runs).

## Ajustes del portal en el chat

El chat puede ayudar con el propio portal. Responde con botones y tarjetas que dibuja la página, y nada se abre ni cambia antes de un clic.

1. **Encuentra un ajuste.** Pregunta dónde está un ajuste, por ejemplo «¿Dónde añado un miembro?». La respuesta tiene un botón **Muéstrame** que abre la página y enmarca el ajuste un momento. Cuando un rol no puede abrir una página, el chat dice quién puede.
2. **Recibe consejos de seguridad.** Pregunta «¿Qué nos haría estar más seguros?». Los propietarios y administradores ven como máximo tres puntos pendientes de la [lista de seguridad](/es/docs/organization-security), cada uno con un botón a su página. El navegador crea esta lista, y la IA no la ve.
3. **Cambia un ajuste personal.** Pide otro idioma del portal, un aspecto oscuro o claro, o activar o desactivar los avisos en ventanas emergentes. Una tarjeta muestra el valor anterior y el nuevo. **Cambiar** lo aplica, y **Deshacer** recupera el valor anterior.
4. **Haz más estricta una regla.** Los propietarios y administradores pueden exigir la autenticación de dos factores a todos, o fijar un tiempo de inactividad más corto. La tarjeta dice primero a quién afecta la regla, y cada cambio necesita una llave de acceso. Una regla solo se relaja en su propia página.

El chat no cambia miembros, roles, planes, pagos, contraseñas ni la bóveda. Indica la página donde una persona lo hace. No escribas contraseñas, claves ni códigos de recuperación en el chat, porque el chat se guarda.

## Proveedores de IA

La lista en **/account/console/ai-providers** decide qué modelos puede usar el asistente. Un proveedor es un perfil: un preajuste (como Anthropic o un endpoint personalizado), una URL base, un modelo, un tamaño máximo de salida y un esfuerzo predeterminado opcional. Las claves se escriben en la configuración cifrada, y el servidor de cuentas solo las guarda cifradas. Para el chat de IA, el servicio de comandos alojado abre solo la clave del proveedor en uso, en su memoria de trabajo ([qué abre, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Con un servicio de comandos autoalojado, Rediacc no puede abrirlas.

1. Selecciona **Añadir proveedor**, rellena el perfil y guarda. Edit modifica un perfil existente, y dejar la clave en blanco conserva la almacenada.
2. Selecciona **Probar**. Una llamada real debe usar una herramienta de prueba y responder. El resultado muestra si ha pasado o fallado con un motivo, el estado HTTP, la latencia y las capacidades observadas (streaming, herramientas).
3. Selecciona **Usar como predeterminado** para fijar el perfil con el que arranca el asistente. **Quitar** lo elimina de la configuración.

Los proveedores se aplican a una configuración. Los proveedores de la organización valen para todos los equipos que no tengan uno propio, y los proveedores del equipo tienen preferencia en ese equipo. Los propietarios y administradores gestionan los proveedores de la organización, y los administradores de equipo gestionan los de su equipo. El bloque de política de modelos de la misma página restringe qué modelos pueden usar los miembros.

Con cada mensaje, el asistente envía al modelo el idioma del portal y el rol de la persona que escribe. Un propietario o administrador puede activar que se envíen también el nombre de esa persona, los nombres de sus equipos y el nombre de la organización. Al principio está desactivado. Para activarlo se necesita una llave de acceso. No se añaden direcciones de correo electrónico. El modelo puede repetir estos datos en una respuesta, y las respuestas se guardan con el chat.

## Rediacc AI

Rediacc AI está previsto para el plan Enterprise y todavía no está disponible. Con él, una organización no necesita una clave de proveedor propia. Rediacc elige el modelo, y las solicitudes se pagan con créditos. Se ofrecerá con el plan Enterprise, en los países que permite el proveedor del modelo.

1. Cuando esté disponible, un propietario o administrador abre **/account/ai-credits** y acepta el texto sobre Rediacc AI para la organización. Los miembros pueden leer el texto.
2. El consentimiento puede retirarse en la misma página o con un correo electrónico a [contact@rediacc.com](mailto:contact@rediacc.com). Entonces Rediacc AI se detiene para la organización.

Anthropic Ireland, Limited responde el chat, y Cloudflare, Inc. lo transmite. Son subencargados de Rediacc, y el [Acuerdo de encargo de tratamiento de datos](/es/data-processing-agreement) los nombra. Los secretos conocidos se enmascaran antes; los secretos desconocidos y los datos personales, no. Los secretos de menos de seis caracteres no siempre se enmascaran. No uses Rediacc AI con categorías especiales de datos personales (por ejemplo, datos de salud) ni con información sujeta a secreto profesional. La [Política de privacidad](/es/privacy-policy) indica cuánto tiempo se conservan el texto y los registros.

## Uso y créditos de IA

La página **/account/ai-credits**, que se muestra como la pestaña AI de los ajustes de la cuenta, informa del uso de modelos y del saldo de créditos de Rediacc AI.

1. Elige un periodo. Define la ventana de todas las tablas.
2. Consulta el uso por día, por modelo y por miembro: llamadas, llamadas fallidas, y tokens de entrada, de salida y en caché. Los propietarios y administradores ven a todos los miembros, y los miembros solo ven lo suyo.
3. Selecciona **Exportar CSV** para descargar el periodo.

En los planes que incluyen Rediacc AI, los lotes de créditos muestran lo concedido, cuándo vence cada uno y su estado (activo, caducado o reembolsado). Un saldo bajo se señala, y los créditos se añaden a través del soporte. La página indica cuándo Rediacc AI está desactivado para la organización o en pausa para todos. El uso con las claves de proveedor propias de la organización también aparece aquí.

## Relacionado

- [Operaciones con agentes](/es/docs/agentic-operations)
- [Consola web](/es/docs/web-console)
- [Almacenamiento de configuración](/es/docs/config-storage)
