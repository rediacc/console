---
title: Portal de administración
description: Para qué sirven las páginas exclusivas de root del portal de administración de Rediacc, desde el panel y las suscripciones hasta los clientes, los créditos de IA y las facturas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: es
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portal de administración

El portal de administración es la parte del portal web reservada a root, bajo **/account/admin**. Está pensado para quien opera un servidor de cuentas: Rediacc para el servicio alojado, o la raíz de una instalación on-premise, que sirve las mismas páginas. Los clientes y los partners nunca lo ven. Esta página cubre la administración de la instalación, las suscripciones y los clientes. La administración de partners y las páginas de contacto, comentarios y boletín tienen sus propias páginas.

## Instalación y suscripciones

| Página | Ruta | Uso |
|---|---|---|
| Dashboard | `/account/admin` | Clientes, suscripciones y máquinas, suscripciones por plan y estado, y las últimas activaciones de máquinas. La primera parada para comprobar la salud del servicio |
| Activity | `/account/admin/activity` | Registro de eventos de toda la instalación. Filtra por categoría, tipo, ID de cliente e ID de suscripción, y abre **View details** para ver un evento |
| Subscriptions | `/account/admin/subscriptions` | Todas las suscripciones con cliente, plan, estado, número de máquinas y vencimiento. Buscar, filtrar, **View**, **Create New** y eliminar |
| New subscription | `/account/admin/subscriptions/new` | Emite una suscripción a mano para un acuerdo cerrado fuera del pago en línea: correo o ID del cliente, tipo (suscripción, prueba o perpetua), activaciones máximas y vencimiento opcional |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, funciones, límites de recursos, contadores mensuales de emisión y máquinas activadas con su último registro. **Edit** cambia los límites, **Delete** elimina la suscripción |

## Clientes y soporte

La página de cliente, en **/account/admin/customers/:id**, muestra los datos de registro, el rol y las suscripciones. **Unlock Account** levanta un bloqueo de inicio de sesión. El ajuste de auditoría de la consola hace visible el historial de auditoría de un cliente desde una fecha elegida, sea cual sea su plan.

La página **/account/admin/name-changes** revisa las solicitudes de nombre visible de los miembros. **Approve** aplica el nombre al instante. **Reject** exige una nota que verá el miembro.

## Créditos de IA

La página **/account/admin/ai-credits** controla el servicio de IA de Rediacc.

1. Usa el interruptor global para pausar o reanudar la IA en todas las organizaciones.
2. Por organización, consulta el saldo y usa **Block AI** o **Unblock AI**.
3. Selecciona **Grant credits** para añadir un lote con un importe, una referencia de pago y un vencimiento en meses. Un lote puede reembolsarse.

## Facturas

La página **/account/admin/invoices** archiva las facturas de todos los clientes, con el número de facturas, las facturas pagadas y los ingresos. Busca por número de factura, filtra por estado (pagada, abierta, anulada o incobrable) y usa **Regenerate PDF** para reconstruir un documento.

## Tokens de API root

La página **/account/admin/root-tokens** emite tokens con ámbito root para un agente que actúa como root desde una IP vinculada, tras una sesión TOTP.

1. Introduce un nombre y un vencimiento en días, y crea el token.
2. Copia el secreto. Se muestra una sola vez.
3. Si se alcanza el límite de tokens activos, revoca un token sin usar antes de emitir otro.

La tabla muestra la IP vinculada, el último uso y el vencimiento, y **Revoke** termina un token.

## Relacionado

- [Administración de partners](/es/docs/admin-portal-partners)
- [Administración de contacto, comentarios y boletín](/es/docs/admin-portal-inbox)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Instalación on-premise](/es/docs/on-premise)
- [Respuesta a incidentes de seguridad](/es/docs/security-incident-response)
- [Almacenamiento de configuración](/es/docs/config-storage)
