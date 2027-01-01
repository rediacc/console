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
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Seguridad de la organización

La página Seguridad de la org del portal define protecciones que se aplican a todos los miembros de una organización. Esta página trata el estado de dos pasos de los miembros, el requisito de dos pasos para toda la organización, los límites de las sesiones del portal, los tokens, las concesiones de agentes y las ventanas desatendidas, los dominios de invitación, los correos de seguridad obligatorios, los tres niveles de seguridad, la lista de verificación, los cambios retenidos y la exportación de cumplimiento.

## Estado de dos pasos de los miembros

Propietarios y administradores ven una columna 2FA en la página Miembros. Cada miembro aparece como TOTP, Passkey o Ninguno, y el filtro Sin 2FA muestra solo a quienes no tienen ninguno de los dos. Un miembro que no es propietario ni administrador no ve la columna, y la consulta de miembros omite el campo.

Una passkey vinculada a cualquier identidad de config del miembro cuenta como segundo factor, igual que una app de autenticación.

## Códigos de respaldo

Cuando la configuración de 2FA muestra los códigos de respaldo, el botón `He guardado mis códigos` registra que el miembro los guardó. La confirmación se borra al regenerar los códigos. La fila Los códigos de respaldo están guardados de la lista de seguridad sigue esa confirmación. Consulta [Seguridad de la cuenta y API](/es/docs/account-security).

## Exigir dos pasos

Un propietario o administrador activa Exigir autenticación en dos pasos en la página Seguridad de la org, o lo confirma con una passkey en una tarjeta del [chat del asistente](/es/docs/ai-console#portal-settings-in-the-chat). El cambio necesita tres cosas:

- Quien lo hace tiene 2FA activada. Sin ella, la solicitud se rechaza.
- Una sesión elevada.
- Un periodo de gracia de 1 a 30 días, 14 por defecto. Cambiar la gracia más tarde no mueve una fecha límite en curso.

Al activarlo, la fecha límite es el momento de la activación más el periodo de gracia, y la página muestra esa fecha antes de confirmar el cambio. Una organización que nunca tocó el ajuste tiene el requisito desactivado.

Cada cambio escribe un evento `org.security.setting_changed` con el valor anterior y el nuevo. Activar el requisito o acortar el plazo se aplica al momento; desactivarlo o alargar el plazo relaja la organización, así que el cambio queda retenido para su aprobación (consulta [Cambios retenidos](#held-changes)).

## Gracia y suspensión

Mientras el requisito está activado, cada miembro está en uno de tres estados:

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

## Niveles de seguridad

La tarjeta Nivel de seguridad ofrece tres preajustes. Estándar es lo que tiene una organización antes de cambiar nada, salvo el periodo de gracia de dos pasos, que empieza en 14 días. Reforzado y Estricto fijan cada uno un mínimo más exigente para los ajustes de abajo. Los valores aparecen tal como los escribe la exportación de cumplimiento: `off` es sin límite, `none` es una lista vacía y `≤ 60` es un tope en minutos.

| Ajuste | Clave de exportación | Estándar | Reforzado | Estricto |
|---|---|---|---|---|
| Exigir autenticación de dos factores | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Plazo de gracia de dos factores (días) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Tiempo de inactividad de la sesión (minutos) | `session.idleMinutes` | `off` | `720` | `60` |
| Duración de la sesión (horas) | `session.absoluteHours` | `off` | `168` | `24` |
| Máximo de los tokens de API (días) | `token.apiMaxDays` | `365` | `90` | `30` |
| Los tokens de API deben caducar | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Máximo de las concesiones de agentes (días) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Máximo de la ventana sin supervisión (horas) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Correos de seguridad obligatorios | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Máximo del bloqueo por inactividad del almacén (minutos) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Máximo de la ventana de aprobación (minutos) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Permitir con riesgo | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Reinvitar tras un cambio de clave | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Mínimo de verificación adicional | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Modos de IA desactivados | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Vigencia del pase SSH (días) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Toma del repositorio por otra organización | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

El ajuste de toma del repositorio determina cómo otra organización de pago puede hacerse con un repositorio vinculado a esta organización: con una prueba de la clave del repositorio y después 7 o 30 días para oponerse, o solo con la aprobación de un propietario o del soporte. La toma con una prueba todavía no está disponible, así que hoy una transferencia necesita esa aprobación en todos los niveles.

Reforzado y Estricto también hacen obligatorios algunos correos de seguridad. Los ajustes del almacén de configuración solo se aplican a una organización que tenga uno. Un preajuste nunca toca las protecciones de la lista de verificación, como la exigencia de passkey o el contacto de seguridad.

## Personalizado y nivel cumplido

La tarjeta muestra la etiqueta actual y el nivel que cumple la organización. El nivel cumplido es el más alto cuyos mínimos respetan todos los valores actuales. La etiqueta es el nivel aplicado mientras se respeta cada uno de sus mínimos. Si un ajuste pasa a un valor más laxo que el mínimo del nivel aplicado, la etiqueta cambia a Personalizado, y endurecer un ajuste más allá de un nivel conserva la etiqueta. En Personalizado, cada ajuste se puede cambiar por separado.

Una organización que nunca aplicó un nivel recibe una sola vez la marca del nivel que cumple; nada de lo que configuró cambia.

## Vista previa y aplicación

Elegir un nivel muestra una vista previa antes de que cambie nada: cada ajuste que se mueve, con su valor anterior y el nuevo, y el impacto:

- los miembros sin verificación en dos pasos y el plazo que reciben;
- las sesiones que terminan en su siguiente renovación, y sus miembros;
- los tokens de API y las concesiones de agentes que se acortan, y las ventanas desatendidas que terminan;
- los miembros cuyos correos dados de baja pasan a ser obligatorios;
- las elecciones de bloqueo por inactividad de los miembros que se recortan.

Confirmar aplica exactamente el plan de la vista previa y requiere una sesión elevada. Si un valor cambió desde la vista previa, la aplicación se rechaza con `LEVEL_PREVIEW_STALE` y hace falta una nueva vista previa. Cada ajuste que el plan endurece se aplica al momento; los que relaja esperan juntos como un único cambio retenido. El mínimo de verificación adicional y la lista de modos de IA forman parte de la política sellada del almacén de configuración, que el servidor no puede escribir, así que la aplicación los deja pendientes hasta que se guardan desde un almacén de configuración desbloqueado. El nivel solo se registra cuando está aplicado por completo: mientras haya un paso pendiente o un cambio retenido, la etiqueta sigue dependiendo del nivel registrado antes (véase [Personalizado y nivel cumplido](#custom-and-meets)), y volver a aplicar el nivel cuando esa parte ya esté hecha lo registra.

## Lista de verificación de seguridad

La tarjeta Lista de seguridad enumera las protecciones que ningún preajuste fija, cada una con un estado y, mientras está pendiente, un enlace para resolverla:

- una passkey obligatoria para desbloquear el almacén de configuración;
- una clave de aprobación independiente;
- el aislamiento de equipos y su aplicación en la máquina;
- un contacto de seguridad;
- la recuperación del propietario: un segundo propietario o administrador, o una ranura de kit de recuperación del propietario;
- los códigos de respaldo guardados por el propietario y por cada administrador que usa una app de autenticación;
- la verificación en dos pasos de cada propietario y administrador;
- los dominios de invitación definidos.

Una fila está hecha, pendiente, aún no disponible (una protección que Rediacc no ofrece por ahora, como una lista de IP permitidas o una exportación de auditoría) o no aplicable (una fila del almacén de configuración en una organización sin almacén, o el aislamiento por equipo en una organización que nunca pasó a él, ya que el cambio no está disponible en esta versión). El [inicio de sesión único](/es/docs/single-sign-on), SCIM y los dominios verificados son opcionales: cada uno cuenta como hecho cuando está en uso, como no aplicable antes, y no cambia la puntuación. La puntuación es el peso cumplido sobre el peso aplicable, sobre 100, entre las filas y cada ajuste de nivel; un ajuste de nivel cuenta como cumplido a partir del mínimo de Reforzado o más estricto.

## Cambios retenidos

Un cambio que relaja un ajuste de nivel no se aplica al momento, venga de la página que venga: los ajustes de la organización, los ajustes de sesión, aprobación y pases SSH del almacén de configuración, Permitir con riesgo, el interruptor de reinvitación, el registro de política o la aplicación de un nivel. Dos tipos de ajustes sin nivel se retienen del mismo modo: el interruptor contra las eliminaciones por parte de IA conectadas y los límites sobre quién puede acceder a las apps. La respuesta es HTTP 202 con los valores sin cambios, y la tarjeta Cambios de seguridad pendientes muestra el cambio.

- Un segundo propietario o administrador, distinto de quien lo propuso, lo aprueba con verificación en dos pasos y una sesión elevada, y se aplica al momento.
- Una organización sin un segundo propietario o administrador lo aplica pasadas 24 horas, salvo que un propietario o administrador lo cancele antes.
- Un cambio retenido caduca a los 7 días y no aplica nada.

Un endurecimiento se aplica al momento. La exigencia de passkey, la clave de aprobación independiente y los dominios de invitación se aplican al momento en ambos sentidos. Proponer cualquier cambio requiere la verificación en dos pasos de quien lo propone.

## Alertas de desviación

Cuando se aplica una relajación, o la etiqueta pasa a Personalizado, un evento `org.security.posture_drift` registra la etiqueta anterior y la nueva, los ajustes, quien actuó y quien aprobó. Cada propietario recibe un aviso, y cada propietario y el contacto de seguridad reciben un correo. La alerta es obligatoria: ninguna preferencia de notificación la desactiva.

## Exportación de cumplimiento

La tarjeta Exportación de cumplimiento descarga, para propietarios y administradores, un archivo JSON o CSV: una fila por ajuste con su valor actual, su valor en cada nivel, la etiqueta y el nivel cumplido, los controles SOC 2 e ISO 27001 y el último cambio con quien actuó y quien aprobó; después, las filas de la lista de verificación y la puntuación. Cada descarga escribe un evento `org.security.exported`. Las páginas [SOC 2](/es/docs/legal-soc2) e [ISO 27001](/es/docs/legal-iso27001) relacionan cada clave de exportación con sus controles.
