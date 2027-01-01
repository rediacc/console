---
title: Portal de administración
description: Para qué sirven las páginas exclusivas de root del portal de administración de Rediacc, desde el panel y las suscripciones hasta los clientes, los créditos de IA y las facturas.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: es
sourceHash: "7260bc5e08ebd1b7"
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
| New subscription | `/account/admin/subscriptions/new` | Emite una suscripción a mano: correo o ID del cliente, tipo (suscripción o perpetua), activaciones máximas y vencimiento opcional |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, funciones, límites de recursos, contadores mensuales de emisión y máquinas activadas con su último registro. **Edit** cambia los límites, **Delete** elimina la suscripción |

## Clientes y soporte

La página de cliente, en **/account/admin/customers/:id**, muestra los datos de registro, el rol y las suscripciones. **Unlock Account** levanta un bloqueo de inicio de sesión. El ajuste de auditoría de la consola hace visible el historial de auditoría de un cliente desde una fecha elegida, sea cual sea su plan.

La página **/account/admin/name-changes** revisa las solicitudes de nombre visible de los miembros. **Approve** aplica el nombre al instante. **Reject** exige una nota que verá el miembro.

## Créditos de IA

La página **/account/admin/ai-credits** controla el servicio Rediacc AI.

1. Usa el interruptor global para pausar o reanudar la IA en todas las organizaciones.
2. Por organización, consulta el saldo y usa **Block AI** o **Unblock AI**.
3. Selecciona **Grant credits** para añadir un lote con un importe, una referencia de pago y un vencimiento en meses. Un lote puede reembolsarse.

## Facturas

La página **/account/admin/invoices** archiva las facturas de todos los clientes, con el número de facturas, las facturas pagadas y los ingresos. Busca por número de factura, filtra por estado (pagada, abierta, anulada o incobrable) y usa **Regenerate PDF** para reconstruir un documento. En la fila de una factura abierta se registra un pago que ha llegado al banco, completo o en parte, con el día y la referencia bancaria. En la fila de una factura también se registra un reembolso, después de enviar el dinero en el banco, con el importe, el día y el motivo. Si un partner presentó al cliente, la comisión se ajusta sola. El motivo decide si un agente comercial conserva la comisión.

La página **/account/admin/contract-notices** muestra las cancelaciones y los desistimientos. Cada uno cuenta desde que llegó. Asígnelo a una cuenta y hágalo efectivo, o responda al cliente por escrito. Tras un desistimiento, la página muestra cuánto dinero se devuelve y hasta qué día: envíelo desde el banco y registre después el reembolso en la factura con el motivo «Desistimiento». Una declaración que llegó por carta o correo se registra en la misma página.

La tarjeta **Prueba de aceptación** de la misma página encuentra lo que se aceptó con una dirección de correo: las versiones de los Términos del servicio, los correos sobre nuevas condiciones y los consentimientos a los modos sin supervisión, cada uno con su fecha. También funciona después de eliminar la cuenta, porque una cuenta eliminada solo se encuentra por su dirección. Cada búsqueda exige una nueva comprobación de identidad, y el registro de actividad anota quién buscó, sin la dirección.

Cada reembolso crea una factura rectificativa, que el cliente recibe por correo electrónico. Un pago devuelto por el banco no crea ninguna, porque el precio se sigue debiendo. La tarjeta **Ventas a empresas de la UE** muestra las ventas cuyo IVA debe el cliente, por número de IVA, con la fecha límite de la lista y un archivo CSV. Debajo están las facturas rectificativas y las facturas anuladas del período.

La tarjeta **Créditos de servicio** registra una recuperación con sus horas, su causa y una posible excepción, y calcula el crédito. Una persona lo confirma. Un crédito compensa primero las facturas vencidas, después reduce cada una de las próximas facturas como máximo a la mitad y nunca se paga en dinero. El tiempo acordado de cada nivel está desactivado hasta que se anota allí nuestra propia prueba cronometrada de ese nivel.

La lista **Vencidas** muestra lo que queda por pagar, los días de retraso y el último recordatorio, con **Registrar un pago** junto a cada factura.

Con un pago puede anotar quién pagó. Si no fue el cliente, elija un motivo breve y el pago cuenta enseguida. El dinero solo vuelve a la cuenta de la que vino: el formulario de reembolso la muestra y pide su confirmación, y otra cuenta necesita un motivo. Para una persona particular son obligatorios el nombre y al menos las últimas cuatro cifras de la cuenta, o un motivo breve si el banco no los muestra. Si una factura se pagó desde varias cuentas, a una cuenta no vuelve más de lo que vino de ella.

## Países

La página **Países** en **/account/admin/countries** muestra cada país y zona con el plan gratuito, los planes de pago para empresas y para particulares, y si los socios pueden unirse allí. Busque por nombre, o muestre solo los lugares cerrados, los que todavía no están abiertos o los pedidos en espera. **Detalles** muestra todo sobre un lugar y contiene sus acciones.

**Excluir un país** cierra todo, los planes de pago o los planes de pago para particulares. Elija hasta tres motivos que leen los visitantes y añada una nota que solo ven los usuarios root. Antes de guardar, el formulario muestra las palabras públicas y cuántos pedidos en espera, ofertas abiertas y contratos en curso están afectados. Cuenta de inmediato para pedidos, ofertas y cuentas nuevos. Los contratos en curso no se tocan. **Abrir de nuevo** recupera el estado anterior.

**Historial** muestra quién cambió una fila, cuándo y cómo. Cada cambio se puede deshacer. Un lugar cerrado por ley solo se abre con un motivo escrito. Cada cambio pide una nueva comprobación de identidad. Cada pedido conserva el estado de su país el día del pedido.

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
