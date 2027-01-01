---
title: Operaciones con agentes
description: Hallazgos, el vigilante del equipo, los chats automáticos, las etiquetas de stack y Compartir comentarios en el portal web de Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: es
sourceHash: "65ce84b8bfcd76de"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

Las operaciones con agentes convierten los problemas de las máquinas de un equipo en trabajo que el equipo puede ver y atender. Cada problema que encuentran las comprobaciones, como un contenedor detenido o una copia de seguridad atrasada, abre un chat compartido. Un aviso de seguridad abre en cambio un caso, y su chat empieza cuando un miembro selecciona **Corregir con IA**. Las comprobaciones que detectan los problemas son deterministas y no llaman a ningún modelo. Un modelo se ejecuta solo después de que una persona haga clic.

## Hallazgos

Cada problema es un hallazgo con un origen (aviso, salud, copia de seguridad, análisis forense o comentarios), un código, una gravedad (info, warning, error o critical) y un sujeto. Un hallazgo puede estar abierto, en corrección, corregido, pospuesto o descartado. Cuando uno se resuelve, marca su chat como resuelto y lo conserva.

Cada código se asocia a una clase de corrección que limita la autonomía del agente:

- **Auto-safe.** Reparaciones de bajo riesgo, como reiniciar un contenedor o recortar imágenes sin usar. Se ejecutan con un miembro del equipo presente y dentro de una [ventana desatendida](/es/docs/agentic-operations-unattended).
- **Auto-with-backup.** Solo se ejecuta tras una instantánea correcta y después de que una persona responda a la tarjeta de pregunta.
- **Operator-only.** El chat muestra el comando exacto y nunca lo ejecuta.

Las correcciones de avisos nunca son automáticas ([Avisos de seguridad](/es/docs/security-advisories)).

El servidor guarda solo códigos, gravedades, estados y sujetos con hash. Los nombres de repositorios, los nombres de contenedores y las líneas de registro permanecen en el cuerpo cifrado del chat, que solo se puede leer con la configuración desbloqueada. Un fallo de copia de seguridad llega como un código de motivo, y su detalle en texto libre se cifra en la máquina.

## Activar el vigilante del equipo

1. Un administrador del equipo abre los ajustes del equipo.
2. Define el intervalo de comprobación: desactivado (el valor predeterminado), 15 minutos, 30 minutos, 1 hora o 4 horas.

Las comprobaciones se ejecutan en el navegador de un miembro del equipo que tenga la consola abierta y desbloqueada, y sin un miembro así no se ejecuta nada. Con un intervalo de 1 hora, un contenedor que se detuvo a las 09:10 abre un chat antes de las 10:10. Solo una sesión desbloqueada ejecuta comprobaciones a la vez.

## Chats automáticos

Cada hallazgo abierto, nuevo o modificado, abre o actualiza un chat, que empieza con texto determinista como el contenedor, el código de salida y las últimas líneas del registro. Los chats automáticos se comparten con el equipo y se listan en la sección **Automáticas** del historial de chats, encima de Pinned.

Una respuesta es el clic de consentimiento que pone en marcha el modelo con el proveedor de IA en uso. En una corrección auto-safe, **Corregir** marca el hallazgo como en corrección para todo el equipo y abre su chat. El asistente te pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar ([Assistant Chat](/es/docs/ai-console#assistant-chat)).

## Etiquetas de stack

Las etiquetas de stack nombran los componentes que ejecuta un repositorio, como nginx, postgres o php. Dirigen las alertas de seguridad al equipo adecuado. Se guardan sin cifrar y proceden de una lista fija de componentes.

1. Selecciona **Proponer etiquetas** en un repositorio. Una breve conversación con el agente lee los archivos compose, las imágenes y los procesos en ejecución. Una etiqueta necesita como prueba un proceso en ejecución, una capa de imagen o un paquete instalado, y cada una lleva una línea de esa prueba.
2. Aprueba, edita o rechaza cada etiqueta. No se guarda nada antes de eso.
3. O bien añade y quita componentes de la lista a mano, sin el agente.

## Compartir comentarios

**Compartir comentarios** está en el menú más del editor de mensajes. Tras una caída del ejecutor, un turno fallido o un error de página, el chat también muestra una tarjeta que lo ofrece, y no se hace ninguna llamada al modelo hasta que se hace clic en la tarjeta. El agente hace unas preguntas y luego redacta un informe con los datos sensibles eliminados. No se envía nada hasta que se apruebe el borrador.

Una línea bajo la barra del chat dice "Rediacc uses AI and can make mistakes." y enlaza a esta página.

## Relacionado

- [Ventana desatendida y clave de máquina](/es/docs/agentic-operations-unattended)
- [Avisos de seguridad](/es/docs/security-advisories)
- [La IA en el portal web](/es/docs/ai-console)
