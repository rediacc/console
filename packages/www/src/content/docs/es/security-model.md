---
title: Modelo de seguridad
description: Quién puede ver qué en el almacenamiento de configuración, cómo se acotan las claves, cómo se aprueban los comandos peligrosos, a qué pueden acceder los agentes y qué se puede recuperar.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: es
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Modelo de seguridad

Esta página explica qué protege el almacenamiento de configuración, qué clave abre qué, cómo se aprueban los comandos peligrosos y a qué puede acceder cada tipo de llamante. Para los pasos de configuración, véase [Almacenamiento de configuración](/es/docs/config-storage); para sesiones y tokens, véase [Seguridad de la cuenta y API](/es/docs/account-security).

## La regla

Una clave de organización (la CEK) cifra las configuraciones de todos los equipos. El servidor solo almacena texto cifrado y nunca posee la CEK, el secreto de desbloqueo de un miembro ni su clave privada, por lo que nunca descifra una configuración.

## Quién puede ver qué

![Jerarquía de claves](/img/security-key-hierarchy.svg)

*El servidor guarda las claves del SDK y de la frase de paso de la organización; solo los miembros abren la CEK.*

![Quién puede ver el contenido de la configuración](/img/security-who-can-see.svg)

*Qué puede leer cada tipo de atacante.*

Una configuración almacenada se cifra en tres capas. La capa exterior y la interior las gestiona el servidor. La capa intermedia es la clave propia de la configuración bajo la CEK, que solo abren los miembros: la clave de desbloqueo de un miembro abre su clave privada personal, y esta abre su copia sellada de la CEK.

| El atacante posee | Ve el contenido de la configuración | Por qué |
|---|---|---|
| Solo una copia de la base de datos | No | Los blobs de configuración viven en el almacenamiento de objetos, no en la base de datos |
| La base de datos y el almacenamiento de objetos | No | La capa de la frase de paso de la organización necesita un secreto del Worker, y la capa de la CEK necesita la clave de desbloqueo de un miembro |
| Un compromiso total del servidor | No | Las capas del servidor caen, pero en el servidor no hay CEK, secreto de desbloqueo ni clave privada |
| El dispositivo de un miembro eliminado | Lo que ya descargó | El siguiente cambio de clave no le da nada |
| Una URL de agente filtrada | Una configuración, como ese usuario | Véase [Agentes y MCP remoto](#agents-and-remote-mcp) |

El servidor sigue pudiendo ver metadatos (ids de configuración, equipos, versiones, marcas de tiempo, tamaños de blob) y puede rechazar, retrasar o eliminar solicitudes. Cada blob está vinculado a su almacén, configuración, equipo y versión, por lo que el servidor no puede intercambiar ni editar uno sin que se note, y la CLI rechaza una versión más antigua que otra que ya ha visto.

## Alcance de las claves

![Alcance de las claves](/img/security-key-scope.svg)

*Un almacén y una CEK por organización; los equipos son control de acceso, no claves separadas.*

- Un almacén de configuración por organización y una CEK por almacén. Los equipos son control de acceso del lado del servidor, no aislamiento criptográfico.
- Cada miembro tiene un par de claves personal. La CEK se sella con su mitad pública, y cada clave de desbloqueo del miembro (passkeys con PRF y el código de recuperación) abre su mitad privada.
- Cada configuración tiene su propia clave de contenido bajo la CEK. Una concesión a un agente lleva la clave de contenido de una sola configuración, por lo que ninguna otra se abre con ella.
- La política de autorización de cada configuración es un registro aparte, bajo una clave derivada de la CEK.
- Un secreto de máquina inscribe una máquina headless y actúa como el miembro que lo generó.

## Funciones de las passkeys

| Función | Passkey | Finalidad |
|---|---|---|
| Clave de desbloqueo | Una passkey con PRF: una clave de seguridad, un teléfono, el llavero de iCloud, Google Password Manager, 1Password | Abre la configuración |
| Clave de aprobación | Cualquier passkey, Bitwarden incluido | Firma aprobaciones; nunca abre la configuración |

Una passkey hace ambas cosas por defecto cuando puede desbloquear. Un miembro, o la organización, puede exigir una clave de aprobación aparte. Cada miembro conserva el código de recuperación y una segunda clave de desbloqueo.

## Aprobaciones

- **Modo seguro (por defecto).** Un toque por cada comando peligroso. Cada aprobación firma exactamente ese comando y vale una vez.
- **Dangerously allow.** La organización lo habilita (desactivado por defecto). Un miembro lo activa de 15 minutos a 8 horas; mientras está activo se muestra un banner, y termina cuando la configuración se bloquea.
- **Siempre pregunta.** Los repositorios grand, la eliminación de repositorios completos y todo comando que proponga una IA.
- **Rutinas programadas.** Las comprobaciones de seguridad y CVE, los backups y los chequeos de salud aplican solo los tipos de corrección que un administrador aprobó de antemano, en las máquinas y repositorios aprobados para ellos; todo lo demás espera a una persona.

## Cambio de clave

Cambiar la CEK sella la clave nueva para todos los miembros actuales de forma automática, vuelve a cifrar cada configuración, su historial y su política, y sustituye el secreto propio del servidor. Los miembros eliminados no reciben nada. Los administradores comparan con cada miembro un código de verificación corto para confirmar que el servidor entregó la clave real del miembro. Una organización puede elegir, en su lugar, volver a invitar a todos los miembros tras un cambio de clave.

## El servicio de comandos

El servicio de comandos ejecuta comandos para la [consola web](/es/docs/web-console) (véase [Proxy y Executor](/es/docs/proxy-and-executor)).

- El navegador verifica la clave firmada del servicio, fijada en la aplicación web y en la CLI, antes de sellar nada para él.
- Lo que sella el navegador queda vinculado a la sesión, la organización y el destino. Las sesiones terminan tras 30 minutos de inactividad y como máximo a las 8 horas.
- Cada comando y su salida se sellan de extremo a extremo. El servicio alojado recibe solo lo que necesita cada comando, y el trabajo desatendido recibe solo las máquinas y repositorios aprobados para él.
- Una máquina sin identidad de host registrada se rechaza hasta que un administrador la registre una vez (escanear y luego confirmar).

El servicio alojado ve solo lo que necesita un comando, durante minutos. Un servicio autoalojado y la CLI se ejecutan en los propios hosts de la organización, así que ningún sistema de Rediacc ve un secreto.

## Acceso a máquinas

Las personas llegan a las máquinas con pases de máquina de corta duración: certificados SSH de unas 8 horas emitidos por una autoridad que tienen los administradores. Un miembro eliminado pierde el acceso a las máquinas cuando caduca su pase, o de inmediato mediante el corte de emergencia.

## Agentes y MCP remoto

![Flujo del MCP remoto](/img/security-remote-mcp-flow.svg)

*Una llamada de cliente pasa por el Worker de MCP hasta el executor de la organización; una concesión caducada devuelve al cliente a reautorizar.*

Una concesión a un agente es el titular de la clave detrás de una URL de MCP remoto. Lleva la clave de contenido de una configuración y las claves de política de la configuración del equipo de la concesión y de la configuración a nivel de organización, nunca la CEK, así que un agente lee exactamente lo que lee su persona.

- **Duración.** Una URL vive 7 días por defecto y 30 como máximo, y luego caduca o se revoca. Una concesión caducada se rechaza y el cliente reautoriza.
- **Alcance.** Una concesión llega a una configuración y pertenece a una región (eu, us o asia). Una URL presentada a otra región se rechaza indicando la región correcta, nunca se reenvía. Las instalaciones on-premise son una sola región.
- **Política.** Un agente actúa solo donde lo permiten a la vez la adhesión voluntaria de una persona y el techo de la política, y cada comando peligroso que propone espera la aprobación de una persona. Un agente no puede editar la política, leer valores secretos ni ampliar su propia concesión.
- **Radio de impacto.** Una URL filtrada actúa como ese usuario sobre su única configuración hasta que caduca o se revoca.

La salida de las herramientas llega al proveedor de modelos que conecta el usuario, que Rediacc no elige.

### On-premise

No hay Cloudflare en el camino. Los secretos del Worker de la nube pasan a ser variables de entorno o configuración en el host del cliente, de modo que el acceso al host sustituye el límite del secreto del Worker de la tabla anterior, y las llamadas de herramientas se ejecutan en el propio servicio de comandos del cliente.

## Política

![Techo de la política](/img/security-policy-ceiling.svg)

*Un agente actúa solo donde la adhesión humana y la política combinada de organización y equipo lo permiten.*

La política es un registro aparte, sellado por entrada de configuración con datos autenticados que vinculan almacén, configuración, equipo, versión y generación de clave. El servidor no puede leerla, y un registro reproducido o intercambiado falla su etiqueta de integridad.

Solo un propietario o administrador de la organización escribe la política de la organización, y solo un administrador de equipo (o un propietario o administrador) escribe la política de ese equipo. Escribir exige 2FA, una sesión elevada y una aprobación. Todos los miembros y todos los servicios de comandos que los atienden la leen. Una clave que la organización bloquea se ignora en la política de un equipo.

## En el navegador

- La CEK permanece dentro de un worker en segundo plano y no se puede exportar.
- Las páginas muestran los secretos enmascarados y revelan un valor cada vez, durante 2 minutos.
- Una política de seguridad de contenido estricta solo permite scripts del propio origen de la aplicación web.

Lo que ningún diseño puede impedir: las herramientas de desarrollo en el propio navegador desbloqueado de una persona, un script que se ejecuta en la página mientras está desbloqueada, una aplicación web maliciosa servida por un servidor no fiable y las extensiones del navegador con acceso a la página.

## Qué se puede recuperar

![Rutas de desbloqueo y recuperación](/img/security-unlock-recovery.svg)

*Todos los métodos de desbloqueo terminan en la CEK, y el kit de recuperación es obligatorio.*

| Situación | Recuperación |
|---|---|
| Dispositivo perdido | Desbloquear con la segunda clave de desbloqueo y luego añadir un reemplazo |
| Claves de desbloqueo perdidas | Desbloquear con el kit de recuperación y luego inscribir una passkey nueva |
| Kit perdido | Regenerarlo desde una clave de desbloqueo que funcione; la copia impresa antigua deja de servir |
| Todo perdido | Un propietario o administrador vuelve a añadir al miembro |
| El último titular de clave lo pierde todo | Irrecuperable, y por eso se pide una segunda clave de desbloqueo y un segundo titular de clave |
| Miembro eliminado | Sus claves y tokens desaparecen al instante; el siguiente cambio de clave no le da nada |

El servidor rechaza eliminar una clave de desbloqueo, quitar a un miembro o aceptar que un miembro se marche si quedarían menos de dos titulares de clave y ningún código de recuperación.
