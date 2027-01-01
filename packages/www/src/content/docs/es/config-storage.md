---
title: Almacenamiento de configuración
description: Sincronización cifrada de la configuración de la CLI entre dispositivos y miembros del equipo, con claves de desbloqueo, aprobaciones y configuraciones por equipo
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: es
sourceHash: "3e4b39aca00657ee"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Almacenamiento de configuración

El almacenamiento de configuración mantiene sincronizadas las configuraciones de la CLI de una organización entre dispositivos y miembros del equipo. Las configuraciones se cifran en el dispositivo antes de subirse, de modo que el servidor guarda solo texto cifrado y nunca posee una clave que abra ninguna. La página [Seguridad](/es/docs/config-storage-security) explica de qué protege esto y de qué no.

## Cómo funciona

- **Clave de la organización.** Una única clave cifra las configuraciones de todos los equipos, salvo que el [aislamiento por equipo](#team-isolation) esté activado. Cada miembro tiene una copia sellada.
- **Formas de desbloquear.** Una clave de desbloqueo, que es una passkey que abre la bóveda, o el código de recuperación. Cualquiera de los dos abre la configuración.
- **Claves de aprobación.** Cualquier passkey. Firma los comandos peligrosos y nunca abre la configuración.

El desbloqueo es por dispositivo. Tras un desbloqueo, el trabajo diario con la CLI no necesita tocar la passkey.

## Puesta en marcha

Requisitos previos: verificación en dos pasos en la cuenta, un proveedor de passkeys con soporte PRF (o un teléfono mediante QR) y Chrome 133+, Edge 133+, Firefox 130+ o Safari 17+.

1. Abre **Bóveda** en los ajustes del portal y haz clic en **Configurar la bóveda**.
2. Registra una clave de desbloqueo y haz clic en **Crear almacén de configuración**.
3. Guarda el **kit de recuperación**. La configuración no se completa sin él.
4. Añade una clave de aprobación aparte en otro dispositivo, para que las aprobaciones sigan funcionando si se pierde un dispositivo.
5. Conecta la CLI:

```bash
rdc vault enable
```

El comando muestra un enlace y un código de emparejamiento. Abre el enlace en un navegador con la sesión iniciada en la misma cuenta, confirma el código y desbloquea. Los detalles están en [Registro y sincronización](/es/docs/config-storage-sync).

## Claves de desbloqueo y claves de aprobación

Por defecto una passkey hace ambas funciones cuando puede desbloquear. Un miembro o toda la organización pueden exigir una clave de aprobación aparte. La compatibilidad de passkeys y el kit de recuperación están en [Claves y recuperación](/es/docs/config-storage-keys).

## Aprobaciones

Un comando peligroso modifica o elimina datos en una máquina o un repositorio.

- **Modo seguro (predeterminado).** Cada comando peligroso pide una pulsación de la clave de aprobación, válida una sola vez para ese comando.
- **Permitir con riesgo.** Desactivado por defecto. Un propietario o administrador lo activa para la organización, y después un miembro lo enciende durante un periodo de 15 minutos a 8 horas. Un aviso se muestra hasta que termina.
- **No cubierto.** Los repositorios grand y el borrado de repositorios enteros preguntan también mientras Permitir con riesgo está activado, y Permitir con riesgo no cubre los comandos que propone una IA. La IA te pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar.

## Configuraciones por equipo

Un ajuste de la organización decide cuántas configuraciones puede tener un equipo. Un propietario o administrador lo cambia en la página Bóveda tras confirmar su identidad.

| Ajuste | Comportamiento |
|---|---|
| **Una** (predeterminado) | Cada equipo tiene una única configuración. |
| **Varias** | Un equipo puede tener más de una. |

- Las organizaciones que ya tenían varias configuraciones para un equipo empiezan en **Varias**. Volver a **Una** se rechaza mientras algún equipo tenga más de una.
- La primera configuración de un equipo es su **predeterminada**, y la consola la abre. Al eliminar la predeterminada, se promueve la configuración restante más antigua del equipo.
- En **Una**, `rdc vault enable` en un equipo que ya tiene una configuración ofrece asociarse a ella. Sin terminal, termina con un error que nombra el id de la configuración. Vuelve a ejecutarlo con `--config-id <id>` para asociarte.

## Nombrar configuraciones

Una configuración puede llevar un nombre, como `prod-eu`. El nombre se cifra en el navegador o en la CLI antes de subirlo, así que el servidor solo guarda texto cifrado y nunca lo lee. Los nombres son únicos dentro de un equipo, se comparan sin distinguir mayúsculas ni espacios de más, y tienen de 1 a 64 caracteres. Una configuración sin nombre muestra su id corto.

```bash
rdc vault enable --name prod-eu
```

- **Nombre existente.** La CLI se asocia a la configuración con ese nombre en el equipo, sin preguntar.
- **Nombre nuevo.** La CLI crea una configuración con ese nombre.
- **Nombre ocupado.** El comando termina y nombra el id de la configuración existente. Elige otro nombre o pasa `--config-id <id>` para asociarte.
- **Predeterminado.** Sin `--name` se usa el nombre de la configuración local.

En el portal, **Ponerle nombre** pone nombre a una configuración sin él y renombrar lo cambia. Un cambio de clave vuelve a cifrar cada nombre.

## Cambios de otros miembros

Cuando otro miembro hace push, el portal se entera de la nueva versión en cinco minutos, o al instante al recuperar el foco, y todos los lectores ven quién la escribió.

- **Toast.** Un portal desbloqueado carga la versión más reciente por sí solo y muestra un toast como `v43 by <name>, 2 min ago: machines/x changed`, con las dos primeras rutas modificadas y el recuento del resto. Un cambio propio, hecho en otro equipo o con la CLI, se muestra como `v43 by you, outside this tab`. Cuando no se conoce el nombre, se muestra `a member of the organization`.
- **Bloqueado.** Un portal bloqueado no carga nada y muestra `Config changed (v43 by <name>). Unlock to load.`, una vez por versión, con las mismas palabras cuando el cambio es propio.
- **Fusión en el editor.** El editor de configuración nunca sobrescribe cambios sin guardar. Muestra un banner indicando que existe una versión más reciente y fusiona al guardar: las ediciones de campos distintos se combinan, y un campo cambiado en ambos lados aparece en una lista para que cada fila conserve la edición propia o adopte la otra versión. Guardar permanece desactivado hasta que se elige cada fila y el resultado supera la comprobación del esquema.
- **CLI.** `rdc vault status` muestra la versión en caché y la del servidor, con quién la escribió y cuándo. Sin conexión imprime `serverVersion: unknown`. Un push que sigue en conflicto tras tres intentos indica la versión del servidor y su autor, y remite a `rdc vault refresh`.

## Aislamiento por equipo

De forma predeterminada, las configuraciones de todos los equipos comparten una clave de la organización, y el servidor decide quién lee cada equipo. Con el aislamiento por equipo activado, cada equipo tiene su propio almacén de configuraciones y su propia clave, así que un miembro de un equipo no tiene ninguna clave de las configuraciones de otro equipo.

Pasar una organización a un almacén por equipo no está disponible en esta versión. Una organización que ya pasó conserva sus almacenes de equipo y puede volver atrás.

### Qué ven los miembros

- **Portal.** El siguiente desbloqueo abre los almacenes de los equipos del miembro. Cuando el miembro abre un almacén por primera vez, el portal pide su código de la bóveda, que un propietario o administrador lee en voz alta en una llamada o en persona.
- **CLI.** El primer comando después del cambio informa de que la configuración se ha movido. Si el dispositivo ya tiene acceso al almacén del equipo, basta con volver a ejecutar el comando. De lo contrario, el mensaje muestra el comando `rdc vault enable` que hay que ejecutar.

### Desactivarlo

Solo un propietario puede hacerlo, en `/account/config-storage/isolation` en el portal con **Desactivar el aislamiento de equipos**. El navegador traslada cada versión guardada de vuelta al almacén de la organización y elimina los almacenes de los equipos. Antes, el propietario escribe el código de cada miembro que solo tenía un almacén de equipo. La página muestra después el enlace con el que esos miembros abren el almacén de la organización.

Las configuraciones de equipo son de solo lectura hasta que termina el traslado. Si la pestaña se cierra, hay que abrir de nuevo la página: continúa con los equipos que faltan.

### Lo que no protege

- **Copias anteriores.** Quien tuviera la clave de la organización antes del cambio puede seguir abriendo las copias hechas antes, como una caché sin conexión o una copia de seguridad. El aislamiento protege lo que se escribe después.
- **La configuración de nivel de organización.** No está aislada, así que un secreto que un equipo no deba ver no va en ella.
- **Propietarios y administradores.** Pueden abrir el almacén de cada equipo.
- **Un servidor hostil.** Sirve el código del portal, así que podría leer lo que el navegador descifra.

Después del cambio, hay que [cambiar la clave de la organización](/es/docs/config-storage-keys#change-the-organization-key), para que la clave antigua de quienes ya no son miembros deje de abrir la configuración de nivel de organización.

## Aún no disponible

- Elegir otra configuración predeterminada desde el portal.
- Pasar una organización a un almacén de configuraciones por equipo.

## Relacionado

- [Claves y recuperación](/es/docs/config-storage-keys), passkeys, kit de recuperación, miembros y cambio de clave
- [Registro y sincronización](/es/docs/config-storage-sync), registro sin interfaz, lecturas sin conexión, versiones
- [Seguridad](/es/docs/config-storage-security), protección, límites y solución de problemas
- [Modelo de seguridad](/es/docs/security-model), quién puede ver qué
- [Consola web](/es/docs/web-console), desbloqueo en el navegador
