---
title: Límites de recursos de los repositorios
description: "Limita la memoria, la CPU, la E/S de disco y el número de procesos de un repositorio, y dale un volumen en RAM."
category: Guides
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: es
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Límites de recursos de los repositorios

Un repositorio no tiene por defecto ningún límite de memoria, CPU ni E/S, así que un repositorio muy activo puede quitar recursos al host y a todos los demás repositorios que haya en él. Un límite acota el repositorio en conjunto: sus contenedores, los `up()` y `down()` de su Rediaccfile y su volumen en RAM.

## Definir límites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Opción | Significado |
|---|---|
| `--memory-max` | Tope de memoria (`10G`). Al llegar al tope, se mata por OOM uno de los contenedores del repositorio y ninguno de fuera de él |
| `--memory-high` | Punto de estrangulamiento por debajo del tope, a partir del cual la memoria se recupera con más insistencia |
| `--cpu-max` | Tope de CPU en núcleos (`4`, `2.5`) o como porcentaje (`250%`) |
| `--io-max` | Tope de disco: cualquier subconjunto de `rbps=`, `wbps=` (bytes por segundo), `riops=`, `wiops=` (operaciones por segundo) |
| `--pids-max` | Tope de procesos |
| `--ram-volume` | Tamaño del volumen en RAM (ver abajo) |
| `--clear-limits` | Elimina todos los límites y el volumen en RAM |
| `--force` | Permite un tope de memoria inferior al uso actual del repositorio |

- El valor `max` elimina un solo límite, por ejemplo `--memory-max max` o `--io-max wbps=max`.
- Un cambio se aplica al repositorio en ejecución sin reiniciar.
- Cuando se alcanza el tope, solo se mata el contenedor que tiene el proceso más grande. Los demás contenedores y todos los demás repositorios siguen en marcha.
- `rdc machine status` muestra el uso de memoria frente al tope, las muertes por OOM y el volumen en RAM, y nombra todos los repositorios sin tope de memoria.

## Quién puede cambiar los límites

Los contenedores, el Rediaccfile y las sesiones de terminal del repositorio no pueden leer ni cambiar sus límites. Un agente de IA que cambie los límites de un repositorio grand necesita `REDIACC_ALLOW_GRAND_REPO`, igual que para una concesión de ruta. Un fork no necesita nada.

Un fork hereda los límites y el volumen en RAM de su original, así que un fork de un repositorio con límites nunca se ejecuta sin ellos.

## Volumen en RAM

`--ram-volume 8G` da al repositorio un disco en RAM en `.ram` dentro de su montaje. Los contenedores enlazan una ruta dentro de él como cualquier ruta del repositorio, por ejemplo `./.ram/data:/var/lib/data`.

Sus páginas cuentan para el tope de memoria, así que el tope debe ser al menos 1 GB mayor que el tamaño del volumen. `--memory-max 10G --ram-volume 8G` se acepta, y `--memory-max 8G --ram-volume 8G` se rechaza.

| Evento | Qué se pierde |
|---|---|
| `repo down --unmount`, reinicio planificado | Lo que `down()` no guarde |
| Caída, corte de corriente, reinicio no planificado | Todo desde el último `down()` |
| Copia de seguridad o fork | El volumen no forma parte de la imagen. El `up()` de un fork restaura desde el último guardado del original |

Mientras el volumen está montado, `up()` y `down()` reciben `REDIACC_RAM_DIR`. El patrón: en `up()`, restaura los datos guardados en `$REDIACC_RAM_DIR` solo cuando falta `$REDIACC_RAM_DIR/.restored`, y después crea esa marca. En `down()`, detén los servicios y después copia los datos a un directorio de guardado en el repositorio.

## Salida de red de un fork

`--egress <policy>` define a qué puede llegar un fork en la red: `none`, `registry`, `open` o una lista de hosts separados por comas. `--egress-shells bound|exempt` elige si los shells de terminal y de VS Code siguen esa política.

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Almacenamiento y tamaño](/es/docs/repositories-storage)
- [Servicios](/es/docs/services)
