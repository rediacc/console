---
title: Sistemas compatibles y límites de los puntos de control
description: Sistemas operativos compatibles, requisitos de kernel y las restricciones de los puntos de control y la restauración.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: es
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Sistemas compatibles y límites de los puntos de control

Las máquinas remotas deben ejecutar uno de los sistemas probados en CI que se indican abajo y un kernel **6.1 o posterior**. La configuración rechaza los kernels más antiguos con un error claro. La lista coincide con [Requisitos](/es/docs/requirements).

## Sistemas operativos compatibles

| SO | Versión mínima | Kernel predeterminado |
|---|---|---|
| Ubuntu | 24.04 LTS (recomendada) | 6.8 |
| Debian | 13 (Trixie); 12 también funciona | 6.12 (6.1 en Debian 12) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

El kernel 6.1 incorpora mejoras de almacenamiento que importan en datastores grandes, y es necesario para el aislamiento de red que separa los repositorios. Rocky Linux 10 y RHEL 10 no son compatibles, porque su kernel de serie se distribuye sin un módulo de almacenamiento que Rediacc necesita. Oracle Linux 10 funciona porque su Unbreakable Enterprise Kernel lo incluye.

Los cinco sistemas ofrecen las funciones del kernel que Rediacc necesita, entre ellas cgroups v2. Landlock es obligatorio: Rediacc rechaza los shells y las transferencias con clave de repositorio cuando la comprobación del sandbox no informa de que esté disponible. Cuatro sistemas activan Landlock por defecto. Oracle Linux 10 necesita añadirlo a la lista `lsm=` del arranque. Consulta [Requisitos](/es/docs/requirements).

## Límites de los puntos de control y la restauración

La migración en vivo con CRIU tiene estas restricciones:

- **Opcional.** Solo se aplican puntos de control a los contenedores con la etiqueta `rediacc.checkpoint=true`. Las bases de datos y los servicios sin estado arrancan de cero al restaurar.
- **Kernel.** Linux 6.1 o posterior en ambas máquinas.
- **Red del host.** Los contenedores con configuraciones de red personalizadas no admiten puntos de control.
- **Memoria.** El punto de control ocupa tanto como la memoria residente del proceso. Un proceso que guarda 4 GB en caché produce un punto de control de 4 GB.
- **Conexiones TCP.** Las conexiones activas no se conservan. El proceso restaurado ve sockets cerrados y debe volver a conectarse.
- **Fork en vivo en la misma máquina.** `rdc repo fork <name> --tag <tag> --checkpoint` seguido de `rdc repo up` funciona mientras el original sigue en marcha. Los procesos restaurados se redirigen de las direcciones del original a las del propio fork, y la primera reutilización de una conexión TCP restaurada sigue fallando.

## Relacionado

- [Requisitos](/es/docs/requirements)
- [Límites y cuotas](/es/docs/limits)
