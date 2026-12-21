---
title: Cadena de licencias y delegación
description: "Cómo Rediacc hace que la emisión de licencias sea a prueba de manipulación, y cómo funciona la firma delegada en los despliegues on-premise."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: es
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Cadena de licencias y delegación

Cada licencia que emite un servidor de cuentas se anota en un libro de solo anexado, y cada entrada se enlaza criptográficamente con la anterior. La manipulación, las repeticiones y el uso compartido de licencias se pueden detectar en la propia máquina. Los despliegues on-premise lo amplían con un certificado de delegación, que permite a un servidor local firmar licencias dentro de los límites de una suscripción.

## De qué protege la cadena

- **Entradas omitidas o reordenadas.** Los números de secuencia son monótonos por suscripción.
- **Historial modificado.** Cada entrada se vincula a todas las anteriores, así que cambiar una licencia pasada invalida todas las siguientes.
- **Retroceso del servidor.** El agente de Rediacc de cada servidor recuerda la secuencia más alta que ha visto para cada repositorio, de modo que un servidor que retrocede en el tiempo es rechazado.

Una máquina rechaza una licencia que falle cualquiera de estas comprobaciones e informa del motivo. Se acepta volver a validar la licencia ya instalada, de modo que los repositorios arrancan con normalidad siempre.

## Qué comprueba una máquina

| Comprobación | Un fallo significa |
|---|---|
| La firma es válida | La licencia se falsificó o se alteró |
| La secuencia no es inferior a la última vista | El servidor hizo retroceder la cadena |
| Una secuencia repetida lleva el mismo hash de cadena | Una cadena bifurcada reutilizó un número |
| El hash de cadena coincide con el contenido de la licencia | Se modificó una entrada de la cadena |

Solo las operaciones que validan al nivel completo leen o avanzan el estado de cadena registrado. Iniciar un repositorio nunca lo mueve. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations).

## Cómo se emite y se renueva una licencia

La estación de trabajo solicita una licencia con la sesión iniciada, y el servidor la firma con el siguiente número de secuencia. La renovación se ejecuta desde la máquina, que no tiene credenciales de cuenta: la propia licencia instalada es la prueba del derecho. Una renovación mantiene la identidad del repositorio y obtiene nuevas ventanas de validez. En un plan de pago nunca falla por superar el límite de máquinas, mientras que una emisión nueva sí. En un plan ofrecido sin coste, una renovación por encima del límite se rechaza, salvo durante los 30 días posteriores al fin de un plan de pago. Consulta [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal).

Una renovación puede rechazarse con uno de estos códigos. Un rechazo deja intacta la licencia instalada.

| Código | Significado |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | La firma o el hash de cadena no coincide con el registro del servidor |
| `INVALID_LICENSE_PAYLOAD` | La licencia está mal formada |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | El certificado de delegación adjunto falló, caducó o se revocó |
| `LICENSE_IDENTITY_MISMATCH` | La máquina no es la licenciada y ha pasado la gracia de 40 días |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | La suscripción necesita atención |
| `RENEWAL_OVER_MACHINE_LIMIT` | En un plan ofrecido sin coste, la renovación superaría el límite de máquinas y ya han pasado los 30 días posteriores al fin de un plan de pago |
| `REPO_GUID_OWNERSHIP_CONFLICT` | El repositorio pertenece a otra suscripción |
| `LICENSE_RENEWAL_FAILED` | Cualquier otro fallo |

## Delegación para on-premise

Un servidor on-premise firma licencias con su propia clave, autorizada por un certificado de delegación del servidor de cuentas de origen. El agente de Rediacc verifica ambos niveles: el certificado frente a Rediacc, y después la licencia frente al certificado. El servidor on-premise no puede firmar fuera de los límites de su plan, no puede superar las emisiones totales del certificado y no puede seguir firmando una vez pasada su validez. Cada suscripción tiene un certificado activo, y los clientes lo gestionan en el portal, en **/account/delegation-certs**.

La validez, los valores predeterminados por plan, la exigencia de un solo certificado activo y el flujo del portal están en [Certificados de delegación](/es/docs/license-chain-delegation). La renovación sin conexión, la detección de bifurcaciones y las auditorías están en [Renovación y auditoría sin conexión](/es/docs/license-chain-air-gapped).

## Relacionado

- [Certificados de delegación](/es/docs/license-chain-delegation)
- [Renovación y auditoría sin conexión](/es/docs/license-chain-air-gapped)
- [Instalación on-premise](/es/docs/on-premise)
- [Suscripción y licencias](/es/docs/subscription-licensing)
- [Canales de versiones](/es/docs/release-channels)
