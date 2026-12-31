---
title: Migrar un repositorio
description: "Mueve un repositorio a otra máquina con un breve tiempo de inactividad, y limpia los restos tras operaciones fallidas."
category: Guides
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: es
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrar un repositorio

`rdc repo migrate` mueve un repositorio de una máquina a otra. La primera copia se hace mientras la aplicación funciona. Después la aplicación se detiene, siguen los cambios hechos desde entonces, y arranca en la máquina nueva. El tiempo de inactividad es el apagado de la aplicación, esa última copia y el arranque en la máquina nueva, normalmente de segundos a unos pocos minutos.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Cómo se ejecuta una migración

1. **Precopia.** Los datos se transfieren mientras el repositorio sigue funcionando en el origen.
2. **Corte.** El repositorio se detiene en el origen, una pasada final sincroniza los cambios restantes y el repositorio se inicia en el destino.
3. **Cambio.** El enrutamiento apunta a la máquina nueva y se actualiza el DNS, salvo que se indique `--skip-dns`.

Una aplicación se traslada junto con sus forks. Primero se copian todos, mientras están en funcionamiento. Después cada uno se detiene, se traslada y arranca por sí solo, la aplicación primero. Cuando el disco está cifrado y la configuración no tiene la contraseña, esta se pide antes de copiar nada.

Las dos máquinas necesitan una versión de Rediacc que conozca este traslado. Cuando una tiene una versión anterior, no se copia nada, y el comando indica la máquina que hay que actualizar: `rdc machine setup <machine>`.

## El disco antiguo

La máquina antigua conserva el disco de cada aplicación al menos 7 días después de su arranque en la máquina nueva. El disco se queda más tiempo cuando la máquina antigua está apagada entretanto, porque solo cuentan las horas en que está en marcha. Nada arranca desde él. `rdc repo deleted list` lo muestra con su fecha de fin. Con `--keep-source` se queda hasta que una persona lo elimine, en un terminal: `rdc repo delete my-app@server-1 --now`.

Para devolver la aplicación con todo lo que se ha escrito desde entonces, usa el mismo comando en sentido contrario. Se puede hacer enseguida. Mientras el disco antiguo siga ahí, solo viajan las diferencias:

```bash
rdc repo migrate my-app --to server-1
```

Para eso el disco antiguo solo se lee. Conserva su propia fecha de fin, así que la máquina antigua tiene entonces dos discos de la aplicación: el que está en uso y el más antiguo. `rdc repo deleted list` muestra los dos. Una persona en un terminal elimina el más antiguo con `rdc repo delete my-app@server-1 --old-disk`. Hasta entonces, la aplicación no se puede eliminar ni trasladar de nuevo.

Para recuperar el disco antiguo tal como está, sin lo que se ha escrito desde entonces, elimina primero la aplicación en la máquina nueva, para que nunca haya dos copias de ella recibiendo datos nuevos, y después recupera el disco antiguo:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Una aplicación que tiene forks se nombra con su tag al eliminarla, aquí `my-app:latest@server-2`.

## Cuando un traslado se interrumpe

El comando indica dónde está la aplicación y cada fork: en la máquina antigua, en la nueva, o detenido a medio camino con sus datos completos. Junto a cada uno aparece el comando que permite continuar. En la mayoría de los casos es de nuevo el mismo `rdc repo migrate`, que consulta las dos máquinas y continúa donde se detuvo el traslado. `rdc repo status my-app` indica también un traslado que sigue abierto, con las dos vías: el comando que lo termina y el que lo abandona.

Para abandonar un traslado mientras la aplicación sigue en la máquina antigua, indica el mismo destino con `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

La aplicación se queda donde está, y la copia que espera en el destino se elimina. El comando también indica cuáles, entre la aplicación y sus forks, están en ejecución. Un traslado que se interrumpe deja detenido lo que ya lo estaba antes. Justo después de una interrupción, puede que la máquina todavía esté volviendo a arrancar la aplicación: el comando pide entonces que se repita en unos minutos. Si el traslado ha llegado más lejos, el abandono se rechaza, y se muestra el comando que termina el traslado. `--abandon` también funciona con una aplicación que entretanto se ha borrado en su máquina antigua. Solo una persona puede abandonar un traslado así, y solo mientras la máquina antigua demuestre que aún tiene el disco completo.

![Migración en vivo de un repositorio](/img/repo-migrate-flow.svg)

## Opciones

| Opción | Descripción |
|---|---|
| `--to <place>` | Máquina o clúster de destino |
| `--provision <provider>` | Aprovisiona antes el destino mediante un proveedor de nube, por ejemplo `hetzner` o `linode` |
| `--checkpoint` | No se acepta en esta versión. La aplicación arranca desde su disco |
| `--bwlimit <limit>` | Límite de transferencia, por ejemplo `12.5M`, `12Mi` o `100Mbps` |
| `--skip-dns` | Deja sin cambios los registros DNS |
| `--keep-source` | Conserva el disco antiguo hasta que una persona lo elimine. Sin esta opción se elimina después de al menos 7 días |
| `--abandon` | Abandona un traslado interrumpido, mientras la aplicación sigue en la máquina antigua |
| `--delta-base <guid>`, `--strategy <strategy>` | Control avanzado del delta del corte. Consulta la [transferencia con delta](/es/docs/repo-branching-delta) |

## Push o migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operación | Copia | Traslado |
| Origen después | Sin cambios | Detenido, su disco se conserva al menos 7 días, o con `--keep-source` hasta que una persona lo elimine |
| Tiempo de inactividad | Ninguno | Corte breve |
| Actualización del DNS | No | Sí, salvo con `--skip-dns` |
| Uso típico | Copia de seguridad, clon de staging | Sustitución de máquina |

## Limpiar los restos

Tras eliminar repositorios o recuperarse de operaciones fallidas, pueden quedar directorios de montaje y archivos de bloqueo huérfanos. Previsualiza y después elimínalos:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Solo se eliminan los recursos sin una imagen de repositorio correspondiente, y los directorios de montaje que no están vacíos nunca se eliminan. Consulta [Limpieza](/es/docs/pruning) para el conjunto completo de opciones.

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Tutorial de migración en vivo](/es/docs/tutorial-live-migration)
- [Guía de migración](/es/docs/migration)
