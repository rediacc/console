---
title: Actividad, sesiones y ajustes
description: Revisa las sesiones de inicio de sesión y los eventos de la cuenta, y gestiona el perfil, la contraseña y la verificación en dos pasos.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: es
sourceHash: "37b34d57a766db0c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Actividad, sesiones y ajustes

Dos páginas del portal cubren la seguridad personal: Activity muestra quién hizo qué y desde dónde, y Account settings reúne los datos de inicio de sesión.

## Actividad y sesiones

La página Activity, en **/account/activity**, lista todas las sesiones iniciadas con su dirección IP y su dispositivo.

- **Revoke** cierra una sesión.
- **Revoke other sessions** cierra todas menos la actual.

Debajo de las sesiones está el historial de eventos, con un filtro por tipo, el origen y el autor de cada evento y **View details** para ver el registro completo.

El historial tiene dos ámbitos. Personal muestra solo los eventos del propio miembro. Organization muestra los eventos de todos los miembros a propietarios y administradores, y un selector de ámbito lo limita al equipo actual o lo amplía a todos los equipos.

## Ajustes de la cuenta

La pestaña Account del cuadro de diálogo de ajustes, en **/account/settings**, reúne los datos de inicio de sesión. Un resumen de seguridad muestra el número de sesiones activas y el último evento de seguridad, con un enlace a Activity.

- **Perfil.** El nombre de la empresa y el correo de la cuenta. Un cambio de correo se verifica por correo electrónico.
- **Nombre visible.** El cambio se envía con un motivo y surte efecto cuando un administrador lo aprueba. Una solicitud pendiente o rechazada muestra su nota.
- **Contraseña.** Cambia la contraseña actual, o crea una en una cuenta que solo inicia sesión con enlaces mágicos.
- **Verificación en dos pasos.** Activa una aplicación de autenticación, o desactívala confirmando un código de verificación.
- **Informes de errores.** Elige si los informes de fallos de la CLI se comparten con los administradores de la organización, y si la consola ofrece enviar un informe de error cuando un problema de Rediacc provoca un fallo.

## Relacionado

- [Seguridad de la cuenta y API](/es/docs/account-security)
- [Gestión de cuentas](/es/docs/account-management)
