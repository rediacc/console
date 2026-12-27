---
title: Reglas de Rediacc
description: "Las convenciones que debe seguir una aplicación para ejecutarse en un repositorio de Rediacc: Rediaccfile, compose, despliegue y errores habituales."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: es
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Reglas de Rediacc

Cada repositorio se ejecuta en un entorno aislado con su propio daemon de Docker, un volumen cifrado y un rango de direcciones dedicado. Una aplicación que siga las reglas de esta página funciona allí sin cambios. La red, el almacenamiento, la migración en vivo y la seguridad tienen sus propias páginas.

## Rediaccfile

- Cada repositorio necesita un `Rediaccfile`, un script de bash con funciones del ciclo de vida.
- `up()` inicia los servicios y `down()` los detiene. `info()` es opcional e informa del estado.
- El archivo se carga con `source`, así que puede usar variables de shell además de variables de entorno.

| Variable | Descripción |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Raíz del repositorio montado |
| `REDIACC_NETWORK_ID` | Identificador del entorno aislado del repositorio |
| `REDIACC_REPOSITORY` | GUID del repositorio |
| `{SVCNAME}_IP` | Dirección de un servicio, con el nombre del servicio en mayúsculas |

Ejemplo mínimo:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Usa `renet compose`, nunca `docker compose`.** Es el comando del agente de Rediacc en la máquina y aplica el aislamiento de red, la red del host, las direcciones por servicio y las etiquetas de servicio.
- **No definas `network_mode`.** La red del host se impone en todos los servicios.
- **No definas las etiquetas que inyecta `renet compose`**, como `rediacc.service_ip`. Las etiquetas que se definen a mano figuran en [Etiquetas de enrutamiento](/es/docs/networking-labels).
- **Las asignaciones `ports:` se ignoran.** Añade `rediacc.service_port` para una ruta HTTP (un servicio sin ella no obtiene ninguna), y `rediacc.tcp_ports` o `rediacc.udp_ports` para reenviar otros puertos.
- **No inicies servicios con un simple `docker run`.** Un contenedor así se elimina cuando la máquina se reinicia o el repositorio se detiene, junto con todo lo que escribió fuera de un volumen. Los servicios de Compose que inicia `up()` se vuelven a crear en el siguiente arranque.
- **Las políticas de reinicio son seguras.** Se gestionan automáticamente, y los contenedores detenidos se recuperan.
- **Los ajustes peligrosos se rechazan.** `privileged: true`, `pid: host`, `ipc: host` y los montajes bind del host sobre rutas del sistema fallan, en compose y en la API de Docker.

Dentro de cada contenedor, `SERVICE_IP` contiene su propia dirección y `REDIACC_NETWORK_ID` el identificador del entorno del repositorio.

## Despliegue

| Comando | Efecto |
|---------|--------|
| `rdc repo up` | Monta el volumen cuando hace falta y después ejecuta `up()` |
| `rdc repo down` | Ejecuta `down()`; `--unmount` también detiene el Docker de la app y bloquea el volumen |
| `rdc repo fork` | Crea una copia aislada con su propio GUID y su propio entorno, lista en segundos con cualquier tamaño porque comparte con el original los datos sin cambios |
| `rdc repo promote <fork>` | Sustituye los datos del original por los del fork, conservando su identidad; los datos antiguos quedan como un fork de respaldo, y `promote` sobre él lo revierte |

Tras un despliegue, `repo up` y `repo fork --up` imprimen el patrón de URL de cada servicio etiquetado con `rediacc.service_port`. Las rutas se activan unos segundos después. Una advertencia "Proxy is not running" en entornos de desarrollo es solo informativa.

Promover un fork probado es la vía segura de actualización: haz un fork, actualiza el fork, verifica y después promueve.

## Errores habituales

| Error | En su lugar |
|---------|---------|
| `docker compose` en el Rediaccfile | `renet compose` |
| `privileged: true` | No es necesario. Un servicio pide capacidades una a una con una [etiqueta o `cap_add`](/es/docs/services-privileges#capability-labels) |
| IP en bruto en la configuración guardada | Nombres de servicio, que se resuelven correctamente en todos los forks |
| `rdc term connect -c` para rodear un comando que falla | Informa del fallo con `rdc feedback report` |
| Restos tras un borrado heredado | `rdc machine prune <machine>` |

## Relacionado

- [Reglas de red](/es/docs/rules-of-rediacc-networking) para direcciones, rutas y almacenamiento
- [Reglas de migración en vivo](/es/docs/rules-of-rediacc-criu) para el punto de control y la restauración
- [Reglas de seguridad](/es/docs/rules-of-rediacc-security) para el cifrado, el sandbox y las políticas del host
- [Servicios](/es/docs/services)
- [Guía de migración](/es/docs/migration)
