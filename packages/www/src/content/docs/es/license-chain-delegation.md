---
title: Certificados de delegación
description: "Reglas de validez, el límite de un certificado activo y el flujo del portal para los certificados de delegación en instalaciones on-premise."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: es
sourceHash: "a3d1a527c6db0f6e"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Certificados de delegación

Un certificado de delegación autoriza a una instalación on-premise a firmar licencias con su propia clave, dentro de los límites de la suscripción. Las organizaciones cuyas máquinas llegan al servidor de cuentas de Rediacc no lo necesitan. La página del portal **/account/delegation-certs** es visible para todos los clientes, y solo los límites de validez cambian según el plan.

## Qué contiene un certificado

El certificado nombra la suscripción e incorpora los límites de su plan: máquinas, tamaño de repositorio y emisiones mensuales. También fija un tope de emisiones totales, la clave pública del servidor on-premise, el punto de partida de la cadena y la ventana de validez. Lo firma Rediacc, así que no se puede editar.

## Validez

| Plan | Validez predeterminada | Máximo |
|---|---|---|
| Gratis | 15 días | 30 días |
| Professional | 60 días | 120 días |
| Business | 90 días | 180 días |
| Enterprise | 120 días | 365 días |

El valor predeterminado se aplica cuando no se solicita ninguna duración, y el máximo es lo más largo que se puede solicitar. El soporte puede fijar un valor personalizado en una suscripción, que sustituye tanto al predeterminado como al máximo, de 1 a 365 días. Además, todo certificado queda limitado a la fecha de fin de la suscripción más 3 días de gracia, de modo que las suscripciones mensuales obtienen certificados alineados con el ciclo de facturación.

El cuadro de diálogo de creación muestra la duración efectiva y explica por qué se acortó: el máximo del plan, un ajuste de la suscripción o el fin de la suscripción.

Las instalaciones con renovación automática renuevan cuando queda aproximadamente un tercio de la validez, pero nunca antes del número configurado de días previos a la caducidad (14 de forma predeterminada).

## Un certificado activo

Una suscripción tiene como máximo un certificado activo. Cada instalación aplica sus cuotas con su propio libro local, así que varios certificados multiplicarían la cuota sin forma de conciliarla. Entornos como producción, staging y recuperación ante desastres necesitan una suscripción cada uno.

Crear un segundo certificado muestra un cuadro de diálogo con dos opciones:

- **Renew (recomendado).** Amplía la cadena existente. Las licencias ya emitidas siguen funcionando.
- **Revoke and Create New.** Inicia una cadena nueva. Las licencias emitidas con el certificado anterior dejan de verificarse cuando termina su validez. Úsalo solo tras pasar a una instalación nueva con otra clave, o tras una clave comprometida.

La creación se limita a 10 intentos por cada 24 horas móviles y suscripción, incluidos los fallidos. El portal indica cuándo reintentar.

## Quién puede hacer qué

| Acción | Propietario | Administrador | Miembro |
|---|---|---|---|
| Listar, ver, descargar | Sí | Sí | Sí |
| Crear, revocar, generar un token de renovación automática, procesar una renovación sin conexión | Sí | Sí | No |

## Activar la renovación automática

`rdc server install` la activa cuando la cuenta con la sesión iniciada emite el certificado. El comando crea un token y escribe los valores `UPSTREAM_URL` y `UPSTREAM_API_KEY` en los ajustes del servidor. El portal no tiene ningún botón para este token.

El token nunca caduca y no da acceso a la cuenta: puede renovar el certificado y, si activas el reenvío de mensajes push, enviarlos. Los ajustes del entorno están en [Instalación on-premise](/es/docs/on-premise).

## Relacionado

- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Renovación y auditoría sin conexión](/es/docs/license-chain-air-gapped)
- [Instalación on-premise](/es/docs/on-premise)
