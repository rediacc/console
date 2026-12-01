---
title: Aplicación móvil
description: Alertas en el navegador y en la app de la tienda, el ajuste del servidor, el desbloqueo con el teléfono y las compilaciones de prueba sin firmar de la app de Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: es
sourceHash: "8ec4ce92333883e2"
sourceCommit: "910deb4e3d0001d4d3a4c6641ed0cf525923f0ef"
---

# Aplicación móvil

La app de Rediacc es una envoltura nativa ligera alrededor del portal web. Abre el portal del servidor que aloja la cuenta, de modo que cada pantalla coincide con ese servidor.

## Alertas

Las alertas llevan solo identificadores, nunca datos de repositorios, y abren la aprobación, el caso o el chat automatizado que nombran.

- **Las alertas del navegador** funcionan en cualquier instalación. El portal se puede instalar como app desde el navegador, y el navegador muestra una notificación del sistema aunque la pestaña esté cerrada. Se activan desde la tarjeta de ajustes.
- **Las alertas de la app de la tienda** son notificaciones nativas enviadas desde la nube de Rediacc. Las instalaciones que gestiona una empresa las retransmiten solo después de que el administrador active la retransmisión. La retransmisión lleva un identificador de instalación y un identificador opaco, nunca contenido.

## Elegir el servidor

La primera pantalla pregunta en qué servidor de Rediacc está la cuenta. La nube de Rediacc ofrece eu, us y asia. Una empresa que ejecuta Rediacc por su cuenta introduce su propia dirección, por ejemplo `https://portal.example.com`. La dirección se comprueba con la información pública del servidor y la versión de su API antes de guardarse. Se pueden guardar varios servidores, y la app abre el seleccionado.

## Desbloqueo con el teléfono

Para desbloquear la configuración se usa una passkey del teléfono. La app llama al servicio de passkeys de la plataforma con la extensión PRF, así que la clave se deriva en el dispositivo y el servidor nunca la ve. En un servidor propio, iOS inicia sesión mediante la hoja de autenticación web del sistema, en las páginas del propio servidor.

## Compilaciones sin firmar

Las compilaciones de prueba van sin firmar hasta que existan cuentas de tienda: un APK de depuración de Android, un paquete de Android y una compilación para el simulador de iOS. La [página de descargas](/es/downloads) las lista con sus sumas SHA-256, y conviene verificar cada compilación con su suma antes de instalarla. Las compilaciones de Android se ejecutan en un emulador con un proveedor de credenciales de prueba, de modo que el flujo de desbloqueo se prueba sin un teléfono físico.
