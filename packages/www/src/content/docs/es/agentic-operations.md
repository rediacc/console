---
title: Operaciones agénticas
description: Hallazgos, el vigilante del equipo, chats automatizados, la ventana desatendida y la clave de máquina con sus riesgos, etiquetas de stack y Compartir comentarios en el portal web de Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: es
sourceHash: "17d41d0fb69cd96a"
sourceCommit: "22965a8093b04bca39db5ec0fa47924c44ed51c9"
---

# Operaciones agénticas

Las operaciones agénticas convierten los problemas de las máquinas de un equipo en trabajo que el equipo puede ver y atender: un servicio detenido, un contenedor en bucle de fallos, una copia de seguridad fallida, un componente expuesto o un agente averiado abren cada uno un chat compartido. Las comprobaciones que los detectan son deterministas y no llaman a ningún modelo. Un modelo se ejecuta solo después del clic de una persona.

## Hallazgos

Todo problema es un hallazgo con una fuente, un código, una gravedad y un sujeto. Las fuentes son advisory, health, backup, forensics y feedback. La gravedad es info, warning, error o critical.

Cada código corresponde a una clase de corrección que decide cuánta autonomía tiene el agente:

- **Auto-safe.** Reparaciones de bajo riesgo, como reiniciar un contenedor o recortar imágenes sin uso. Pueden ejecutarse con un miembro del equipo presente y dentro de una ventana desatendida.
- **Auto-with-backup.** Se ejecuta solo tras una instantánea correcta y solo después de que una persona responda la tarjeta de pregunta.
- **Operator-only.** El chat imprime el comando exacto y nunca lo ejecuta.

Toda estrategia de corrección de un aviso queda fuera de las clases automáticas y siempre se pregunta. Consulte [Avisos de seguridad](/es/docs/security-advisories).

El servidor guarda códigos, gravedades, estados y sujetos con hash, de modo que los recuentos y las listas de chats sobreviven a una recarga, al dispositivo de otro miembro y a un desbloqueo caducado. Los nombres de repositorios y contenedores, las líneas de registro y cualquier otro detalle permanecen en el cuerpo cifrado del chat y solo se pueden leer tras desbloquear la configuración.

Un hallazgo está open, fixing, fixed, snoozed o dismissed. Un hallazgo que se resuelve actualiza su chat a resuelto y lo conserva.

Los fallos de copia de seguridad llegan como un código de motivo de una lista fija, por ejemplo almacén inaccesible, autenticación fallida, cuota superada, instantánea fallida o tiempo agotado. El detalle en texto libre se cifra en la máquina con la clave pública de la configuración y nunca sale de ella en claro.

## El vigilante del equipo

Un administrador del equipo fija el intervalo de comprobación en los ajustes del equipo: desactivado, cada 15 minutos, 30 minutos, 1 hora o 4 horas. El valor predeterminado es desactivado.

Las comprobaciones se ejecutan en el navegador de un miembro del equipo que tiene la consola abierta y desbloqueada. Sin ese miembro, no se ejecuta nada. Con un intervalo de 1 hora, un contenedor que se detuvo a las 09:10 abre un chat antes de las 10:10.

Cada equipo tiene un arrendamiento de comprobación. Una sesión desbloqueada lo reclama, lo renueva cada minuto y lo libera al bloquear o cerrar. La sesión de un segundo miembro ve el arrendamiento y permanece inactiva, así que una comprobación nunca se ejecuta dos veces. Si el titular cierra la pestaña, el arrendamiento caduca y otra sesión desbloqueada toma el relevo.

Una ejecución lee el estado de las máquinas, el de los repositorios, el análisis forense de los contenedores que fallan y el estado de las copias de seguridad del equipo, asigna cada resultado a un hallazgo y envía al servidor solo códigos, gravedades y sujetos con hash.

## Chats automatizados

Cada hallazgo abierto, nuevo o modificado, abre o actualiza exactamente un chat automatizado. El chat empieza con texto determinista construido a partir del hallazgo, por ejemplo el contenedor, su repositorio, el código de salida y las últimas líneas del registro.

Los chats automatizados se comparten con todo el equipo y aparecen en la sección **Automatizados** del historial de chats, por encima de Fijados, con la gravedad y el estado de cada uno. Cualquier miembro puede abrir uno y escribirle.

Una respuesta es el clic de consentimiento que inicia el modelo en el proveedor de IA propio de ese miembro. Una corrección auto-safe aparece como una acción de un clic. Cualquier otra corrección pasa por la tarjeta de pregunta, y una tarjeta marcada para el aprobador la responde un administrador del equipo. Consulte [Aprobaciones](/es/docs/security-advisories#approvals).

Una reclamación marca al miembro que trabaja en un hallazgo, de modo que un segundo miembro ve quién se ocupa y se une al mismo chat en lugar de iniciar otro.

## La ventana desatendida

De forma predeterminada no ocurre nada mientras no hay nadie presente. Un administrador del equipo puede permitir que el agente siga trabajando durante una ventana fija.

Al desbloquear, el administrador marca **Dejar que el agente trabaje mientras no haya nadie** y elige 8, 12 o 24 horas. Antes hay que marcar la casilla de peligro. La casilla empieza sin marcar, y la aceptación se registra con la versión del texto, la hora, el usuario y la organización. Una nueva versión del texto vuelve a preguntar antes del siguiente uso.

Durante la ventana:

- El ejecutor mantiene la clave de configuración solo en memoria, nunca en disco, hasta que termina la ventana.
- Ejecuta las comprobaciones con el intervalo del equipo y aplica únicamente correcciones auto-safe.
- Cualquier otra corrección, cualquier estrategia de aviso y cualquier decisión que pueda perder datos espera como tarjeta de pregunta en el chat automatizado, y los administradores del equipo reciben un aviso y una alerta.
- El ejecutor envía un latido cada 2 minutos. Una ventana sin latido durante 10 minutos se marca como detenida, se abre un hallazgo agent-stopped y se alerta al administrador que la abrió y a los administradores del equipo.

Al final de la ventana, el ejecutor no inicia trabajo nuevo y pregunta al administrador que la abrió: continuar hasta que termine la tarea actual, o eliminar el contenedor ahora. Continuar deja que la tarea en curso termine durante un máximo de 2 horas y después elimina el contenedor. En ambos casos se descarta la clave y se conserva el historial de chat del agente.

### Riesgos

Mientras nadie vigila, el agente puede detener un servicio, borrar datos que toca una corrección o aplicar un cambio erróneo. Rediacc usa IA, y la IA puede cometer errores. Los Términos de Rediacc se aplican a todo lo que el agente hace en una ventana.

El modo permanece desactivado en todas las instalaciones hasta que Rediacc marque como revisado el texto de consentimiento vigente. Hasta entonces la opción está deshabilitada con ese motivo.

Los pasos que pierden datos nunca los cubre una ventana, una autorización ni una concesión. Cada uno plantea su propia pregunta cuando se ejecuta.

## La clave de máquina permanente

Un propietario de la organización puede optar, en su lugar, por una clave en poder de la máquina que desbloquea una copia de la clave de la organización para comprobaciones desatendidas sin ventana. Tiene el mismo límite auto-safe y la misma puerta de revisión.

Su texto de peligro es más estricto: la clave de la máquina puede leer todas las configuraciones de la organización hasta que se revoque. La aceptación se registra por separado, la clave aparece en una lista con un botón Revocar, y una clave robada es una brecha de la que se informa al propietario mediante el aviso de brecha existente. Conviene activarla solo en una máquina de confianza física y administrativa.

## Etiquetas de stack

Las etiquetas de stack nombran los componentes que ejecuta un repositorio, por ejemplo nginx, postgres o php. Indican a Rediacc qué alertas de seguridad afectan al repositorio, de modo que una corrección urgente llega primero al equipo adecuado y el agente parte del componente correcto. Se guardan sin cifrar.

Las etiquetas salen de una lista fija de componentes que usan los avisos. Hay dos formas de establecerlas:

- **Proponer etiquetas.** Un clic en un repositorio inicia una conversación breve con el agente, que lee los archivos compose, las imágenes, los procesos en ejecución y los gestores de paquetes. Un documento que solo menciona una tecnología no es prueba: una etiqueta necesita un proceso en ejecución, una capa de imagen o un paquete instalado. Cada etiqueta propuesta lleva una línea de evidencia.
- **Elegir a mano.** Cualquier componente de la lista se puede añadir o quitar sin el agente.

La propuesta se muestra antes de guardar nada. Cada etiqueta se aprueba, se edita o se rechaza.

## Compartir comentarios

**Compartir comentarios** está en el menú más del compositor, con su propio icono. Cuando un ejecutor falla, un turno da error o se produce un error de página, el chat muestra una tarjeta pequeña que pregunta si se desea compartir comentarios. No se hace ninguna llamada al modelo hasta que se pulsa la tarjeta.

El agente entrevista al usuario con tarjetas de pregunta: qué se esperaba, qué salió mal y cómo podría mejorar. Después redacta un informe con los detalles sensibles eliminados. El borrador se puede editar, y no se envía nada a Rediacc hasta que se aprueba. Una conversación que contuvo un fallo real siempre produce un borrador que nombra el fallo.

## La nota de IA

Una línea bajo la barra del chat dice «Rediacc usa IA y puede cometer errores.» y enlaza a esta página.
