---
title: "Solución de problemas: Docker"
description: "Corrige contenedores en el daemon de Docker equivocado, contenedores sin red y un daemon de repositorio que falla tras una actualización de renet."
category: Guides
tags:
  - operations
subcategory: operations
order: 10.2
language: es
sourceHash: "5e8d35334da1d780"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Solución de problemas: Docker

Cada repositorio ejecuta su propio daemon de Docker, aislado del host y de los demás repositorios. La mayoría de las sorpresas con Docker vienen de hablar con el daemon equivocado o de ese aislamiento.

## Los comandos de Docker usan el daemon equivocado

Cada repositorio tiene su propio daemon de Docker. Ejecuta los comandos de Docker a través del shell del repositorio, que selecciona el daemon correcto:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Los contenedores que aparecen en el Docker del propio host suelen proceder de un `sudo docker` en un Rediaccfile. `sudo` descarta el entorno que selecciona el daemon del repositorio, y Rediacc bloquea la llamada. Quita `sudo`: las funciones del Rediaccfile ya se ejecutan con los privilegios que necesitan.

## Sin red dentro de `docker run`

Un contenedor iniciado con un `docker run` simple dentro de un shell de repositorio no tiene una red enrutable, así que `apt update`, `pip install` y `curl` fallan en el DNS. Es intencionado: los repositorios están aislados entre sí, y los servicios usan la red del host mediante `renet compose`. Para un contenedor puntual, añade `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Para los servicios de producción, usa un Rediaccfile ([Servicios](/es/docs/services)).

## El daemon falla tras una actualización de renet

La configuración de Docker del repositorio se regenera en cada arranque, así que no hace falta ninguna migración. Reinicia el servicio del daemon en la máquina y lee el diario si sigue fallando:

```bash
sudo systemctl restart rediacc-docker-<network-id>
sudo journalctl -u rediacc-docker-<network-id> --no-pager -n 50
```

El ID de red aparece en `rdc repo status my-app@server-1`.

## Relacionado

- [Solución de problemas](/es/docs/troubleshooting)
- [Servicios](/es/docs/services)
