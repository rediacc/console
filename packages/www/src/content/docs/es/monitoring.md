---
title: Monitorización
description: "Comprueba la salud de las máquinas, de los repositorios, los contenedores, los servicios y el almacenamiento, y ejecuta diagnósticos desde la CLI."
category: Guides
tags:
  - operations
subcategory: operations
order: 9
language: es
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Monitorización

La CLI informa de la salud de una máquina, sus repositorios, contenedores y servicios, y del entorno local. Todas las comprobaciones son de solo lectura y devuelven un código de salida, así que los mismos comandos sirven a mano y en CI.

## Salud de la máquina

```bash
rdc machine health server-1
```

El informe cubre los recursos del sistema, los contenedores, los servicios de systemd, la salud de los discos, los montajes y el uso de los repositorios, las copias de seguridad, las licencias, los procesos desactualizados del agente de Rediacc, la salud de los repositorios y los certificados del proxy. Cada hallazgo tiene un código, una gravedad (`info`, `warning`, `error` o `critical`), un sujeto y un detalle. Los hallazgos con una corrección segura llevan además un `fix`.

| Código de salida | Significado |
|---|---|
| `0` | Ningún hallazgo |
| `1` | Advertencia |
| `2` | Error |
| `3` | Crítico: un disco que falla, o un contenedor o servicio en un bucle de reinicios |

Añade `--output json` para el informe completo, con `findings` y una entrada `repo_health` por repositorio.

Los certificados a menos de 21 días de caducar generan `cert.expiry.near` (una advertencia, y un error con menos de 7 días). El proxy renueva con 30 días de antelación, así que una alerta significa que la renovación lleva días fallando. `acme.challenge.cname-shared` señala registros DNS que hacen colisionar las renovaciones. Ambos se corrigen con la [reparación](/es/docs/monitoring-repair).

## Salud del repositorio

Un Rediaccfile puede definir una función `health()`: la salida `0` es correcta, `1` una advertencia y `2` un error ([Servicios](/es/docs/services)).

```bash
rdc repo health my-app@server-1
```

Un repositorio sin comprobación `health()` imprime **no check** y termina con `0`; nunca se notifica como sano. Una comprobación que agota el tiempo, se mata o no puede llegar a la máquina es un error. `rdc machine health` ejecuta la comprobación de todos los repositorios montados e incorpora el peor nivel a su propio código de salida.

## Contenedores, servicios y repositorios

`rdc machine status` admite una opción por vista. Cada vista acepta `--output json`.

| Comando | Muestra |
|---|---|
| `rdc machine status server-1` | Host, memoria, disco, datastore y resumen por repositorio |
| `rdc machine status server-1 --containers` | Estado de los contenedores, salud, CPU, memoria y repositorio propietario |
| `rdc machine status server-1 --services` | Unidades de systemd, estado y número de reinicios |
| `rdc machine status server-1 --repositories` | Tamaño, estado de montaje, daemon de Docker, contenedores y uso de disco |

`--health-check` añade comprobaciones activas de los contenedores. `--stability-check` señala las unidades fallidas y las que tienen más de 3 reinicios. `--search <text>` filtra los repositorios por nombre o ruta de montaje.

## Salud del almacenamiento

`rdc machine status server-1 --storage-health` informa de la cuota, la asignación, los datos únicos y compartidos y el espacio recuperable por repositorio, además de un resumen del pool. Consulta [Salud del almacenamiento y scrub](/es/docs/monitoring-storage).

## Reparación

`rdc machine repair` aplica las correcciones seguras de los hallazgos de salud y vuelve a comprobar. Las clases, las ventanas de mantenimiento, la reparación de repositorios y el ancla ACME están en [Reparación](/es/docs/monitoring-repair).

## Diagnóstico

```bash
rdc doctor
```

`rdc doctor` comprueba la CLI, Node.js, el agente de Rediacc, Docker, la configuración activa, la clave SSH y la compatibilidad con máquinas virtuales locales. Cada comprobación informa de OK, Warning o Error, y el código de salida es `0`, `1` o `2` en consecuencia. Ejecútalo primero cuando algo falle.

## Disponibilidad de los servicios durante los despliegues

Durante `repo up`, los servicios que Docker informa como sanos se dan por buenos de inmediato. Los demás servicios HTTP se sondean por TCP durante un máximo de 15 segundos. Un [health check de Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) en los servicios de arranque lento da a los despliegues una señal clara de que están listos.

## Relacionado

- [Monitorización: reparación](/es/docs/monitoring-repair)
- [Monitorización: salud del almacenamiento y scrub](/es/docs/monitoring-storage)
- [Solución de problemas](/es/docs/troubleshooting)
- [Servicios](/es/docs/services)
- [Integración con SIEM](/es/docs/siem-integration)
