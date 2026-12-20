---
title: "Seguridad de la organización"
description: "Consulta qué miembros tienen autenticación en dos pasos, la exige a toda la organización y restablece a un miembro suspendido."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: es
sourceHash: "d1e215c6bfe4cba4"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Seguridad de la organización

La página Seguridad de la org del portal define protecciones que se aplican a todos los miembros de una organización. Esta página trata el estado de dos pasos de los miembros, el requisito de dos pasos para toda la organización, los límites de las sesiones del portal, los tokens, las concesiones de agentes y las ventanas desatendidas, los dominios de invitación y los correos de seguridad obligatorios.

## Estado de dos pasos de los miembros

Propietarios y administradores ven una columna 2FA en la página Equipo. Cada miembro aparece como TOTP, Passkey o Ninguno, y el filtro Sin 2FA muestra solo a quienes no tienen ninguno de los dos. Un miembro que no es propietario ni administrador no ve la columna, y la consulta de miembros omite el campo.

Una passkey vinculada a cualquier identidad de config del miembro cuenta como segundo factor, igual que una app de autenticación.

## Códigos de respaldo

Cuando la configuración de 2FA muestra los códigos de respaldo, el botón Códigos guardados registra que el miembro los guardó. La confirmación se borra al regenerar los códigos. La fila Los códigos de respaldo están guardados de la lista de seguridad sigue esa confirmación. Consulta [Seguridad de la cuenta y API](/es/docs/account-security).

## Exigir dos pasos

Un propietario o administrador activa Exigir autenticación en dos pasos en la página Seguridad de la org. El cambio necesita tres cosas:

- Quien lo hace tiene 2FA activada. Sin ella, la solicitud se rechaza.
- Una sesión elevada.
- Un periodo de gracia de 1 a 30 días, 14 por defecto. Cambiar la gracia más tarde no mueve una fecha límite en curso.

Al activarlo, la fecha límite es el momento de la activación más el periodo de gracia, y la página muestra esa fecha antes de confirmar el cambio. Una organización que nunca tocó el ajuste tiene el requisito desactivado.

Cada cambio escribe un evento `org.security.setting_changed` con el valor anterior y el nuevo.

## Gracia y suspensión

Cada miembro sin 2FA está en uno de tres estados:

| Estado | Significado |
|---|---|
| Conforme | Tiene TOTP o una passkey, o es propietario. |
| Gracia | No tiene ninguno de los dos y la fecha límite no ha pasado. |
| Suspendido | No tiene ninguno de los dos y la fecha límite ya pasó. |

Quien se une después de activar el requisito recibe el periodo de gracia completo desde el día en que entra. Los propietarios nunca se suspenden.

La suspensión se aplica solo a esa organización. Se conservan la pertenencia, los equipos y los datos, y la misma persona mantiene el acceso completo en las organizaciones que no exigen dos pasos. Un miembro suspendido recibe `ORG_TWO_FACTOR_REQUIRED` en cada solicitud a la organización: páginas del portal, configs, tokens de API y permisos de agentes. Siguen disponibles el inicio de sesión, los ajustes de la cuenta, la configuración de dos pasos, la lista de organizaciones, el cambio de organización y salir de la organización.

En el portal, un miembro suspendido ve una pantalla de configuración con un enlace a los ajustes de la cuenta. En la CLI, el comando se detiene con una línea que nombra la organización y la URL de configuración.

## Correos de recordatorio

Los miembros sin 2FA reciben un correo al activarse el requisito y de nuevo 7, 3 y 1 días antes de la fecha límite. Con una gracia de 7 días o menos se omiten el correo al activar y los recordatorios que caerían antes: el primer correo es el de la ventana en la que cae la activación, es decir, el recordatorio de 7 días con una gracia de 4 a 7 días, el de 3 días con 2 a 3 días y el de 1 día con 1 día. Tras la fecha límite llega un aviso de suspensión. Propietarios y administradores reciben un resumen en la fecha límite con los miembros suspendidos. Cada correo se envía una sola vez.

## Restablecer el acceso

Un miembro suspendido activa TOTP o añade una passkey en los ajustes de la cuenta. El acceso vuelve en la siguiente solicitud, sin volver a iniciar sesión. Los tokens y permisos de agente de ese miembro funcionan de nuevo en ese mismo momento.

El propietario de una organización que exige dos pasos no puede desactivar los suyos. Primero hay que desactivar el requisito.

Al desactivar el requisito se borra la fecha límite.

## Límites de sesión

La tarjeta Límites de sesión del portal acota cuánto dura una sesión del portal:

- **Tiempo de inactividad.** De 15 a 10.080 minutos sin pulsar una tecla ni mover el puntero. El sondeo en segundo plano de una pestaña abierta no cuenta como actividad.
- **Duración de la sesión.** De 1 a 8.760 horas desde el inicio de sesión, haya actividad o no.

Los dos límites vienen desactivados, y un campo vacío desactiva uno. Quien pertenece a varias organizaciones queda sujeto al límite más estricto de todas ellas.

El portal renueva su sesión como máximo cada 15 minutos, y cada renovación comprueba ambos límites. Una sesión que supera un límite termina, la página de inicio de sesión indica el motivo (inactividad o duración) y se escribe un evento `auth.session.expired`. Los inicios de sesión de la CLI son tokens de API, así que a ellos les aplica en cambio el límite de tokens de abajo.

## Límites de tokens, concesiones y ejecución desatendida

La tarjeta Límites de tokens, concesiones y ejecución desatendida fija cuánto puede durar como mucho cada credencial en la organización:

| Límite | Rango | Valor por defecto |
|---|---|---|
| Máximo de los tokens de API | de 1 a 365 días | 365 días |
| Todo token de API debe caducar | activado o desactivado | desactivado |
| Máximo de las concesiones de agentes | de 1 a 30 días | 30 días |
| Máximo de las ventanas desatendidas | de 0 a 24 horas, 0 las desactiva | 24 horas |

Una solicitud que supera un límite se rechaza con `ORG_TTL_FLOOR`, que indica el máximo: un token de API demasiado largo, un token sin caducidad cuando la caducidad es obligatoria, una concesión de agente demasiado larga o una ventana desatendida por encima del máximo. Una concesión de agente nueva dura 7 días, o el máximo si es menor. Un máximo de 0 horas rechaza cualquier ventana desatendida. Un token de inicio de sesión de la CLI termina, como tarde, en el máximo de los tokens de API.

Bajar un límite también acorta lo ya emitido. Cada token de API y cada concesión de agente más largos terminan en el nuevo máximo contado desde ahora, y una ventana desatendida abierta termina en su inicio más el nuevo máximo. Exigir caducidad da a cada token que no la tiene un final en el máximo contado desde ahora. Nunca se alarga nada.

## Dominios de invitación

La tarjeta Dominios de invitación limita quién puede unirse. Con una lista definida, se rechaza la invitación a una dirección fuera de ella, y también aceptar una invitación con esa dirección, en ambos casos con `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` admite solo direcciones de example.com.
- `*.example.com` admite subdominios como `eu.example.com`, pero ni example.com ni una imitación como `example.com.evil.io`.
- La comparación no distingue mayúsculas de minúsculas.

Una lista vacía admite cualquier dominio, que es lo predeterminado. Los miembros que ya están fuera de la lista siguen siendo miembros, y las invitaciones de partners no se comprueban.

## Correos de seguridad obligatorios

Cinco correos de seguridad son opcionales para cada persona: inicio de sesión desde un dispositivo nuevo, código de dispositivo aprobado, token de API creado, bloqueo por intentos fallidos y sesión revocada. Una organización puede hacer obligatorio cualquiera de ellos. Un miembro que se dio de baja recibe igualmente un correo obligatorio, y la página Notificaciones muestra su interruptor bloqueado con el nombre de la organización que lo exige. Quien no pertenece a ninguna organización así conserva su propia elección.
