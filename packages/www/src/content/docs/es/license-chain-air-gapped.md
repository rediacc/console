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
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Renovación y auditoría sin conexión

Una instalación on-premise sin acceso HTTPS saliente renueva su certificado de delegación mediante un archivo firmado que se mueve a mano. Las mismas comprobaciones de la cadena permiten a Rediacc detectar cuándo se ha compartido un certificado.

## Renovar un certificado sin conexión

1. En la página de administración on-premise, selecciona **Download renewal request**. El archivo contiene la posición local en la cadena y lo firma la instalación.
2. Lleva el archivo a una máquina con acceso al portal, por USB o por correo cifrado.
3. En el portal, en **/account/delegation-certs**, selecciona **Upload renewal request** y elige el archivo.
4. Descarga el certificado nuevo y llévalo de vuelta al servidor on-premise.
5. Súbelo en la página de administración on-premise.

El servidor de origen rechaza una solicitud con más de 7 días, firmada con una clave distinta de la del certificado activo, o sin un certificado activo que renovar. Una solicitud rechazada por una discrepancia de la cadena es una bifurcación detectada (más abajo). Una solicitud rechazada deja en su sitio el certificado actual.

La instalación sigue emitiendo licencias mientras el archivo está en tránsito. Cuando se sube el certificado nuevo, la instalación lo acepta si enlaza con un punto conocido del libro local. Un certificado que va por delante de la cadena local, o que no concuerda con ella, se rechaza con `chain-ahead` o `chain-fork`. No hace falta congelar las escrituras.

## Detección de bifurcaciones

Compartir un certificado, o ejecutar dos servidores con uno solo, hace que sus cadenas diverjan. En la renovación, el servidor de origen compara la posición de la cadena que se le comunica con su propio registro. Una discrepancia se rechaza con `CHAIN_FORK_DETECTED` y la secuencia en la que divergieron las cadenas. El certificado renovado continúa desde la cadena legítima, así que las máquinas que están en una copia divergente rechazan las licencias nuevas.

## Auditoría periódica

Los servidores on-premise pueden comprobar la integridad de la cadena sin renovar. El servidor de origen responde que es válida, o nombra la primera secuencia en la que difieren las cadenas. Por defecto la auditoría es semanal, y se configura con la dirección de auditoría del servidor de origen en el entorno on-premise.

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
