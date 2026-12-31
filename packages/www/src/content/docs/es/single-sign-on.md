---
title: "Inicio de sesión único y cuentas vinculadas"
description: "Inicio de sesión con Google, GitHub, Microsoft o GitLab, mediante el proveedor OpenID Connect propio de una organización, o mediante SAML o LDAP en un servidor autoalojado. También trata las cuentas vinculadas y cómo las sesiones quedan ligadas a una organización."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: es
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Un correo sin cuenta crea una donde el registro está abierto, con el correo marcado como comprobado. No se crea ninguna cuenta desde un [país cerrado](/es/docs/installation#closed-countries). En un país donde la cuenta es solo para uso profesional, un inicio de sesión social no crea ninguna cuenta: el primer registro necesita una dirección de correo y una confirmación del uso profesional. En una instancia en modo empresa el registro está cerrado, y el inicio de sesión social sigue desactivado hasta que el propietario lo habilite.

**Ajustes** muestra las cuentas vinculadas. Al desvincular una, terminan todas las sesiones iniciadas con ese proveedor. La única vía de acceso que queda no se puede desvincular, así que primero hay que añadir una contraseña u otro proveedor.

## El bloqueo de credenciales

Una sesión iniciada con una cuenta social no es una sesión de credenciales. Una solicitud para cambiar la contraseña, registrar una passkey, configurar o desactivar la autenticación en dos pasos, cambiar el correo, tocar el material de recuperación o desvincular una cuenta se rechaza con 403 `LOCAL_FACTOR_REQUIRED` hasta que la sesión demuestre un factor local. Un código nuevo del autenticador o una comprobación de passkey en la misma sesión levanta el bloqueo durante 10 minutos. Un enlace mágico o una contraseña no cuentan, y la prueba de otra sesión no admite nada.

Las sesiones sociales también terminan 12 horas después del inicio de sesión, sin importar la actividad.

## Sesiones ligadas a una organización

Cada sesión pertenece a una organización, elegida al iniciar sesión. Con varias organizaciones y ninguna indicada, la sesión se liga a la última utilizada.

- Una solicitud que nombra otra organización responde 403 `ORG_SESSION_MISMATCH`, y el portal bloquea cualquier almacén de configuración desbloqueado.
- Elegir otra organización en el menú del espacio de trabajo del portal abre una sesión nueva ligada al destino y termina la anterior. Una sesión iniciada con una cuenta social cambia del mismo modo. Una sesión del inicio de sesión único de una organización no puede cambiar, y una organización que exige su propio inicio de sesión responde 403 `SSO_REQUIRED` con su URL de acceso.
- Una sesión revocada por el servidor responde 401 `SESSION_REBIND`. Las sesiones creadas antes de este vínculo inician sesión una vez más.

La CLI convierte estas respuestas en mensajes claros. Después de una, `rdc auth login` vuelve a iniciar sesión, o se usa la URL de acceso del mensaje, y se repite el comando.

## Inicio de sesión único de una organización

En la nube de Rediacc, una organización puede hacer que su personal inicie sesión mediante su propio proveedor OpenID Connect. El inicio de sesión único forma parte de los planes a partir de Professional.

1. Un propietario o administrador abre **Inicio de sesión único** en el portal e introduce el emisor, el ID de cliente y el secreto de cliente del proveedor.
2. El nombre de la URL de inicio de sesión, en la misma página, fija la dirección donde se inicia sesión, `/account/login/<name>`.

La página también verifica los dominios de la organización mediante un registro TXT. SCIM, en los planes a partir de Business, permite al proveedor de identidad añadir y eliminar miembros. Sus tokens se crean a través de la API, ya que el portal todavía no tiene una página para ellos.

## SAML y LDAP en un servidor autoalojado

Un [servidor autoalojado](/es/docs/on-premise) puede iniciar la sesión de las personas mediante el proveedor SAML o el directorio LDAP de la propia empresa. La nube de Rediacc no ofrece ninguno de los dos, y un servidor autoalojado no ofrece inicio de sesión social. El inicio de sesión único forma parte de los planes a partir de Professional.

El servidor lee los ajustes de ambos de sus variables de entorno. Si solo están definidas algunas de las variables obligatorias, el servidor no arranca y el registro indica lo que falta. El archivo compose de `rdc server install` no transmite estas variables, así que cada una que se use se añade a la lista `environment` de su servicio `web`.

**SAML** necesita `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` y `PUBLIC_SITE_URL`. La página de inicio de sesión muestra entonces un botón que lleva al proveedor. El proveedor se configura con estos valores:

| Ajuste en el proveedor | Valor |
|---|---|
| ID de entidad (audiencia) | `https://<server>/account/api/v1/auth/saml` |
| Dirección de respuesta (URL ACS) | `https://<server>/account/api/v1/auth/saml/acs` |
| Firma | Se firma la aserción, no solo la respuesta |
| Name ID | Persistente. Se rechaza una dirección de correo electrónico o un ID transitorio. |
| Atributo | La dirección de correo electrónico, como `email` o `mail` |

**LDAP** necesita `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` y `LDAP_BASE_DN`. La conexión va siempre cifrada: `ldaps://`, o `ldap://` con `LDAP_START_TLS=true`. `LDAP_CA_CERT` indica una autoridad de certificación privada, y `LDAP_USER_FILTER` sustituye el filtro de búsqueda. Debe contener `{username}`, o el servidor no arranca. El inicio de sesión es una petición, `POST /account/api/v1/auth/ldap/login` con `username` y `password`. La página de inicio de sesión no tiene un formulario para ello.

Las reglas son las mismas para ambos:

- Solo inician sesión los miembros de la organización del servidor, así que a una persona nueva se la invita primero.
- El primer inicio de sesión asocia la dirección de correo electrónico del proveedor o del directorio con un miembro. Las personas no deben poder cambiar allí esa dirección por sí mismas.
- Los inicios de sesión posteriores se rigen por el ID permanente, así que un nombre o una dirección de correo nuevos no cambian nada.
- La sesión termina 12 horas después del inicio, y se aplica [el bloqueo de credenciales](/es/docs/single-sign-on#the-credential-lock).

## Las identidades pertenecen a un servidor

Un servidor autoalojado se asigna un ID en su primer inicio de sesión por SAML o LDAP, y cada identidad vinculada allí lo lleva. Una identidad de la nube de Rediacc nunca inicia la sesión de nadie en un servidor autoalojado, y tampoco al revés, incluso cuando ambos usan el mismo proveedor de identidad. Una persona que usa los dos tiene dos cuentas separadas.
