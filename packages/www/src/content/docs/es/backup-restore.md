---
title: Copia de seguridad y restauración
description: Captura instantáneas de repositorios cifrados en un almacén de fragmentos, donde solo se suben las celdas modificadas y cada instantánea se restaura directamente, o conserva una copia en otra máquina.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: es
sourceHash: "0d2da61a5cca09fd"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Copia de seguridad y restauración

Rediacc hace copias de seguridad de repositorios cifrados y los restaura en la misma máquina o en otra. Lo que sale de la máquina es texto cifrado, y para restaurar hace falta la clave de disco del repositorio que está en la configuración.

Existen dos vías independientes. Un repositorio con copia por una vía no la tiene por la otra.

| Vía | Comando | Uso |
|------|---------|-----|
| Instantáneas en el almacén de fragmentos | `rdc backup snapshot` | Historial al que volver. La vía principal |
| Una copia en otra máquina | `rdc repo push`, `rdc repo pull` | El estado actual en hardware bajo control directo. Sin cuenta en la nube |

## Tomar una instantánea

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

La primera ejecución sube todas las celdas escritas. Las siguientes suben solo las celdas que el almacén aún no tiene, y cada instantánea se restaura directamente, sin cadena de incrementos. Las instantáneas necesitan un servidor de cuentas al que la máquina pueda llegar y un repositorio con licencia; sin ellos el comando se rechaza, incluso con `--dry-run`. Consulta [Instantáneas](/es/docs/backup-restore-snapshots).

## Restaurar

`rdc backup restore` convierte una copia de seguridad en un repositorio activo. Es el mismo comando para el almacén de fragmentos y para una copia que dejó un push en una máquina.

**La primera regla de la recuperación:** Nunca trabajes sobre la única copia de un cliente. Haz primero una copia y restaura en un lugar nuevo.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Lista los ids de instantánea completos con `rdc backup manifests my-app -o json`; la tabla muestra una forma abreviada. La lista incluye también las instantáneas de los forks del repositorio y las de máquinas en las que estuvo antes, cada una con su repositorio y su máquina.
2. Elige el momento con `--at`, que acepta un id de instantánea o una hora RFC 3339. Una hora se resuelve a la instantánea más reciente de este repositorio procedente de esta máquina, igual o anterior a esa hora, y una hora sin instantánea anterior se rechaza. Antes de leer nada, la restauración dice de qué repositorio, máquina y momento es la instantánea. Si la instantánea es de otro repositorio, como un fork, primero pregunta, y sin terminal se detiene.
3. Da nombre al resultado con `--as`. Una restauración con un nombre nuevo no sobrescribe nada, y un nombre que ya existe se rechaza.
4. Añade `--up` para desplegar el repositorio tras la transferencia.

Antes de colocar nada, la restauración abre a modo de prueba la imagen ensamblada con la clave de disco de la configuración. Si falla, no se coloca nada y la descarga se conserva preparada para reintentar. `--allow-unopenable` coloca una imagen anterior a un cambio de la clave de disco.

Los secretos guardados en Rediacc no vuelven con una restauración: omite `--up`, defínelos de nuevo con `rdc repo secret set <repo> --key <KEY> --value - --current ""` y después inicia el repositorio con `rdc repo up <repo>`. Consulta [Secretos del repositorio](/es/docs/repositories-secrets).

| Opción | Efecto |
|------|--------|
| `--from <storeId>` | Lee un almacén concreto, sin alternativa. Consulta [Destinos de copia de seguridad](/es/docs/backup-destinations) |
| `--any-stream` | Con `--at`, enumera también las copias de seguridad de forks y de otras máquinas, y pregunta cuál usar. Sin terminal, el comando se detiene mostrando la lista, y con un id de instantánea la opción confirma que se quiere otro repositorio |
| `--path <file-or-dir>` | Restaura solo esa ruta, con `--at` |
| `--to <dir>` | Con `--path`, dónde colocarla |
| `--no-seed` | Obtiene todos los fragmentos del almacén, lo que demuestra que el almacén se puede leer |
| `--salvage` | Continúa más allá de los fragmentos perdidos, con `--as`. Consulta [Verificar y reparar](/es/docs/backup-restore-verify) |

El [almacenamiento de configuración](/es/docs/config-storage) recupera la clave de disco en una máquina nueva.

Una copia de seguridad solo se abre con la clave de disco de su repositorio, y la cuenta nunca la tiene en forma legible. La clave de disco está en la configuración de la estación de trabajo que creó el repositorio.

- **Con almacenamiento de configuración.** Ejecuta `rdc auth login`, después `rdc vault enable`, añade la máquina nueva y restaura. Una clave de desbloqueo o el código de recuperación abre el almacenamiento.
- **Sin él.** Copia el archivo de configuración de la estación de trabajo antigua, o una copia de seguridad de ese archivo, en el directorio de configuración e indícalo con `--config <name>`. Si no queda ninguna copia, nadie puede abrir las copias de seguridad. `rdc vault enable` evita esta situación, siempre que se haya ejecutado antes de la pérdida.

## Retención

El servidor poda las instantáneas según una política de retención por linaje de repositorio. Declara una con `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Las reglas, las vistas previas y el borrado diferido están en [Retención y almacenamiento](/es/docs/backup-restore-retention).

## Almacenamiento de copias alojado

La página Storage del portal, en `/account/backup-storage`, muestra el uso del almacenamiento de copias alojado frente al cupo del plan y los repositorios que lo usan. Una máquina con una licencia gratuita no tiene copia alojada. Al superar el cupo, se conservan las copias existentes y se bloquean las subidas nuevas hasta que el uso baje o el plan crezca.

## En esta sección

- [Instantáneas](/es/docs/backup-restore-snapshots): cómo funcionan, coste y límites.
- [Instantáneas en frío](/es/docs/backup-restore-cold): ejecuciones coherentes con la aplicación.
- [Copias entre máquinas](/es/docs/backup-restore-machine-copy): push, pull y migración.
- [Retención y almacenamiento](/es/docs/backup-restore-retention): política, borrado diferido, uso.
- [Verificar y reparar](/es/docs/backup-restore-verify): escalera, comprobación de la clave de disco, recuperación parcial.
- [Copias de seguridad de nivel crítico](/es/docs/backup-restore-critical): objetivos, hooks, tamaño de celda.
- [Copias de seguridad programadas](/es/docs/backup-restore-schedules): estrategias y temporizadores.

## Relacionado

- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Descarga de copias de seguridad](/es/docs/backup-download)
- [Limpieza](/es/docs/pruning)
