---
title: Clientes, acuerdos y ofertas de los partners
description: Cómo gestionan los partners a sus clientes y licencias de evaluación, registran acuerdos y crean ofertas para los clientes.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: es
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Clientes, acuerdos y ofertas de los partners

Estas páginas bajo **/account/partner** cubren el trabajo comercial de un partner: clientes, evaluaciones, acuerdos registrados y ofertas.

## Clientes

La página **/account/partner/customers** lista las organizaciones que gestiona el partner, con búsqueda por empresa o contacto.

1. Selecciona **Add customer** e introduce la empresa, el nombre de un contacto y, si quieres, el correo de contacto.
2. Añadir no envía ningún correo. El contacto recibe un enlace de acceso cuando se emite la primera oferta.
3. Un correo de contacto que falte se puede añadir una vez desde la lista.

Un cliente pertenece a un solo partner.

## Licencias de evaluación

La página de cliente **/account/partner/customers/:id** muestra los datos de contacto y las licencias de evaluación.

- **Send login link** envía al cliente por correo un enlace de acceso.
- **Issue eval license** crea una evaluación por el número de días elegido, hasta un máximo. Cada cliente tiene una licencia activa, y el partner tiene un límite de licencias simultáneas.
- Cada licencia se puede descargar, volver a enviar por correo o revocar. Revocar termina el acceso del cliente.

Los clientes ven las evaluaciones en la pestaña Trials descrita en [Suscripción y licencias](/es/docs/subscription-licensing).

## Acuerdos

Registrar un acuerdo protege el margen del partner en una oportunidad durante 90 días una vez aprobado el acuerdo.

1. Abre **/account/partner/deals/new**.
2. Elige un cliente existente o introduce uno nuevo (empresa y dominio).
3. Introduce el valor y la moneda, una fecha de cierre prevista suficientemente lejana y una descripción. Las renovaciones no se pueden registrar como acuerdos nuevos.
4. Envía para su aprobación.

La lista en **/account/partner/deals** muestra número, cliente, valor, estado y ventana de protección, filtrable por estado. La página de un acuerdo en **/account/partner/deals/:id** muestra la descripción, la línea de tiempo de estados, la ventana de protección y las ofertas vinculadas. Mientras el acuerdo esté aprobado y dentro de su ventana, el descuento de acuerdo registrado se aplica a las ofertas vinculadas. **Mark won** y **Mark lost** funcionan solo mientras la ventana está abierta.

## Ofertas

La página **/account/partner/offers** lista las propuestas para clientes con número de presupuesto, estado y última actualización. **New offer** pide un nombre y un cliente. Una fila se puede abrir, duplicar, archivar una vez emitida o eliminar mientras sea un borrador.

El generador en **/account/partner/offers/:id** tiene secciones de configuración, capacidad, funciones, formación, soporte, migración, recuperación, seguridad, desbloqueos y descuento, y `/account/partner/offers/:id/:section` abre una de ellas. Las ediciones se guardan automáticamente, y un acuerdo registrado se vincula en la sección de descuento. **Issue quote** congela una instantánea, asigna un número de presupuesto y deja la oferta en solo lectura.

La propuesta en **/account/partner/offers/:id/proposal** es la vista que ve el cliente. **Download PDF** produce el documento que se envía.

## Relacionado

- [Portal de partners](/es/docs/partner-portal)
- [Administración de partners](/es/docs/admin-portal-partners)
