---
title: Suscripción y licencias
description: "Cómo encajan los planes, las plazas de máquina y las licencias de repositorio, y cómo comprobar y actualizar las licencias desde la CLI."
category: Guides
tags:
  - account
subcategory: account
order: 7
language: es
sourceHash: "723426e0d1bf8f34"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Suscripción y licencias

Las licencias deciden cuántas máquinas cubre una suscripción y si se puede crear, redimensionar o copiar un repositorio. Cooperan tres partes. El servidor de cuentas firma las licencias y sigue el uso. `rdc` en la estación de trabajo solicita las licencias y las instala en las máquinas por SSH. El agente de Rediacc de cada máquina valida localmente la licencia instalada, sin llamar al servidor de cuentas.

## Dos tipos de límite

- **Las licencias flotantes** cuentan las máquinas activas a la vez. Una máquina ocupa una plaza mientras crea, copia, mueve o restaura un servidor, o renueva una licencia, y durante las 5 horas siguientes; una actualización de licencia que no cambia nada no ocupa ninguna. A partir del 17 de enero de 2027, cada licencia cubre hasta 5 máquinas distintas en un mes natural (UTC); en un plan ofrecido sin coste, la cifra es de 3 por plaza de máquina. Consulta [Plazas de máquina y clústeres](/es/docs/subscription-licensing-slots).
- **Las licencias de repositorio** son archivos firmados que autorizan un repositorio en una máquina. Llevan los límites del plan y un vencimiento. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations).

Los límites de cada plan salen de una única tabla del paquete compartido, y una prueba garantiza que las celdas de licencias flotantes y equipos de la [página de precios](/es/pricing) coincidan con esa misma tabla. Cada licencia flotante activa una máquina a la vez.

| Plan | Licencias flotantes | Máquinas por licencia | Tamaño del repositorio (GB) | Configuraciones al mes | Usuarios | Repositorios | CPU por máquina | Precio mensual por licencia (USD) |
|---|---|---|---|---|---|---|---|---|
| Licencia gratuita | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Gratis |
| Gratis | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Gratis |
| Professional | De 1 a {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | De 1 a {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sin límite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} o más | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sin límite | Sin límite | Sin límite | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

El tamaño del repositorio y las configuraciones al mes de Enterprise son valores por defecto que un presupuesto de Enterprise puede ampliar.

## Cómo se licencia un comando de repositorio

1. Inicia sesión con `rdc auth login`.
2. Ejecuta un comando de repositorio como `rdc repo create` o `rdc repo up`.
3. Si falta la licencia necesaria o ha caducado, `rdc` solicita una nueva al servidor de cuentas.
4. `rdc` escribe la licencia firmada en la máquina, que la valida localmente antes de que continúe la operación.

Una primera operación con licencia que no encuentra ninguna inicia un traspaso de autorización en una terminal interactiva: la CLI imprime una URL, intenta abrir el navegador y reintenta una vez tras la aprobación. Los entornos no interactivos nunca esperan a un navegador. Necesitan en su lugar un token con ámbito:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

También sirve definir `REDIACC_TOKEN` y `REDIACC_ACCOUNT_SERVER` en el entorno. Limita el ámbito del token a las operaciones que necesita la automatización. Consulta [La CLI y el agente de servidor](/es/docs/rdc-vs-renet) para la división entre estación de trabajo y servidor.

## Prueba y plan Gratis de reserva

Los registros nuevos empiezan una prueba gratuita de 14 días en Professional o Business. Se pide una tarjeta de crédito al registrarse, y el primer cargo llega solo cuando termina la prueba, así que cancelar antes no cuesta nada. Cada cliente dispone de una prueba.

El plan Gratis (una cuenta registrada sin coste) es el suelo permanente y no se ofrece como opción al registrarse. Una cuenta llega a él cuando termina una suscripción: una prueba cancelada, un plan de pago cancelado o un pago fallido. Las cuentas creadas antes del modelo de pruebas conservan su acceso al plan Gratis. Los repositorios en ejecución siguen funcionando cuando termina una suscripción. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations) para saber qué se detiene y cuándo.

Las cuentas del canal Edge funcionan en el plan Gratis con los límites duplicados y no pueden comprar planes de pago. Consulta [Canales de versiones](/es/docs/release-channels).

## Comprobar y actualizar las licencias

Muestra el estado de la suscripción, o el de una máquina:

```bash
rdc plan status
rdc plan status -m <machine>
```

Actualiza la licencia de un repositorio en una máquina:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

La referencia `--repo` debe resolverse en la configuración local de `rdc`. Un repositorio que se encuentra en la máquina pero falta en la configuración se notifica como un fallo. Para los detalles de la licencia instalada, incluido el estado de la renovación, ejecuta `rdc machine status <machine> --licenses`.

## Licencias de evaluación

La pestaña Trials de los ajustes de la cuenta (**/account/eval-licenses**) lista las licencias de evaluación emitidas a la organización, normalmente por un partner de Rediacc que hace una prueba de concepto. Cada fila muestra la edición, la fecha de emisión, el vencimiento con los días restantes y el estado. **Download** guarda el archivo de licencia de una evaluación activa y queda desactivado tras el vencimiento. El vencimiento es una parada definitiva. Las alertas por correo siguen la preferencia de vencimiento de evaluaciones de [Avisos del portal y notificaciones por correo](/es/docs/portal-notifications).

## Relacionado

- [Plazas de máquina y clústeres](/es/docs/subscription-licensing-slots)
- [Qué necesita cada operación](/es/docs/subscription-licensing-operations)
- [Renovación de licencias en las máquinas](/es/docs/subscription-licensing-renewal)
- [Cadena de licencias y delegación](/es/docs/license-chain)
- [Instalación on-premise](/es/docs/on-premise)
