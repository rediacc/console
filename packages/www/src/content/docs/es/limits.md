---
title: Límites y cuotas
description: "Referencia de los límites, máximos y cuotas que se aplican a los repositorios, los servicios, la red y el almacenamiento de Rediacc."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: es
sourceHash: "086b080b3a432228"
sourceCommit: "1afcd90e5ab6624bd345bced25349c622c47c5e9"
---

# Límites y cuotas

Esta página reúne los límites que condicionan un despliegue. Tres son estrictos y no cambian con el hardware: 61 servicios por repositorio, un kernel Linux 6.1 como mínimo y el tope de certificados por dominio de Let's Encrypt. Todo lo demás es flexible y crece con la máquina. Las cifras que dependen del plan (tamaño de repositorio, usuarios, repositorios, almacenamiento de copias alojado) están en la [página de precios](/es/pricing).

## Servicios por repositorio

Un repositorio ejecuta hasta **61 servicios** a la vez. Cada servicio recibe su propia dirección IP privada, y el bloque de direcciones de un repositorio tiene 61 plazas. Llegar al tope suele indicar un problema de arquitectura: mueve los sidecars y los agentes de supervisión a un repositorio aparte, o reduce el número de procesos independientes.

## Repositorios y forks

No hay un tope estricto de repositorios por máquina. Deciden el disco, la RAM y la CPU:

| Recurso | Efecto |
|---|---|
| Disco | Cada repositorio se cifra y se guarda en el pool del datastore, y todos los repositorios deben caber en él |
| RAM | Cada repositorio en ejecución inicia su propio daemon de Docker y sus contenedores |
| CPU | Las operaciones paralelas de arranque, copia de seguridad y fork añaden carga temporal |

Las máquinas con 32 GB de RAM y 500 GB de almacenamiento suelen ejecutar 100 repositorios o más. Los forks tampoco tienen límite. Un fork comparte con su origen los datos sin cambios, tiene sus propias direcciones y su propio daemon de Docker, y solo usa disco para los datos escritos después de crearlo.

## Datastore y tamaño del repositorio

El datastore es un pool de tamaño fijo que se crea al configurar la máquina. Nunca crece por sí solo.

- El mínimo recomendado es de 50 GB, y el máximo es el disco.
- [Amplía el pool](/es/docs/setup-datastore#grow-a-datastore) a mano. El de la configuración de la máquina crece mientras está en uso; uno local adicional, cuando no está en uso.
- El pool necesita **un kernel Linux 6.1 o posterior**.

Cada repositorio tiene un tamaño máximo fijado al crearlo, 10 GB por defecto. Cámbialo a mano con `rdc repo resize`, o define una [política de tamaño automática](/es/docs/repositories-storage#automatic-size-policy) para que la máquina lo amplíe en línea hasta un tope explícito. Solo crecen automáticamente los repositorios, nunca el pool. Las imágenes dispersas ocupan solo lo escrito, y [`repo trim`](/es/docs/repositories-storage#reclaim-space-with-trim) devuelve el espacio liberado al pool. Las cuotas pueden sumar más que el pool, así que vigila el [informe de salud del almacenamiento](/es/docs/monitoring#storage-health).

## CLI

| Límite | Valor |
|---|---|
| Comandos `rdc` simultáneos por máquina | Ilimitados; cada uno abre su propia conexión SSH |
| Arranques de repositorios en paralelo (`repo up --all`) | 3 por defecto, se ajusta con `--concurrency` |
| Duración de la sesión de `rdc` | Sin tiempo límite |

## Relacionado

- [Puertos, rutas y certificados](/es/docs/limits-networking)
- [Límites y cuota de las copias de seguridad](/es/docs/limits-backups)
- [Sistemas compatibles y límites de los puntos de control](/es/docs/limits-platform)
- [Requisitos](/es/docs/requirements)
