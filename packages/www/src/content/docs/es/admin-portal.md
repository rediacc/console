---
title: Portal de administración
description: Para qué sirve cada página del portal de administración de Rediacc, desde el panel y las suscripciones hasta socios, presupuestos y el banco de preguntas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: es
sourceHash: "bc5fd4d3fe00da96"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portal de administración

El portal de administración es la parte del portal web reservada a root, en **/account/admin**. Es para el operador de un servidor de cuentas: la propia Rediacc en el servicio alojado, o el root de una instalación local, que sirve las mismas páginas. Los clientes y los socios nunca lo ven.

Cada sección siguiente es una página, con su finalidad y sus acciones principales. Los certificados de delegación, los certificados locales, los incidentes de seguridad, la administración del almacenamiento de configuración y la política de versiones tienen su propia documentación: consulte [Cadena de Licencias y Delegación](/es/docs/license-chain), [Instalación en Infraestructura Propia](/es/docs/on-premise), [Respuesta a incidentes de seguridad](/es/docs/security-incident-response), [Almacenamiento de configuración](/es/docs/config-storage) y [Canales de Release](/es/docs/release-channels).

## Panel de administración

El panel de **/account/admin** da el estado de la instalación de un vistazo: total de clientes, suscripciones y máquinas, socios de diseño, suscripciones por plan y por estado, y las activaciones de máquinas más recientes. Es la primera parada para comprobar que el servicio está sano.

## Actividad

La página de actividad de **/account/admin/activity** es el registro de eventos de toda la instalación. Los filtros lo acotan por categoría, tipo, ID de cliente e ID de suscripción. Cada fila muestra el cliente, la suscripción, el actor y el origen, y **Ver detalles** abre el evento completo. Sirve para responder quién hizo qué y cuándo.

## Suscripciones

La página de suscripciones de **/account/admin/subscriptions** enumera todas las suscripciones con su cliente, organización, plan, estado, número de máquinas y caducidad. Busque por correo o ID y filtre por plan y estado. **Ver** abre una suscripción, **Crear nueva** inicia una manual, y una suscripción se puede eliminar desde la lista.

## Crear suscripción

El formulario de **/account/admin/subscriptions/new** emite una suscripción a mano, para acuerdos cerrados fuera del pago de autoservicio. Pide el correo o el ID del cliente, un tipo (suscripción, prueba o perpetua), el máximo de activaciones y una caducidad opcional.

## Detalle de la suscripción

La página de **/account/admin/subscriptions/:id** muestra una suscripción: información del plan, funciones y límites de recursos, los contadores mensuales de emisión de licencias de repositorio y las máquinas activadas con su último registro. **Editar** cambia los límites y **Eliminar** borra la suscripción.

## Detalle del cliente

La página de **/account/admin/customers/:id** muestra los datos de registro de un cliente, su rol y sus suscripciones. También cubre dos acciones de soporte. **Desbloquear cuenta** levanta un bloqueo de inicio de sesión, y el ajuste de auditoría de la consola hace visible el historial de auditoría de un cliente desde una fecha elegida, sea cual sea el plan.

## Créditos de IA

La página de **/account/admin/ai-credits** controla el servicio Rediacc AI. El interruptor global pausa o reanuda la IA para todas las organizaciones. Por organización, la página muestra el saldo, **Bloquear IA** y **Desbloquear IA** controlan el acceso, y **Conceder créditos** añade un lote con un importe, una referencia de pago y una caducidad en meses. Un lote se puede reembolsar.

## Facturas

La página de **/account/admin/invoices** archiva las facturas de todos los clientes. Los totales muestran el número de facturas, las pagadas y los ingresos. Busque por número de factura, filtre por estado (pagada, abierta, anulada o incobrable), y **Regenerar PDF** reconstruye el documento de una factura.

## Resumen de contacto

La página de **/account/admin/contact** cuenta los envíos del formulario de contacto: el total, los últimos siete días y un desglose por asunto. Es el resumen que encabeza la lista de envíos.

## Envíos de contacto

La página de **/account/admin/contact/submissions** enumera cada mensaje del formulario de contacto del sitio web, con nombre, asunto, origen e idioma. Los filtros cubren el estado (nuevo, leído, respondido, archivado) y el asunto, y un envío se puede marcar con su estado o eliminar.

## Resumen de comentarios

La página de **/account/admin/feedback** resume los informes enviados con el comando `rdc feedback`: el número de huellas distintas y el total de apariciones, con un enlace a los informes.

## Informes de comentarios

La página de **/account/admin/feedback/reports** enumera los informes agrupados por huella, con el comando, el error, las apariciones, quienes lo informaron, las organizaciones, las versiones, y la primera y la última vez que se vio. Aquí se cambia el estado de un grupo, y un grupo corregido registra la versión que lo arregló.

## Boletín

La página de **/account/admin/newsletter** informa del crecimiento del boletín: suscriptores por origen, tasa de conversión y descargas de recursos de captación.

## Suscriptores del boletín

La página de **/account/admin/newsletter/subscribers** enumera los suscriptores con origen, idioma y estado (pendiente, confirmado o dado de baja). Filtre por estado u origen y elimine a un suscriptor.

## Recursos de captación

La página de **/account/admin/newsletter/lead-magnets** enumera las descargas de los recursos restringidos del sitio web, con el recurso y la fecha.

## Tokens de API root

La página de **/account/admin/root-tokens** crea tokens con alcance root que permiten a un agente actuar como root desde una IP fija, detrás de una sesión TOTP. Un token tiene un nombre y una caducidad en días. El secreto se muestra una sola vez al crearlo, y un límite de tokens activos obliga a revocar uno antes de crear otro. La tabla muestra la IP asociada, el último uso y la caducidad, y **Revocar** pone fin a un token.

## Socios

La página de **/account/admin/partners** es la lista de socios activos con empresa, nivel y fecha de incorporación, filtrable por nivel y estado. Abrir una fila lleva al detalle del socio.

## Detalle del socio

La página de **/account/admin/partners/:id** gestiona a un socio. **Actualizar nivel** concede un nivel, y el nivel efectivo vuelve a Registered cuando Silver o superior no tiene dos certificados válidos. La página incluye además suspender y reactivar, la aprobación de la ficha en el directorio público, los ajustes de los límites de licencias de evaluación, la lista de cumplimiento, los miembros, los certificados (con revocación) y los acuerdos.

## Solicitudes de socios

La página de **/account/admin/partner-applications** es la cola de solicitudes para unirse al programa. **Revisar** muestra los datos del solicitante. **Aprobar** crea la organización de socios y envía al solicitante un enlace de inicio de sesión por correo, y **Rechazar** exige un motivo que el solicitante ve.

## Acuerdos de socios

La página de **/account/admin/partner-deals** es la cola de acuerdos registrados. Un dominio registrado por más de un socio se marca como conflicto. **Aprobar** inicia la ventana de protección de 90 días, **Rechazar** exige un motivo, y un presupuesto emitido muestra su estado de concesión con **Conceder manualmente** cuando hace falta.

## Presupuestos de socios

La página de **/account/admin/partner-quotes** enumera los presupuestos emitidos de todos los socios con cliente, valor total del contrato, margen y validez, filtrables por socio y por si la licencia se concedió.

## Detalle del presupuesto del socio

La página de **/account/admin/partner-quotes/:id** muestra el resumen de la propuesta, la economía del socio, el acuerdo vinculado y el cliente. **Registrar pago y conceder licencia** actualiza la suscripción del cliente a la edición presupuestada una vez recibido el pago. La concesión no se puede deshacer, y una licencia de evaluación activa queda sustituida.

## Banco de preguntas

La página de **/account/admin/question-bank** gestiona las preguntas del examen de certificación por itinerario, tema y dificultad. Las preguntas se crean y editan con sus opciones, la respuesta correcta y la explicación. **Desactivar** retira una pregunta de los exámenes nuevos sin borrarla, de modo que los intentos anteriores se siguen resolviendo.

## Certificados de socios

La página de **/account/admin/certificates** enumera las certificaciones de todos los socios, filtrables por socio. **Revocar** retira un certificado a su titular de inmediato.

## Versiones del catálogo

La página de **/account/admin/catalog-versions** enumera los catálogos publicados del constructor de ofertas. **Ver** muestra el contenido de una versión, y un catálogo nuevo se publica pegando su JSON, que se valida antes de guardarse.

## Supervisión de evaluaciones

La página de **/account/admin/evals** supervisa las licencias de evaluación emitidas por los socios, con socio, cliente, plan y fechas de emisión y caducidad. Los filtros cubren el estado y las licencias que caducan en siete días. **Revocar** pone fin a una evaluación, suspende la suscripción de prueba del cliente y libera una de las plazas de evaluación del socio.

## Solicitudes de cambio de nombre

La página de **/account/admin/name-changes** revisa los cambios de nombre visible que piden los miembros. **Aprobar** actualiza el nombre al instante, y **Rechazar** exige una nota que explique el motivo.
