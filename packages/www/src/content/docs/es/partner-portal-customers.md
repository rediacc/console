---
title: Clientes, acuerdos y ofertas de los partners
description: Cómo gestionan los partners a sus clientes y licencias de pruebas, registran acuerdos y crean ofertas para los clientes.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: es
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Clientes, acuerdos y ofertas de los partners

Estas páginas bajo **/account/partner** cubren el trabajo comercial de un partner: clientes, licencias de pruebas, acuerdos registrados y ofertas.

## Clientes

La página **/account/partner/customers** lista las organizaciones que gestiona el partner, con búsqueda por empresa o contacto. Una dirección tecleada no crea ninguna cuenta ni envía correo. El cliente se vincula al aceptar un enlace:

1. Seleccionar **Añadir cliente** e introducir la empresa, un nombre de contacto y, si se quiere, un correo de contacto. El correo es solo una nota.
2. Copiar el enlace que muestra el portal y enviarlo al cliente. Sirve una sola vez, hasta la fecha indicada.
3. El cliente abre el enlace, inicia sesión con su propia cuenta y acepta. Solo el propietario de su organización puede aceptar.

A partir de entonces el cliente aparece como aceptado en lugar de en espera. Mientras espera, **Crear un enlace nuevo** anula los enlaces anteriores, y el correo de contacto se puede anotar o corregir. Un cliente pertenece a un solo partner.

### Deshacer una aceptación equivocada

Si aceptó la cuenta equivocada, un administrador partner abre la página del cliente y selecciona **¿Cuenta equivocada?**. El cliente vuelve a esperar, los enlaces antiguos dejan de funcionar y se puede enviar uno nuevo. El portal lo impide mientras el cliente tenga una licencia de pruebas activa (revocarla primero), una oferta emitida (archivarla primero) o una licencia de pago en vigor (contactar con soporte). Soporte también resuelve el caso de un cliente conectado antes de que existieran los enlaces de cliente.

## Licencias de pruebas

La página del cliente en **/account/partner/customers/:id** muestra datos de contacto y licencias de pruebas. Las acciones siguientes requieren un cliente que haya aceptado.

- **Enviar enlace de acceso** envía al cliente un enlace de inicio de sesión.
- **Emitir licencia de pruebas** es para un cliente que se plantea Enterprise en serio. Dura el número de días elegido, hasta un máximo. Hay una licencia de pruebas por cliente; si se emitió por error, se puede revocar en un plazo de 24 horas y emitir de nuevo. El partner tiene un límite de licencias activas a la vez.
- Cada licencia se puede descargar, reenviar o revocar. Revocarla termina el acceso del cliente.

Los clientes ven su licencia de pruebas en la pestaña Test licenses descrita en [Suscripción y licencias](/es/docs/subscription-licensing).

## Acuerdos

Registrar un acuerdo protege el margen del partner en una oportunidad durante 90 días una vez aprobado el acuerdo. Durante ese tiempo solo un registro aprobado puede retener a un cliente, identificado por el dominio de la empresa. Todavía se puede enviar un segundo registro. El portal indica entonces que ya existe uno aprobado, y el segundo no se puede aprobar mientras el primero siga vigente.

1. Abre **/account/partner/deals/new**.
2. Elige un cliente existente o introduce uno nuevo (empresa y dominio).
3. Introduce el valor y la moneda, una fecha de cierre prevista suficientemente lejana y una descripción. Las renovaciones no se pueden registrar como acuerdos nuevos.
4. Envía para su aprobación.

La lista en **/account/partner/deals** muestra número, cliente, valor, estado y ventana de protección, filtrable por estado. La página de un acuerdo en **/account/partner/deals/:id** muestra la descripción, la línea de tiempo de estados, la ventana de protección y las ofertas vinculadas. Mientras el acuerdo esté aprobado y dentro de su ventana, el descuento de acuerdo registrado se aplica a las ofertas vinculadas. **Marcar como ganado** y **Marcar como perdido** funcionan solo mientras la ventana está abierta.

## Ofertas

La página **/account/partner/offers** lista las propuestas para clientes con número de presupuesto, estado y última actualización. **Nueva oferta** pide un nombre y un cliente. Una fila se puede abrir, duplicar, archivar una vez emitida o eliminar mientras sea un borrador.

El generador en **/account/partner/offers/:id** tiene las secciones **Configuración**, **Capacidad** y **Ajustes de funciones**, una para cada servicio (formación, soporte, migración, recuperación y seguridad), **Servicios incluidos** y **Descuento**, y `/account/partner/offers/:id/:section` abre una de ellas. Las ediciones se guardan automáticamente, y un acuerdo registrado se vincula en la sección **Descuento**. **Emitir presupuesto** congela una instantánea, asigna un número de presupuesto y deja la oferta en solo lectura.

La propuesta en **/account/partner/offers/:id/proposal** es la vista que ve el cliente. **Descargar PDF** produce el documento que se envía.

## Servicios incluidos

Una operación grande trae más servicios sin coste: un paquete de seguridad, más plazas en la formación pública en grupo y, en las operaciones más grandes, soporte 24/7. La sección **Servicios incluidos** del generador muestra cuáles tiene la operación y qué falta para el siguiente. Los servicios del equipo de Rediacc empiezan en la fecha que indique el contrato firmado.

- Se añaden solos. La propuesta nombra cada uno con su valor de lista e indica quién lo presta.
- El umbral se mide por el valor de lista de la operación durante toda la duración. El descuento propio del partner no lo cambia.
- Rediacc los paga y los presta. El partner no paga nada por ellos ni gana nada con ellos.
- Un paquete más grande que contiene uno incluido cuesta solo la diferencia. El partner compra esa diferencia a su precio de compra habitual.

Un partner con un certificado válido puede prestar para Rediacc un paquete de seguridad o plazas de formación, por una remuneración fija:

1. Emite el presupuesto, abre la sección **Servicios incluidos** y selecciona **Pedir prestarlo**. Ambas partes lo acuerdan en cada pedido. Rediacc también puede preguntar a un partner. Esa petición aparece en la página **Ofertas**.
2. Cuando ambas partes están de acuerdo, la propuesta nombra al partner por encargo de Rediacc. El partner presta el servicio en los 90 días siguientes al pedido.
3. Cuando el cliente ha confirmado la prestación, el partner envía su factura e introduce el número en la página **Ofertas**. Rediacc paga en un plazo de 30 días.

## Relacionado

- [Portal de partners](/es/docs/partner-portal)
- [Administración de partners](/es/docs/admin-portal-partners)
