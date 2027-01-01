---
title: "Modelo de seguridad: aprobaciones, cambio de clave y recuperación"
description: "Por qué algunos comandos piden una pulsación en la passkey, cómo permitirlos hasta 8 horas, qué hace un cambio de clave y qué se puede recuperar."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: es
sourceHash: "5d78d032166fbd28"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modelo de seguridad: aprobaciones, cambio de clave y recuperación

Esta página cubre las passkeys que desbloquean y aprueban, los modos de aprobación de los comandos peligrosos, el cambio de clave y la recuperación. El modelo más amplio está en [Modelo de seguridad](/es/docs/security-model).

## Roles de las passkeys

| Rol | Passkey | Finalidad |
|---|---|---|
| Clave de desbloqueo | Una passkey con PRF: una llave de seguridad, un teléfono, iCloud Keychain, Google Password Manager, 1Password | Abre la configuración |
| Clave de aprobación | Cualquier passkey, Bitwarden incluido | Firma las aprobaciones; nunca abre la configuración |

Por defecto una passkey hace ambas cosas cuando puede desbloquear. Un miembro o la organización pueden exigir una clave de aprobación aparte. Cada miembro conserva el código de recuperación. Se recomienda una clave de aprobación aparte en otro dispositivo.

## Aprobaciones

- **Modo seguro (predeterminado).** Una pulsación por comando peligroso. Cada aprobación firma exactamente ese comando y es válida una sola vez.
- **Permitir con riesgo.** La organización lo activa (desactivado por defecto). Un miembro lo enciende durante un periodo de 15 minutos a 8 horas. En ese tiempo, los comandos peligrosos se ejecutan sin pulsación, salvo las excepciones de abajo. Un banner se muestra mientras está activo y termina cuando la configuración se bloquea.
- **No cubierto.** Los repositorios grand y el borrado de repositorios enteros preguntan también mientras Permitir con riesgo está activado, y Permitir con riesgo no cubre los comandos que propone una IA. La IA te pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar.
- **Rutinas programadas.** Las comprobaciones de seguridad, las copias de seguridad y las comprobaciones de salud aplican solo los tipos de corrección que un administrador aprobó de antemano, en las máquinas y los repositorios aprobados. Todo lo demás espera a una persona.

## Qué comandos piden una passkey

En la consola web, estos comandos piden una passkey. Todos los demás se ejecutan sin ella. Una vista previa (`--dry-run`, o un comando que solo muestra una vista previa hasta que se indica `--apply`) no cambia nada y no necesita passkey.

| Área | Comandos |
|---|---|
| Repositorios | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Copias de seguridad | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Máquinas | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clústeres y datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Configuración y bóveda | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Otros | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Algunos comandos la piden solo en ciertos casos:

- **En un repositorio original, no en una copia:** `repo merge` y `repo pull`.
- **Con una opción que compra una máquina:** `repo push --provision` y `repo migrate --provision`.
- **Con una opción que descarta datos:** `ops up --discard-snapshots` y `ops up --discard-disks`.
- **Con una opción que permite a un comando de máquina hacer más:** `machine repair --with-backup`, `machine repair --window-override` y `machine restart-services --include-docker`.
- **Con una contraseña para el primer inicio de sesión en una máquina:** `machine add --password`.

La lista dice cómo se confirma un comando, y no que todos los comandos puedan ejecutarse en la consola web.

### rdc en una terminal

Una organización puede hacer que `rdc` pida una passkey también en una terminal. La opción es **Pedir una llave de acceso en la terminal**, en la página Seguridad de la organización. Las organizaciones creadas desde la versión 5.0.0 empiezan con ella activada, y las anteriores empiezan con ella desactivada. Un propietario o administrador la activa después de confirmar su identidad, y la desactiva con una passkey.

Mientras la opción está activada:

- `rdc` pide la passkey en los mismos comandos que la consola web, y también cuando un comando muestra un secreto (`--reveal`) o vincula una configuración con un secreto de máquina (`vault enable --machine-secret`).
- `rdc` muestra un enlace y un código de coincidencia. Abre el enlace en un navegador o en un teléfono, compara el código y confirma con una passkey. Entonces el comando continúa.
- Solo pide la passkey una configuración que viene de la bóveda. Una configuración que es solo un archivo en un ordenador nunca la pide.
- Un script, una programación y un ordenador vinculado con un secreto de máquina no pueden ejecutar estos comandos, porque no hay nadie que responda. `rdc` se detiene al instante con un error. La única forma de que puedan hacerlo es desactivar la opción para toda la organización.
- Una persona sin passkey recibe un error al instante. Añade una passkey en la página Bóveda y vuelve a ejecutar el comando. Quien sea el único propietario de la organización y no tenga passkey hace primero lo mismo, también para desactivar la opción.

La opción protege contra errores. No detiene a alguien que tiene un dispositivo robado: `rdc` anterior a la versión 5.0.0 no pregunta, y un rdc modificado puede omitir la pregunta. Protege los dispositivos con cifrado de disco y bloqueo de pantalla, y elimina de inmediato un dispositivo perdido.

## Cambio de clave

Cambiar la clave de la organización tiene cuatro efectos:

1. Cada miembro actual cuyo código comparó el administrador recibe la nueva clave.
2. Todas las configuraciones y su historial se vuelven a cifrar con la clave nueva.
3. Se sustituye el secreto propio del servidor.
4. Los miembros eliminados no reciben nada.

Se comparan dos códigos por teléfono o en persona: el administrador escribe el código de cada miembro, y cada miembro escribe el código de la bóveda antes de que se use la nueva clave. El servidor no muestra ninguno de los dos. Una organización puede, en su lugar, volver a invitar a todos los miembros tras un cambio de clave.

## Qué se puede recuperar

![Vías de desbloqueo y recuperación](/img/security-unlock-recovery.svg)

| Situación | Recuperación |
|---|---|
| Clave de desbloqueo perdida, con una clave de aprobación aparte a mano | Desbloquea con el kit de recuperación, elimina la clave perdida con la clave de aprobación y añade después una clave de desbloqueo nueva |
| Clave de desbloqueo perdida, sin clave de aprobación | Desbloquea con el kit de recuperación y declara perdida la clave en la página **Ranuras de clave**. Se puede eliminar al cabo de 3 a 7 días; después añade una clave de desbloqueo nueva |
| Kit perdido | Vuelve a generarlo con una clave de desbloqueo operativa; la copia impresa antigua deja de funcionar |
| Todo perdido | Un propietario o administrador vuelve a añadir al miembro |
| El último titular de claves lo pierde todo | Irrecuperable, por lo que se piden el kit de recuperación y un segundo titular de claves |
| Miembro eliminado | Sus claves y tokens desaparecen al instante |

El servidor rechaza eliminar una clave de desbloqueo, quitar a un miembro o aceptar que un miembro se vaya cuando eso dejaría menos de dos titulares de claves y ningún código de recuperación.

## Relacionado

- [Modelo de seguridad](/es/docs/security-model)
- [Avisos de seguridad](/es/docs/security-advisories#approvals)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
