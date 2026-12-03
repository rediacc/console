---
title: Regiones de datos
description: Dónde se almacenan los datos de la cuenta, qué se garantiza por región y cómo funciona la residencia regional de los datos.
category: Concepts
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: es
sourceHash: "5c388d4b0080063f"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Regiones de datos

Una cuenta se crea en una región de datos y todos sus datos permanecen en ella. La elección es permanente: una cuenta no puede pasar a otra región, y no existe ninguna vía de migración. La región debe elegirse según dónde deban residir legalmente los datos, no según dónde estén hoy los servidores.

## Regiones

| Región | Dominio | Ubicación |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Unión Europea |
| Estados Unidos (US) | `us.rediacc.cloud` | Este de Norteamérica |
| Asia-Pacífico | `asia.rediacc.cloud` | Asia-Pacífico |

La ubicación es una región de Cloudflare, no una ciudad con centro de datos, y Cloudflare no promete una ciudad.

El producto se ejecuta en los dominios `rediacc.cloud`. La documentación y el sitio de marketing están en `www.rediacc.com`, cuyo selector de región sugiere una región según la ubicación del visitante al registrarse, y redirige a la región de la cuenta al iniciar sesión tras una breve cuenta atrás que se puede cancelar. Las empresas con su propio despliegue usan la opción "Enterprise customer?" del selector. Solo se envía el dominio del correo para encontrar la región, y la dirección solo rellena de antemano la página de inicio de sesión.

## Qué permanece en la región

- **Datos de la cuenta:** correo, nombre, organización y pertenencia a equipos.
- **Registros de facturación y suscripción:** plan, activaciones y emisiones de licencias.
- **Blobs de configuración cifrados:** cifrados en el cliente, ilegibles para el servidor.
- **Correo transaccional:** restablecimientos de contraseña, enlaces mágicos y notificaciones, enviados desde un endpoint regional. Asia-Pacífico usa el endpoint de la UE.

## Qué es global

- **Artefactos de versiones de la CLI:** binarios públicos en una CDN global.
- **Sitio de marketing y documentación:** servidos en todo el mundo desde ubicaciones de borde.
- **Pagos:** gestionados por Stripe bajo su propio acuerdo de tratamiento de datos.

## Infraestructura por región

| Componente | EU | US | Asia-Pacífico |
|---|---|---|---|
| Base de datos | Indicación del este de Europa | Indicación del este de Norteamérica | Indicación de Asia-Pacífico |
| Almacenamiento de configuración | Jurisdicción de la UE (garantizada) | Sin jurisdicción (mejor esfuerzo) | Sin jurisdicción (mejor esfuerzo) |
| Correo | Fráncfort | Virginia | Fráncfort |

Solo el almacenamiento de configuración de la UE está sujeto a una jurisdicción garantizada, que Cloudflare aplica como una restricción estricta. La ubicación de la base de datos y el almacenamiento de US y Asia-Pacífico usan indicaciones de ubicación, que son de mejor esfuerzo. Cloudflare no garantiza que se ejecuten en la región indicada.

Cada región ejecuta una infraestructura independiente. No hay consultas ni flujos de datos entre regiones.

## Cifrado de la configuración

Los blobs de configuración se cifran en el cliente antes de subirse, de modo que el servidor guarda solo texto cifrado. Una clave de la organización cifra todas las configuraciones, y cada miembro la abre con una passkey o un código de recuperación. El servidor nunca tiene esa clave. Consulta [Almacenamiento de configuración](/es/docs/config-storage).

## Para la revisión de cumplimiento

- Una cuenta de usuario existe en exactamente una región.
- Cada región tiene su propia base de datos y su propio bucket de almacenamiento.
- Los eventos de webhook de Stripe llegan a todos los workers regionales, pero solo los procesa la región propietaria del registro del cliente.
- Las claves de cifrado de la configuración nunca salen del dispositivo del cliente.

## Relacionado

- [Cumplimiento del RGPD](/es/docs/legal-gdpr)
- [Soberanía de los datos](/es/docs/legal-data-sovereignty)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Gestión de cuentas](/es/docs/account-management)
