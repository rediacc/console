---
title: Sistemas compatibles y límites de los puntos de control
description: "Sistemas operativos compatibles y requisitos de kernel."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: es
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Sistemas compatibles y límites de los puntos de control

Las máquinas remotas deben ejecutar uno de los sistemas probados en CI que se indican abajo y un kernel **6.1 o posterior**. La configuración rechaza los kernels más antiguos con un error claro. La lista coincide con [Requisitos](/es/docs/requirements).

## Sistemas operativos compatibles

| SO | Versión mínima | Kernel predeterminado |
|---|---|---|
| Ubuntu | 24.04 LTS (recomendada) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

El kernel 6.1 incorpora mejoras de almacenamiento que importan en datastores grandes, y es necesario para el aislamiento de red que separa los repositorios. Rocky Linux 10 y RHEL 10 no son compatibles, porque su kernel de serie se distribuye sin un módulo de almacenamiento que Rediacc necesita. Oracle Linux 10 funciona porque su Unbreakable Enterprise Kernel lo incluye.

Los cinco sistemas ofrecen las funciones del kernel que Rediacc necesita, entre ellas cgroups v2. Landlock es obligatorio: Rediacc rechaza los shells y las transferencias con clave de repositorio cuando la comprobación del sandbox no informa de que esté disponible. Cuatro sistemas activan Landlock por defecto. Oracle Linux 10 necesita añadirlo a la lista `lsm=` del arranque. Consulta [Requisitos](/es/docs/requirements).

## Límites de los puntos de control y la restauración

`--checkpoint` no se acepta en esta versión. La aplicación arranca desde su disco. Lo que la opción requería hasta ahora se describe en [Reglas de migración en vivo](/es/docs/rules-of-rediacc-criu).

## Relacionado

- [Requisitos](/es/docs/requirements)
- [Límites y cuotas](/es/docs/limits)
