---
title: Licencias on-premise
description: "Cómo se licencia un servidor on-premise con un certificado de delegación, y cómo aplicarlo, renovarlo y resolver sus problemas."
category: Guides
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: es
sourceHash: "1b2e28f4417b433d"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Licencias on-premise

Un servidor on-premise emite licencias en local bajo un certificado de delegación firmado en origen. El certificado autoriza la clave de firma del propio servidor y la mantiene dentro de los límites del plan de la suscripción. El diseño criptográfico está en [Cadena de licencias y delegación](/es/docs/license-chain). Esta página cubre las operaciones.

## Una suscripción, una instalación

Una suscripción tiene como máximo un certificado de delegación activo. Cada instalación aplica sus límites con su propio libro local, así que un segundo certificado multiplicaría la cuota sin forma de conciliarla. Los entornos separados, como staging, recuperación ante desastres u otra región, necesitan una suscripción cada uno. Crear un segundo certificado activo se rechaza, nombrando el certificado existente y ofreciendo la opción de renovar (que conserva la cadena) o de revocar y volver a crear (que la reinicia).

## Cómo llega el certificado

La instalación genera en la máquina las claves de firma, y la cuenta con la sesión iniciada emite un certificado para esa clave concreta. La instalación necesita un inicio de sesión que pueda emitir certificados de delegación. A un inicio de sesión antiguo o a un miembro sin ese ámbito se le indica que ejecute de nuevo `rdc auth login` como propietario o administrador con verificación en dos pasos. Los certificados también se pueden crear en el portal, en **Certificados**. Para las máquinas sin ruta hasta el servidor de cuentas, consulta [On-premise sin conexión y CLI](/es/docs/on-premise-offline).

## Sustituir o renovar un certificado

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

El comando entrega el certificado al servidor en ejecución, que lo verifica y responde. Un servidor con HTTPS saliente hacia el servidor de cuentas renueva automáticamente cuando se acerca el vencimiento, con un token solo de renovación creado durante la instalación. Una renovación fallida conserva el certificado actual hasta que caduca y vuelve a intentarlo más tarde.

## Cuando se rechaza un certificado

El servidor rechaza al arrancar un certificado mal formado, emitido para otra clave o no firmado por Rediacc. Entonces lo aparta, sigue funcionando y no firma licencias: una solicitud de licencia recibe la respuesta 503 `DELEGATION_CERT_REFUSED`, y `rdc server status` muestra `cert REFUSED (reason)`. El estado muestra también el nivel gratuito, pero en esa situación el servidor solo puede pasar a Rediacc solicitudes de licencias gratuitas, para lo que necesita conexión a internet. Ejecuta `rdc server cert apply` con un certificado válido para repararlo.

Un certificado caducado sigue cargado, pero el servidor no firma licencias con él. Una solicitud de licencia recibe la respuesta 503 `DELEGATION_CERT_EXPIRED`. Las máquinas rechazan también las licencias emitidas antes con el mismo certificado. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate` y las copias de seguridad programadas se detienen hasta que se aplique un certificado válido y se renueven las licencias. `repo up`, `repo exec`, `repo down` y el inicio automático tras un reinicio siguen funcionando, y los servicios en ejecución continúan.

| Motivo | Causa |
|---|---|
| `malformed` | El archivo no es un certificado válido |
| `bad-signature` | No está firmado con la clave de origen configurada |
| `wrong-key` | Emitido para una clave distinta de la de este servidor |
| `expired` | Ya ha pasado su validez |
| `not-newer` | No es más reciente que el certificado vigente |
| `other-subscription` | Pertenece a otra suscripción |
| `chain-ahead`, `chain-fork` | No coincide con el libro de emisiones local del servidor |
| `no-upstream-key` | El servidor no tiene una clave de origen con la que verificar |

## Propiedades de seguridad

El modelo de delegación defiende frente a licencias falsificadas (el servidor firma solo dentro de los límites del plan), al uso compartido de certificados entre despliegues (un certificado renovado solo encaja en la cadena del servidor que lo pidió), a la evasión de cuota con varias instalaciones (un certificado por suscripción) y al retroceso de la cadena. El token de renovación concede solo la renovación.

No defiende frente a una clave privada on-premise filtrada, que puede firmar licencias hasta que caduque el certificado. Revoca el certificado, emite uno nuevo para una clave nueva y trata como sospechosas las licencias firmadas con la clave antigua. La clave maestra de origen es la raíz de confianza.

## Relacionado

- [Instalación on-premise](/es/docs/on-premise)
- [On-premise sin conexión y CLI](/es/docs/on-premise-offline)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Suscripción y licencias](/es/docs/subscription-licensing)
