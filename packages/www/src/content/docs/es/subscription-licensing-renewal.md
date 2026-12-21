---
title: Renovación de licencias en las máquinas
description: "Cómo renuevan las máquinas sus propias licencias para las copias de seguridad desatendidas, y cómo leer una copia bloqueada."
category: Guides
tags:
  - account
subcategory: account
order: 7.3
language: es
sourceHash: "d06447a562a9bdfe"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Renovación de licencias en las máquinas

Las copias de seguridad programadas se ejecutan sin supervisión y necesitan una licencia que no haya caducado. La licencia de un fork dura como máximo 7 días, y las máquinas no tienen credenciales de cuenta. La autorrenovación cierra esa brecha: una máquina se renueva a partir de su propia licencia instalada, sin token y sin inicio de sesión.

## Cómo funciona la renovación

Cada licencia registra la dirección del servidor de cuentas que la firmó. La máquina presenta su licencia instalada a ese servidor, que verifica su propia firma y devuelve una licencia nueva con una validez renovada. La máquina la instala y la vuelve a validar. Una máquina que atiende a dos servidores de cuentas renueva con cada uno. La renovación también vuelve a vincular la licencia a la máquina tras una migración de VM.

Cada copia de seguridad programada intenta antes una renovación. El intento es de mejor esfuerzo, así que un rechazo, un problema de red o un agente de Rediacc más antiguo nunca impiden la propia copia. La renovación también se puede ejecutar a mano en la máquina:

```bash
sudo renet license renew
```

Un repositorio con la licencia caducada no bloquea a los demás de la misma máquina.

## Por qué se rechaza una renovación

| Causa | Solución |
|---|---|
| La suscripción venció, está suspendida o ha pasado su periodo de gracia | Facturación. La renovación se reanuda cuando la suscripción está activa |
| El certificado de delegación ha caducado o se ha revocado | Renueva el certificado en el servidor on-premise |
| La máquina ya no coincide y ha pasado la gracia de 40 días | Vuelve a emitir desde la máquina actual |
| En un plan ofrecido sin coste, la renovación dejaría a la organización por encima de su límite de máquinas, y ya han pasado los 30 días posteriores al fin de su plan de pago (`RENEWAL_OVER_MACHINE_LIMIT`) | Quita una máquina que ya no uses, espera a que una plaza inactiva se libere 5 horas después de su última actividad o elige un plan de pago. En un plan de pago esta renovación nunca se rechaza |

Una renovación rechazada deja intacta la licencia instalada, y la máquina sigue funcionando con ella hasta que caduca definitivamente.

## Leer una copia bloqueada

Cuando las licencias rechazan una copia de seguridad, la máquina lo registra. Compruébalo con:

```bash
rdc machine status <machine> --licenses
```

La columna `backups` indica `BLOCKED` con el motivo, y el mismo texto se imprime bajo la tabla como un error. La columna `renewed` muestra el resultado de la última renovación desatendida, incluido el código de rechazo del servidor, que distingue un problema de facturación de uno de certificado. Una renovación correcta o una copia que supera su comprobación borra la marca. No hace falta confirmar nada.

## Relacionado

- [Qué necesita cada operación](/es/docs/subscription-licensing-operations)
- [Plazas de máquina y clústeres](/es/docs/subscription-licensing-slots)
- [Cadena de licencias y delegación](/es/docs/license-chain)
