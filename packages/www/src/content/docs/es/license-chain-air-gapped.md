---
title: Renovación y auditoría sin conexión
description: "Renueva un certificado de delegación sin acceso saliente, detecta certificados compartidos y configura el correo en los servidores on-premise."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.2
language: es
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Renovación y auditoría sin conexión

Una instalación on-premise sin acceso HTTPS saliente renueva su certificado de delegación mediante un archivo firmado que se mueve a mano.

## Renovar un certificado sin conexión

1. En la página de administración on-premise, selecciona **Download renewal request**. El archivo contiene la posición local en la cadena y lo firma la instalación.
2. Lleva el archivo a una máquina con acceso al portal, por USB o por correo cifrado.
3. En el portal, en **/account/delegation-certs**, selecciona **Upload renewal request** y elige el archivo.
4. Descarga el certificado nuevo y llévalo de vuelta al servidor on-premise.
5. Súbelo en la página de administración on-premise.

El servidor de origen rechaza una solicitud con más de 7 días, firmada con una clave distinta de la del certificado activo, o sin un certificado activo que renovar. Una solicitud rechazada por una discrepancia de la cadena es una bifurcación detectada (más abajo). Una solicitud rechazada deja en su sitio el certificado actual.

La instalación sigue emitiendo licencias mientras el archivo está en tránsito. Cuando se sube el certificado nuevo, la instalación lo acepta si enlaza con un punto conocido del libro local. Un certificado que va por delante de la cadena local, o que no concuerda con ella, se rechaza con `chain-ahead` o `chain-fork`. No hace falta congelar las escrituras.

## Detección de bifurcaciones

Dos servidores que funcionan con un mismo certificado construyen dos cadenas distintas. Un certificado renovado indica la posición de la cadena del servidor que lo pidió, y un servidor cuya propia cadena no coincide con esa posición lo rechaza con `chain-ahead` o `chain-fork`. El servidor de origen rechaza una renovación con `CHAIN_FORK_DETECTED` cuando la posición comunicada contradice una licencia que él mismo emitió para la suscripción. No ve las licencias que emite un servidor on-premise, por lo que no detecta todos los certificados compartidos.

## Auditoría a petición

No hay ninguna auditoría automática entre renovaciones. Si hay dudas sobre una cadena, el soporte de Rediacc puede comparar las posiciones de la cadena que envíes con su propio registro. La respuesta es válida, o la primera secuencia en la que ambas difieren.

## Transporte de correo

Un servidor on-premise envía el correo de la cuenta (enlaces mágicos, restablecimientos de contraseña, avisos de seguridad) por uno de dos transportes, elegido al arrancar con `EMAIL_TRANSPORT`.

| Transporte | Ajustes |
|---|---|
| `ses` (predeterminado) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Sirve cualquier servidor SMTP, como Exchange, Postfix, SendGrid o Mailgun. Las plantillas son idénticas en ambos transportes.

## Relacionado

- [Certificados de delegación](/es/docs/license-chain-delegation)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Instalación on-premise](/es/docs/on-premise)
