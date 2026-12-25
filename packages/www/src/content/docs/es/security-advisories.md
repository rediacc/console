---
title: Avisos de seguridad
description: Cómo llegan los avisos de seguridad a un equipo, cómo se comprueba la exposición, quién aprueba una corrección y cómo controlar lo que se recibe.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: es
sourceHash: "07c071a3bfbb96a4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Avisos de seguridad

Rediacc vigila las fuentes públicas de vulnerabilidades, selecciona las entradas que importan y las entrega a cada equipo como un caso. Un caso registra si los contenedores del equipo están afectados, quién se ocupa de él y qué corrección se eligió y aprobó.

## Fuentes y el feed seleccionado

- **Los registros de origen** proceden de la base de datos OSV y de la lista Known Exploited Vulnerabilities de la CISA. Una fuente inaccesible se muestra como no obtenida desde una hora, nunca como limpia.
- **Los avisos seleccionados** son las entradas publicadas por Rediacc: componentes y versiones afectados, una sonda de exposición, un prompt de corrección, una gravedad y un indicador de explotación conocida. Llegan como un feed firmado, y la firma de cada entrada se verifica antes de usarla.

Las instalaciones aisladas de la red importan un archivo de feed con `rdc advisory import <file>`.

## Preferencias

La tarjeta **Security advisories** de los ajustes define una gravedad mínima, los componentes que se omiten y si se reciben difusiones. Una difusión llega a todos los equipos porque no se sabe si están afectados hasta que se comprueba. Llega por defecto al propietario y a los administradores del equipo, y cada usuario puede excluirse. Los equipos con etiquetas de stack reciben además los avisos que coinciden ([Operaciones con agentes](/es/docs/agentic-operations#stack-labels)).

## El tablero de casos

`/account/advisories` lista los casos de un equipo con la gravedad, el estado, los repositorios afectados y los veredictos, quién tiene la reclamación, el chat compartido y las preguntas pendientes.

| Acción | Efecto |
|---|---|
| **Comprobar ahora** | Ejecuta la comprobación de exposición |
| **Corregir con IA** | El clic de consentimiento que pone en marcha el modelo con el proveedor del propio miembro |
| **Asignarme** | Marca al miembro como quien trabaja en ello; los demás ven quién lo tiene y se unen al chat |
| **Omitir**, **Posponer** | Cierra el caso con un motivo, o lo oculta durante 1, 7 o 30 días |

## Comprobación de exposición

`rdc advisory check <advisory-id> [<repo-ref>...]` ejecuta la sonda del aviso contra los contenedores, sin ninguna llamada a un modelo, y da a cada contenedor un veredicto: expuesto, vulnerable pero inaccesible, no afectado o desconocido (nunca se trata como seguro). Consulta [Avisos de seguridad: comprobaciones y correcciones](/es/docs/security-advisories-fixes#exposure-check).

## Estrategias de corrección

Las [estrategias](/es/docs/security-advisories-fixes#strategies) están definidas, cada una con su pérdida de datos indicada. La tarjeta de pregunta que las ofrece está prevista y aún no está conectada.

## Aprobaciones

Hoy el asistente trabaja en el chat del caso como en cualquier otro chat: pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar ([Assistant Chat](/es/docs/ai-console#assistant-chat)). Previsto y aún no conectado: un administrador del equipo responde a la estrategia, al alcance de la aprobación y a cada decisión con pérdida de datos, y gana la primera respuesta, que se guarda con el nombre de quien la dio.

Cuando eso esté conectado, una aprobación cubrirá un solo paso, todos los pasos seguros para los datos de la estrategia elegida en un repositorio, la misma estrategia en todos los repositorios afectados, o una autorización permanente para los pasos seguros del aviso en repositorios con nombre. Una aprobación está vinculada al plan, así que un plan distinto necesita la suya, y caduca a las 24 horas. Un paso que puede perder datos nunca se aprueba de antemano: pregunta cuando se ejecuta y ninguna autorización lo libera.

### Aprobar desde una alerta

1. Abre la alerta, que lleva a `/account/approve/` con la solicitud.
2. Lee el plan, que se muestra antes de preguntar nada.
3. Aprueba con una passkey vinculada a esa solicitud. Sin una passkey, se usan la sesión iniciada y una comprobación de verificación reforzada.

La misma página aprueba los comandos generados por la CLI, con un código de coincidencia. Aprueba solo cuando coincide con el código que se muestra donde se ejecutó el comando. Una solicitud caducada no se puede aprobar.

## Selección (root)

`/account/admin/advisories` es la página de redacción de la instalación root. Lista los registros de origen, edita los avisos seleccionados, los previsualiza con datos de prueba de las sondas y los publica o retira. **Redactar con IA** usa créditos de Rediacc. Un indicador de difusión abre un caso para todos los equipos.

## Relacionado

- [Avisos de seguridad: comprobaciones y correcciones](/es/docs/security-advisories-fixes)
- [Operaciones con agentes](/es/docs/agentic-operations)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
