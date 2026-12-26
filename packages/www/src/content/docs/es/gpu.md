---
title: GPU
description: "Da acceso a una GPU a un repositorio mediante una concesión de dispositivo CDI: lista las GPU de la máquina, concede y revoca dispositivos, reserva una tarjeta en exclusiva y ejecuta en WSL."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: es
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU

Un repositorio accede a una GPU solo mediante una **concesión de dispositivo**. La máquina publica sus GPU como dispositivos con nombre, y un operador concede a un repositorio los nombres que puede usar. Un repositorio sin concesión no obtiene ninguna GPU, y un [fork](/es/docs/repositories) empieza sin concesión aunque su original la tenga.

Los nombres de dispositivo siguen la Container Device Interface (CDI) que usa Docker 25 y posteriores, con la forma `<vendor>/<class>=<device>`, por ejemplo `nvidia.com/gpu=all`.

## Cómo funciona una concesión

Cada repositorio ejecuta su propio daemon de Docker, que rechaza cualquier forma de conectar hardware a un contenedor, así que las opciones de `docker run` no pueden llegar a una GPU. Una concesión es la única puerta.

- Una concesión nombra exactamente un dispositivo: `nvidia.com/gpu=all` admite ese nombre y no `nvidia.com/gpu=0`.
- Surte efecto en la siguiente petición a Docker, sin reiniciar el daemon.
- Un nombre mal escrito se rechaza al escribir la concesión.
- Los forks y las copias necesitan su propia concesión.

## Preparar la máquina

`rdc machine setup <machine>` detecta las GPU de la máquina. Cuando hay una GPU NVIDIA, la configuración también instala el NVIDIA Container Toolkit y publica sus dispositivos, y los actualiza en cada configuración para que sigan los cambios de controlador.

Nombres de dispositivo:

- NVIDIA: `nvidia.com/gpu=all` y un nombre por tarjeta.
- Cualquier nodo de renderizado, sin software de fabricante en el host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` por tarjeta, o `all`. El cómputo en AMD necesita las bibliotecas ROCm dentro de la imagen del contenedor.

## Listar, conceder y revocar

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` muestra cada GPU con su nombre, versión del controlador, memoria y plataforma (nativa o WSL), todos los nombres de dispositivo que se pueden conceder y los repositorios que tienen cada uno. Añade `-o json` para el inventario completo. Tanto `grant` como `revoke` se pueden repetir con valores distintos de `--device`.

Tras una concesión, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` funciona en ese repositorio. Sin la concesión se rechaza y el mensaje nombra la concesión que falta. Un dispositivo revocado se mantiene en los contenedores que ya lo tienen hasta que se reinician.

## Concesiones exclusivas

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Una concesión exclusiva reserva un dispositivo para un repositorio: se rechaza cuando otro repositorio tiene ese nombre, y las concesiones posteriores de ese nombre se rechazan mientras esté vigente. Es una reserva, no un planificador, así que los contenedores del repositorio con la concesión siguen compartiendo la tarjeta.

## Herramientas del host en un Rediaccfile

Una herramienta del host como `nvidia-smi` invocada desde `up()` o `down()` usa la misma concesión. Sin ella, la herramienta falla porque falta el dispositivo y el diario nombra el comando de concesión. Una herramienta que necesita más que el dispositivo necesita una concesión de ruta, consulta [Privilegios](/es/docs/services-privileges).

## Formas que siguen rechazadas

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, los dispositivos `/dev/dri` o `/dev/kfd` sin procesar, los montajes bajo `/dev` y las reglas de cgroup de dispositivos se rechazan siempre, con o sin concesión. Usa en su lugar el nombre CDI (`--device nvidia.com/gpu=all`, o `devices:` en compose, o `rediacc.io/dri=renderD128`). `group_add` con `video` o `render` se acepta pero no concede nada.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

En WSL2, el controlador de Windows proporciona la GPU. La máquina informa de su plataforma como `wsl`, y la configuración publica los dispositivos NVIDIA en su forma para WSL. Una actualización del controlador en Windows se recoge la próxima vez que se ejecuta `rdc machine setup`. Conceder, listar y revocar funcionan como en una máquina nativa.

## Relacionado

- [Privilegios y capacidades](/es/docs/services-privileges)
- [Servicios](/es/docs/services)
- [Repositorios](/es/docs/repositories)
