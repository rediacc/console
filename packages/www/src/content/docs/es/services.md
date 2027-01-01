---
title: Servicios
description: "Despliega y gestiona servicios en contenedores con un Rediaccfile: inicio, parada, operaciones masivas y las reglas de compose que siguen todos los servicios."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: es
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Servicios

Los servicios son los contenedores que ejecuta un repositorio. Un **Rediaccfile**, un script de Bash dentro del repositorio, define cómo se inician y se detienen, y `renet compose`, el comando del agente de Rediacc en la máquina, los ejecuta en el propio daemon de Docker del repositorio.

## El Rediaccfile

Un Rediaccfile se llama `Rediaccfile` o `rediaccfile` y está en la raíz del repositorio o en un subdirectorio de primer nivel. Los directorios ocultos se omiten. El archivo se carga con `source`, así que sus funciones comparten un mismo shell y ven el entorno exportado.

| Función | Se ejecuta cuando | Si falla |
|---|---|---|
| `up()` | Se inicia el repositorio | Un fallo en la raíz lo detiene todo. Un fallo en un subdirectorio se registra y el resto continúa |
| `down()` | Se detiene el repositorio | Mejor esfuerzo: se intenta con todos los Rediaccfile |
| `health()` | Se ejecuta una comprobación de salud | Salida `0` correcto, `1` advertencia, `2` error, `75` aún calentando |
| `repair()` | `rdc repo repair` | Corrige lo que informó su propio `health()` |

Todas las funciones son opcionales. Un archivo mínimo:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Usa `renet compose --` en lugar de `docker compose`: aplica la red del host, asigna las IP y añade las etiquetas que necesita el proxy, y `docker compose` a secas se rechaza. No uses `sudo docker`: `sudo` descarta `DOCKER_HOST`, y Rediacc lo bloquea.

### Orden y estructura

`up` ejecuta primero la raíz y después los subdirectorios de la A a la Z. `down` ejecuta los subdirectorios de la Z a la A y después la raíz. Los grupos de servicios independientes tienen cada uno un subdirectorio con su propio Rediaccfile y archivo compose.

### Entorno

| Variable | Descripción |
|---|---|
| `REDIACC_WORKING_DIR` | Ruta de montaje del repositorio |
| `REDIACC_REPOSITORY` | GUID del repositorio |
| `REDIACC_NETWORK_ID` | Identificador del entorno aislado del repositorio |
| `DOCKER_HOST` | El daemon de Docker propio del repositorio |
| `{SERVICE}_IP` | Dirección de cada servicio, como `POSTGRES_IP` |

La salud, la reparación, los tiempos límite y el comportamiento de apagado están en [Ciclo de vida del Rediaccfile](/es/docs/services-lifecycle).

## Iniciar y detener

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` monta el repositorio si hace falta, inicia su daemon de Docker, genera el mapa de servicios a partir de los archivos compose y ejecuta `up()` en todos los Rediaccfile. La salida lista después las rutas del proxy de cada servicio, y los dominios personalizados aparecen como la URL principal.

| Opción | Se aplica a | Descripción |
|---|---|---|
| `--no-start` | `up` | Monta y prepara sin ejecutar `up()` |
| `--no-wait` | `up` | Vuelve cuando los contenedores han arrancado. Las comprobaciones de salud terminan en segundo plano |
| `--unmount` | `down` | Detiene también el daemon de Docker y desmonta el repositorio |
| `--skip-router-restart` | ambos | No actualiza las rutas del proxy |

Tras `up()`, se sondea cada servicio HTTP hasta que acepta conexiones, de modo que la primera petición no se encuentre con un 502 del proxy. El sondeo se rinde a los 15 segundos, y `--no-wait` lo omite.

## Operaciones masivas

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` detiene también los forks. `up --all` arranca los forks solo con `--include-forks`, y nombra cada uno de los que deja fuera con el comando que lo arranca.

| Opción | Descripción |
|---|---|
| `--include-forks` | Solo `up`: arranca también los forks |
| `--dry-run` | Muestra lo que ocurriría |
| `--parallel` | Solo `up`: ejecuta las operaciones en paralelo |
| `--concurrency <n>` | Solo `up`: máximo de operaciones simultáneas (3 por defecto) |

## Secretos en compose

Mantén las credenciales reales fuera de los archivos compose y de los archivos `.env` del repositorio, porque los forks las heredan. Los [secretos del repositorio](/es/docs/repositories-secrets) se inyectan en el momento del despliegue y no se copian a los forks.

## Relacionado

- [Ciclo de vida del Rediaccfile](/es/docs/services-lifecycle): salud, reparación, tiempos límite
- [Privilegios y capacidades](/es/docs/services-privileges)
- [Redes de los servicios](/es/docs/services-networking)
- [Inicio automático en el arranque](/es/docs/services-autostart)
- [Redes](/es/docs/networking) y [La CLI y el agente de servidor](/es/docs/cli-and-server-agent)
