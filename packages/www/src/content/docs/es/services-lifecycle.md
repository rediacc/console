---
title: Ciclo de vida del Rediaccfile
description: "Comprobaciones de salud, clases de reparación, tiempos límite y orden de apagado de las funciones del Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: es
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Ciclo de vida del Rediaccfile

Además de `up()` y `down()`, un Rediaccfile puede informar de la salud del repositorio y repararlo. Cada función tiene un límite de tiempo, y `down()` siempre tiene la oportunidad de terminar antes de que se detengan los contenedores. Lo básico está en [Servicios](/es/docs/services).

## Salud

`health()` informa del estado del propio repositorio mediante su código de salida: `0` correcto, `1` advertencia, `2` error, `75` aún calentando (una advertencia). Se ejecuta con `rdc repo health`, `rdc machine health` y en la puerta de salud del despliegue.

- Se ejecuta el `health()` de cada Rediaccfile y cuenta el peor nivel.
- Un repositorio en el que ningún Rediaccfile define `health()` informa de que no hay comprobación, nunca de que está sano.
- Un tiempo agotado es un error para `rdc repo health` y `rdc machine health`. La puerta de salud del despliegue lo interpreta como aún calentando y reintenta.

## Reparación

`repair()` se ejecuta con `rdc repo repair`, y con `rdc machine repair` en un repositorio cuyo `health()` no es correcto. Se ejecuta solo cuando el `health()` de su propio archivo no es correcto, y después `health()` se ejecuta de nuevo. Un `repair()` fallido o que agota el tiempo es un error. Un repositorio que aún está calentando debe dejarse en paz.

`repair()` recibe `REDIACC_HEALTH_LEVEL` (`warning` o `error`) y `REDIACC_HEALTH_OUTPUT` (el final de la salida de `health()`). Una línea de comentario declara lo segura que es la función:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Clase | Quién la ejecuta |
|---|---|
| `auto-safe` | `rdc machine repair` y `rdc repo repair` la ejecutan por sí solos |
| `auto-with-backup` | Se ejecuta solo con `--with-backup`, tras una instantánea correcta |
| `operator-only` | Nunca por sí sola. `rdc repo repair` pregunta antes o acepta `--yes`, y `rdc machine repair` nunca la ejecuta |

Un `repair()` sin declaración es `operator-only`. `window=only` limita la ejecución a la ventana de mantenimiento de la máquina (consulta [Monitorización](/es/docs/monitoring#repair)) salvo que se indique `--window-override`. Cuando varias líneas declaran una clase, cuenta la más restrictiva.

## Tiempos límite

`up()` y `down()` tienen 10 minutos cada uno. Cámbialo con `--up-timeout` y `--down-timeout`, o con `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` y `RENET_REPAIR_TIMEOUT` en la máquina. Un Rediaccfile puede aumentar un límite con una línea de comentario:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Clave | Valor por defecto | Tope |
|---|---|---|
| `up` | 10 minutos | 60 minutos |
| `down` | 10 minutos | 15 minutos |
| `backup` | 30 segundos | 300 segundos |
| `health` | 30 segundos | 300 segundos |
| `repair` | 5 minutos | 30 minutos |

Una directiva solo aumenta un límite y se ajusta a su tope, de modo que un repositorio no puede acortar `down()` hasta convertirlo en una muerte forzosa. Las claves desconocidas se ignoran con una advertencia. Al agotarse el tiempo, se pide a la función que se detenga y se mata 10 segundos después.

## Orden de apagado

Los contenedores de un repositorio no se detienen hasta que ha terminado su `down()`. Eso abarca `rdc repo down --unmount`, `machine converge`, un reinicio del servicio de Docker del repositorio y un apagado del host, y `down()` se ejecuta una vez por parada.

- Cuando `down()` agota el tiempo en una vía que lo necesita primero, como `repo down --unmount`, los contenedores siguen en ejecución. `--force` continúa de todos modos.
- Cuando `down()` agota el tiempo durante un apagado del host o un reinicio del servicio, se mata y la parada continúa.
- Una caída del daemon de Docker o del host, o un corte de corriente, omite `down()`.

## Relacionado

- [Servicios](/es/docs/services)
- [Inicio automático y recuperación](/es/docs/autostart-recovery)
- [Monitorización](/es/docs/monitoring)
