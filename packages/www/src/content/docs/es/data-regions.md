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
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Regiones de datos

Una cuenta se crea en una región de datos y sus datos se guardan en el almacenamiento de esa región. La elección es permanente: una cuenta no puede pasar a otra región, y no existe ninguna vía de migración. La región debe elegirse según dónde deban residir legalmente los datos, no según dónde estén hoy los servidores.

## Regiones

| Región | Dominio | Ubicación |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Unión Europea |
| Estados Unidos (US) | `us.rediacc.cloud` | Este de Norteamérica |
| Asia-Pacífico | `asia.rediacc.cloud` | Asia-Pacífico |

La ubicación es una región de Cloudflare, no una ciudad con centro de datos, y Cloudflare, una empresa estadounidense, no promete una ciudad.

El producto se ejecuta en los dominios `rediacc.cloud`. La documentación y el sitio de marketing están en `www.rediacc.com`, cuyo selector de región sugiere una región según la ubicación del visitante al registrarse, y redirige a la región de la cuenta al iniciar sesión tras una breve cuenta atrás que se puede cancelar. Las empresas con su propio despliegue usan la opción "Enterprise customer?" del selector. Solo se envía el dominio del correo para encontrar la región, y la dirección solo rellena de antemano la página de inicio de sesión.

## Qué permanece en la región

- **Datos de la cuenta:** correo, nombre, organización, pertenencia a equipos, nombres de máquinas y el registro de auditoría. Son legibles en Cloudflare.
- **Registros de facturación y suscripción:** plan, activaciones y emisiones de licencias.
- **Blobs de configuración cifrados:** cifrados en el cliente, ilegibles para el servidor.
- **Copias de seguridad alojadas:** cifradas antes de subirlas con claves que guarda el cliente.
- **Correo transaccional:** restablecimientos de contraseña, enlaces mágicos y notificaciones, enviados desde un endpoint regional. Asia-Pacífico usa el endpoint de la UE.

## Qué es global

- **Artefactos de versiones de la CLI:** binarios públicos en una CDN global.
- **Sitio de marketing y documentación:** servidos en todo el mundo desde ubicaciones de borde.

## Infraestructura por región

| Componente | EU | US | Asia-Pacífico |
|---|---|---|---|
| Base de datos | Indicación del este de Europa | Indicación del este de Norteamérica | Indicación de Asia-Pacífico |
| Almacenamiento de configuración, copias de seguridad y auditoría | Jurisdicción de la UE (garantizada) | Sin jurisdicción (mejor esfuerzo) | Sin jurisdicción (mejor esfuerzo) |
| Correo | Fráncfort | Virginia | Fráncfort |

En la región EU, el almacenamiento de configuraciones, copias de seguridad y registro de auditoría está sujeto a una jurisdicción garantizada, que Cloudflare aplica como una restricción estricta. La ubicación de la base de datos y el almacenamiento de US y Asia-Pacífico usan indicaciones de ubicación, que son de mejor esfuerzo. Cloudflare no garantiza que se ejecuten en la región indicada.

Cloudflare sigue siendo una empresa estadounidense sometida al derecho estadounidense. Todos los planes con cuenta pueden además ejecutar el servicio de cuentas en su propio servidor: consulta [Instalación on-premise](/es/docs/on-premise).

Cada región tiene su propia base de datos y su propio almacenamiento, y no hay consultas entre regiones. Tres flujos de datos las cruzan. El correo de Asia-Pacífico sale del endpoint de la UE. La telemetría de todas las regiones va a un endpoint en la UE. Si una organización ha aceptado el texto sobre Rediacc AI, sus chats van a través de la red mundial de Cloudflare a Anthropic. Anthropic puede tratarlos en Estados Unidos, Europa, Asia y Australia, y almacena datos en Estados Unidos. El [Acuerdo de encargo de tratamiento de datos](/es/data-processing-agreement) contiene los detalles.

## Cifrado de la configuración

Los blobs de configuración se cifran en el cliente antes de subirse, de modo que el servidor guarda solo texto cifrado. Una clave de la organización cifra todas las configuraciones, y cada miembro la abre con una passkey o un código de recuperación. El servidor nunca tiene esa clave. Consulta [Almacenamiento de configuración](/es/docs/config-storage).

## Para la revisión de cumplimiento

- Una cuenta de usuario existe en exactamente una región.
- Cada región tiene su propia base de datos y su propio bucket de almacenamiento.
- Rediacc guarda la clave de la organización solo en forma sellada y no puede abrirla. El servicio de comandos alojado recibe las claves de las partes de la configuración que abre ([qué partes, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Relacionado

- [Cumplimiento del RGPD](/es/docs/legal-gdpr)
- [Soberanía de los datos](/es/docs/legal-data-sovereignty)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Gestión de cuentas](/es/docs/account-management)
