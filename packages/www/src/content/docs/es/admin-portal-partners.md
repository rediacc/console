---
title: Administración de partners
description: Cómo los administradores root gestionan partners, solicitudes, acuerdos, presupuestos, certificados, exámenes y licencias de evaluación.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: es
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administración de partners

Estas páginas exclusivas de root, bajo **/account/admin**, gestionan el programa de partners. La parte del partner se describe en [Portal de partners](/es/docs/partner-portal).

## Partners y solicitudes

| Página | Ruta | Uso |
|---|---|---|
| Partners | `/account/admin/partners` | Lista de partners activos con empresa, nivel y fecha de alta. Filtra por nivel y estado |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, suspender y reactivar, aprobar la ficha del directorio público, modificar los límites de evaluación, lista de cumplimiento, miembros, certificados y acuerdos |
| Applications | `/account/admin/partner-applications` | Cola de solicitudes de incorporación. **Review** muestra los detalles. **Approve** crea la organización del partner y envía por correo un enlace de acceso. **Reject** requiere un motivo que verá el solicitante |

El nivel efectivo vuelve a Registered cuando un partner Silver o superior no tiene dos certificados válidos.

## Acuerdos y presupuestos

| Página | Ruta | Uso |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Cola de acuerdos registrados. Un dominio registrado por más de un partner se marca como conflicto. **Approve** inicia la ventana de protección de 90 días. **Reject** requiere un motivo. Un presupuesto emitido muestra su estado de concesión con **Grant manually** cuando hace falta |
| Quotes | `/account/admin/partner-quotes` | Presupuestos emitidos de todos los partners con cliente, valor total del contrato, margen y vigencia. Filtra por partner y según si la licencia se concedió |
| Quote detail | `/account/admin/partner-quotes/:id` | Resumen de la propuesta, economía del partner, acuerdo y cliente vinculados |

En la página de detalle del presupuesto, **Record payment and grant license** mejora la suscripción del cliente a la edición presupuestada cuando ha llegado el pago. La concesión no se puede deshacer, y sustituye a una licencia de evaluación activa.

## Certificación

| Página | Ruta | Uso |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Crea y edita preguntas de examen por itinerario, tema y dificultad, con opciones, respuesta correcta y explicación. **Deactivate** retira una pregunta de los exámenes nuevos y mantiene resolubles los intentos anteriores |
| Certificates | `/account/admin/certificates` | Certificaciones de todos los partners, filtrables por partner. **Revoke** retira un certificado al instante |
| Catalog versions | `/account/admin/catalog-versions` | Catálogos publicados del generador de ofertas. **View** muestra una versión. Publica una nueva pegando su JSON, que se valida antes de guardarlo |

## Supervisión de evaluaciones

La página **/account/admin/evals** lista las licencias de evaluación emitidas por los partners, con partner, cliente, plan y fechas de emisión y vencimiento. Filtra por estado y por licencias que vencen en siete días. **Revoke** termina una evaluación, suspende la suscripción de prueba del cliente y libera una de las plazas de evaluación del partner.

## Relacionado

- [Portal de administración](/es/docs/admin-portal)
- [Portal de partners](/es/docs/partner-portal)
