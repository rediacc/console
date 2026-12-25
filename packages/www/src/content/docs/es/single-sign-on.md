---
title: "Inicio de sesión único y cuentas vinculadas"
description: "Inicia sesión con Google, GitHub, Microsoft o GitLab, vincula esas cuentas a una cuenta de Rediacc y cómo las sesiones quedan ligadas a una organización."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: es
sourceHash: "8e3fac202dd4dc98"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Inicio de sesión único y cuentas vinculadas

El inicio de sesión social permite entrar al portal con una cuenta existente de Google, GitHub, Microsoft o GitLab. Está disponible en todos los planes. Un proveedor aparece en la página de inicio de sesión solo cuando el servidor lo tiene configurado.

## Inicio de sesión social

1. Elige **Continuar con** un proveedor en la página de inicio de sesión.
2. El proveedor pide el consentimiento y vuelve a Rediacc.
3. Una breve página de confirmación en **/account/sso/continue** termina el inicio de sesión.

Cada proveedor debe respaldar la dirección de correo, y se rechaza la cuenta de un proveedor que no pueda hacerlo:

- **Google.** El correo debe estar verificado.
- **GitHub.** La cuenta necesita un correo principal verificado y una antigüedad mínima de 7 días.
- **Microsoft.** Se aceptan cuentas personales y de trabajo. Una cuenta se identifica por su inquilino y su id de objeto, así que la misma persona en dos inquilinos cuenta como dos cuentas.
- **GitLab.** El correo debe estar confirmado en gitlab.com.

Una cuenta se identifica por el id estable del proveedor y nunca por su correo, de modo que cambiar el correo en el proveedor no cambia la cuenta de Rediacc que se abre.

## Vincular a una cuenta existente

Cuando el correo del proveedor coincide con una cuenta de Rediacc existente, nada se vincula automáticamente. La vinculación se completa solo después de una de estas acciones:

- El navegador ya tiene una sesión de esa cuenta.
- Se introduce un código de 6 dígitos enviado al correo de la cuenta.

Un correo sin cuenta crea una donde el registro está abierto, con el correo marcado como comprobado. No se crea ninguna cuenta desde un [país cerrado](/es/docs/installation#países-cerrados). En un país donde la cuenta es solo para uso profesional, un inicio de sesión social no crea ninguna cuenta: el primer registro necesita una dirección de correo y una confirmación del uso profesional. En una instancia en modo empresa el registro está cerrado, y el inicio de sesión social sigue desactivado hasta que el propietario lo habilite.

**Ajustes** muestra las cuentas vinculadas. Al desvincular una, terminan todas las sesiones iniciadas con ese proveedor. La única vía de acceso que queda no se puede desvincular, así que primero hay que añadir una contraseña u otro proveedor.

## El bloqueo de credenciales

Una sesión iniciada con una cuenta social no es una sesión de credenciales. Una solicitud para cambiar la contraseña, registrar una passkey, configurar o desactivar la autenticación en dos pasos, cambiar el correo, tocar el material de recuperación o desvincular una cuenta se rechaza con 403 `LOCAL_FACTOR_REQUIRED` hasta que la sesión demuestre un factor local. Un código nuevo del autenticador o una comprobación de passkey en la misma sesión levanta el bloqueo durante 10 minutos. Un enlace mágico o una contraseña no cuentan, y la prueba de otra sesión no admite nada.

Las sesiones sociales también terminan 12 horas después del inicio de sesión, sin importar la actividad.

## Sesiones ligadas a una organización

Cada sesión pertenece a una organización, elegida al iniciar sesión. Con varias organizaciones y ninguna indicada, la sesión se liga a la última utilizada.

- Una solicitud que nombra otra organización responde 403 `ORG_SESSION_MISMATCH`, y el portal bloquea cualquier almacén de configuración desbloqueado.
- Elegir otra organización en el menú del espacio de trabajo del portal abre una sesión nueva ligada al destino y termina la anterior. Una sesión social no puede cambiar, y una organización que exige su propio inicio de sesión responde 403 `SSO_REQUIRED` con su URL de acceso.
- Una sesión revocada por el servidor responde 401 `SESSION_REBIND`. Las sesiones creadas antes de este vínculo inician sesión una vez más.

La CLI convierte estas respuestas en mensajes claros. Después de una, `rdc auth login` vuelve a iniciar sesión, o se usa la URL de acceso del mensaje, y se repite el comando.
