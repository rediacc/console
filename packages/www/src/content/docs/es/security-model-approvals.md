---
title: "Modelo de seguridad: aprobaciones, cambio de clave y recuperación"
description: "Los roles de las passkeys, cómo se aprueban los comandos peligrosos, qué ocurre cuando cambia la clave de la organización y qué se puede recuperar."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: es
sourceHash: "96b3df9a9269fc57"
sourceCommit: "bb7011f71a5759fd627296e13f316a393f0b2659"
---

# Modelo de seguridad: aprobaciones, cambio de clave y recuperación

Esta página cubre las passkeys que desbloquean y aprueban, los modos de aprobación de los comandos peligrosos, el cambio de clave y la recuperación. El modelo más amplio está en [Modelo de seguridad](/es/docs/security-model).

## Roles de las passkeys

| Rol | Passkey | Finalidad |
|---|---|---|
| Clave de desbloqueo | Una passkey con PRF: una llave de seguridad, un teléfono, iCloud Keychain, Google Password Manager, 1Password | Abre la configuración |
| Clave de aprobación | Cualquier passkey, Bitwarden incluido | Firma las aprobaciones; nunca abre la configuración |

Por defecto una passkey hace ambas cosas cuando puede desbloquear. Un miembro o la organización pueden exigir una clave de aprobación aparte. Cada miembro conserva el código de recuperación y una segunda clave de desbloqueo.

## Aprobaciones

- **Modo seguro (predeterminado).** Una pulsación por comando peligroso. Cada aprobación firma exactamente ese comando y es válida una sola vez.
- **Permitir con riesgo.** La organización lo activa (desactivado por defecto). Un miembro lo enciende durante un periodo de 15 minutos a 8 horas, un banner se muestra mientras está activo y termina cuando la configuración se bloquea.
- **No cubierto.** Los repositorios grand y el borrado de repositorios enteros preguntan también mientras Permitir con riesgo está activado, y Permitir con riesgo no cubre los comandos que propone una IA. La IA te pregunta antes de algunos pasos, y otros pasos pueden ejecutarse sin preguntar.
- **Rutinas programadas.** Las comprobaciones de seguridad, las copias de seguridad y las comprobaciones de salud aplican solo los tipos de corrección que un administrador aprobó de antemano, en las máquinas y los repositorios aprobados. Todo lo demás espera a una persona.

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
| Dispositivo perdido | Desbloquea con la segunda clave de desbloqueo y después añade un sustituto |
| Claves de desbloqueo perdidas | Desbloquea con el kit de recuperación y después registra una clave de desbloqueo nueva |
| Kit perdido | Vuelve a generarlo con una clave de desbloqueo operativa; la copia impresa antigua deja de funcionar |
| Todo perdido | Un propietario o administrador vuelve a añadir al miembro |
| El último titular de claves lo pierde todo | Irrecuperable, por lo que se pide una segunda clave de desbloqueo y un segundo titular de claves |
| Miembro eliminado | Sus claves y tokens desaparecen al instante |

El servidor rechaza eliminar una clave de desbloqueo, quitar a un miembro o aceptar que un miembro se vaya cuando eso dejaría menos de dos titulares de claves y ningún código de recuperación.

## Relacionado

- [Modelo de seguridad](/es/docs/security-model)
- [Avisos de seguridad](/es/docs/security-advisories#approvals)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
