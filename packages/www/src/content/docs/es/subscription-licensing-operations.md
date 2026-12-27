---
title: Qué necesita cada operación
description: "Qué operaciones de repositorio necesitan una licencia válida, qué sigue funcionando cuando termina una suscripción y cómo se recuperan los fallos de licencia."
category: Guides
tags:
  - account
subcategory: account
order: 7.2
language: es
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Qué necesita cada operación

Una licencia de repositorio vincula un repositorio a una máquina y a una suscripción. Las operaciones se comprueban en uno de cuatro niveles, y el nivel decide qué detiene una licencia caducada o una suscripción vencida.

| Nivel | Operaciones | Se comprueba la caducidad |
|---|---|---|
| Aprovisionamiento | `repo create`, `repo fork`, `repo commit` | Sí, y primero se emite una licencia |
| Completo | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, copias de seguridad programadas | Sí |
| Operación | `repo up`, `repo up --all`, `repo exec`, inicio automático al reiniciar | No |
| Ninguno | `repo down`, `repo delete`, listados y comandos de solo lectura | No hace falta licencia |

Las firmas, la vinculación a la máquina y la vinculación al repositorio se aplican en todos los niveles. Solo se relajan las ventanas de tiempo en el nivel de operación, así que una licencia caducada nunca puede impedir que un repositorio se ejecute o se apague.

Una máquina por encima del límite del plan no admite trabajo nuevo; lo que se ejecuta continúa. Consulta [Máquinas y clústeres](/es/docs/subscription-licensing-slots).

## Después de que termine una suscripción

Los repositorios en ejecución siguen funcionando. A todo lo demás se aplican dos reglas:

- **Las operaciones que necesitan el servidor de cuentas** se detienen al instante, porque el servidor se niega a firmar: `create`, `fork` y cualquier actualización o renovación.
- **Las operaciones que solo necesitan una licencia válida instalada** continúan hasta que caduca definitivamente: `resize`, `expand` y la transferencia de copias de seguridad. La licencia de un repositorio caduca definitivamente 60 días después de la fecha de fin de la suscripción. La licencia de un fork dura como máximo 7 días, así que las máquinas con muchos forks dependen de la [autorrenovación](/es/docs/subscription-licensing-renewal).

Por tanto, una suscripción vencida detiene de inmediato el crecimiento de la flota, y el crecimiento de los repositorios existentes pasados 60 días.

## Máquinas sin conexión

La validación ocurre en la máquina, así que los comandos en ejecución no necesitan conexión con el servidor de cuentas. La verificación de firmas no se puede desactivar. Una licencia caducada debe sustituirse antes de `resize` o `expand`, desde la estación de trabajo o porque la máquina se renueve a sí misma.

## Mover una VM

El ID de una máquina se deriva de identificadores de hardware y cambia cuando un proveedor migra una VM. Una licencia se acepta durante 40 días desde el día en que se emitió, también cuando el ID de máquina ya no coincide. Una actualización dentro de ese plazo la vincula al ID nuevo. En un plan ofrecido sin coste a una organización que nunca ha pagado, ese margen es de 72 horas. Dentro de ese plazo los repositorios siguen funcionando sin ningún paso manual, y después de la actualización la máquina movida cuenta como la misma máquina en el [número de máquinas](/es/docs/subscription-licensing-slots). Comprueba con `rdc machine status <machine> --system --licenses`.

## Recuperación de fallos

| Resultado | Comportamiento |
|---|---|
| `missing` | `rdc` autoriza si hace falta, actualiza las licencias y reintenta una vez. Es normal en el primer uso dentro de un datastore recién bifurcado |
| `expired` | `rdc` actualiza las licencias y reintenta una vez |
| `machine_mismatch` | Falla; vuelve a emitir desde la máquina actual |
| `repository_mismatch` | Falla; actualiza las licencias explícitamente con `rdc plan refresh` |
| `identity_mismatch` | Falla; el repositorio no coincide con la licencia instalada, por ejemplo un archivo copiado de otro datastore |
| `invalid_signature`, `sequence_regression` | Falla como un problema de integridad |
| `cert_expired` | Fallan todas las operaciones de los niveles Aprovisionamiento y Completo, mientras que `repo up` y el inicio automático siguen funcionando. Renueva el certificado de delegación |
| `cert_invalid` | Falla; vuelve a emitir el certificado tras corregir el límite infringido |

Los casos que fallan no consumen llamadas de actualización ni de emisión de la cuenta.

## Relacionado

- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Repositorios](/es/docs/repositories)
