---
title: Renovación de licencias en las máquinas
description: "Cómo renuevan las máquinas sus propias licencias para las copias de seguridad desatendidas, y cómo leer una copia bloqueada."
category: Guides
tags:
  - account
subcategory: account
order: 7.3
language: es
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Renovación de licencias en las máquinas

Las copias de seguridad programadas se ejecutan sin supervisión y necesitan una licencia que no haya caducado. La licencia de un fork dura como máximo 7 días, y las máquinas no tienen credenciales de cuenta. La autorrenovación cierra esa brecha: una máquina se renueva a partir de su propia licencia instalada, sin token y sin inicio de sesión.

## Cómo funciona la renovación

Cada licencia registra la dirección del servidor de cuentas que la firmó. La máquina presenta su licencia instalada a ese servidor, que verifica su propia firma y devuelve una licencia nueva con una validez renovada. La máquina la instala y la vuelve a validar. Una máquina que atiende a dos servidores de cuentas renueva con cada uno. La renovación también vuelve a vincular la licencia a la máquina tras una migración de VM.

Cada copia de seguridad programada intenta antes una renovación. El intento es de mejor esfuerzo, así que un rechazo, un problema de red o un agente de Rediacc más antiguo nunca impiden la propia copia. Las licencias también se pueden actualizar a mano desde la estación de trabajo:

```bash
rdc plan refresh -m <machine>
```

Con la sesión iniciada, el comando vuelve a obtener de la cuenta las licencias de la máquina. Sin iniciar sesión, la máquina renueva sus propias licencias pendientes de renovación, como antes de una copia de seguridad.

Un repositorio con la licencia caducada no bloquea a los demás de la misma máquina.

## Por qué se rechaza una renovación

| Causa | Solución |
|---|---|
| La suscripción venció, está suspendida o ha pasado su periodo de gracia | Facturación. La renovación se reanuda cuando la suscripción está activa |
| El certificado de delegación ha caducado o se ha revocado | Renueva el certificado en el servidor on-premise |
| La máquina ya no coincide y ha pasado la gracia de 40 días | Vuelve a emitir desde la máquina actual |

Una renovación nunca se rechaza por el número de máquinas ni porque una máquina se haya quitado.

Una renovación rechazada deja intacta la licencia instalada, y la máquina sigue funcionando con ella hasta que caduca definitivamente.

## Leer una copia bloqueada

Cuando las licencias rechazan una copia de seguridad, la máquina lo registra. Compruébalo con:

```bash
rdc machine status <machine> --licenses
```

La columna `backups` indica `BLOCKED` con el motivo, y el mismo texto se imprime bajo la tabla como un error. La columna `renewed` muestra el resultado de la última renovación desatendida, incluido el código de rechazo del servidor, que distingue un problema de facturación de uno de certificado. Una renovación correcta o una copia que supera su comprobación borra la marca. No hace falta confirmar nada.

## Relacionado

- [Qué necesita cada operación](/es/docs/subscription-licensing-operations)
- [Máquinas y clústeres](/es/docs/subscription-licensing-slots)
- [Cadena de licencias y delegación](/es/docs/license-chain)
