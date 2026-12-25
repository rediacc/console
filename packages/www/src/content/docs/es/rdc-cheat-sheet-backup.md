---
title: Hoja de referencia de copias de seguridad
description: "Referencia rápida de los comandos rdc de copia de seguridad, restauración, retención, programación y migración."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
language: es
sourceHash: "22a622101e3c983b"
sourceCommit: "f54dc894fbcf5e4c3056cb49550bef1cf1d3ba51"
---

# Hoja de referencia de copias de seguridad

Comandos para instantáneas, restauraciones, retención, programaciones y traslado de repositorios entre máquinas. Las instantáneas van al almacén de fragmentos, que necesita un servidor de cuentas y un repositorio con licencia. Ejecuta cualquier comando con `--help` para ver todas las opciones. Los comandos generales están en la [hoja de referencia de la CLI RDC](/es/docs/rdc-cheat-sheet).

## Instantáneas y restauración

| Comando | Descripción |
|---------|-------------|
| `rdc backup snapshot <repo>` | Sube una instantánea: primero el inventario completo y después los datos modificados |
| `rdc backup snapshot <repo> --dry-run` | Informa de lo que se subiría |
| `rdc backup manifests <repo> -o json` | Lista las instantáneas almacenadas con su repositorio y su máquina |
| `rdc backup browse <repo>` | Lista los archivos que contiene un repositorio |
| `rdc backup verify <repo>` | Verifica la copia de seguridad frente al almacén de fragmentos |
| `rdc backup usage` | Bytes almacenados frente a la cuota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Restaura una instantánea con un nombre nuevo y la inicia |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Elimina una instantánea; la siguiente recolección de basura libera sus datos |

## Retención

| Comando | Descripción |
|---------|-------------|
| `rdc backup retention <repo>` | Muestra la política que se aplica a un linaje de repositorio |
| `rdc backup retention preview <repo>` | Muestra qué eliminaría la próxima limpieza |
| `rdc backup retention set <repo> --keep-daily 7` | Declara una política; `--stream <id>` la limita a un flujo |
| `rdc backup retention clear <repo>` | Elimina la política, de modo que se conservan todas las instantáneas |

## Estrategias y programaciones

Una estrategia vincula un destino, una programación y un modo. `backup schedule` despliega en una máquina las estrategias vinculadas como temporizadores.

| Comando | Descripción |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Crea o actualiza una estrategia |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Inspecciona o elimina estrategias |
| `rdc backup schedule -m <machine>` | Despliega estrategias; `--dry-run` previsualiza los temporizadores |
| `rdc backup run [<name>] -m <machine>` | Ejecuta estrategias ahora |
| `rdc backup status [<name>] -m <machine>` | Estado de los temporizadores, resultados recientes y repositorios cuya copia se ha detenido |
| `rdc backup cancel [<name>] -m <machine>` | Cancela las copias en ejecución |

## Trasladar repositorios entre máquinas

| Comando | Descripción |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copia a otra máquina como un artefacto de copia de seguridad |
| `rdc repo pull <repo>@<machine> --from <machine>` | Descarga desde otra máquina; `--up` la inicia |
| `rdc repo migrate <repo> --to <machine>` | Mueve un repositorio y actualiza el DNS |
| `--checkpoint` | En push, pull o migrate: conserva el estado de la memoria de los procesos |
| `--provision <provider>` | Crea el destino en un proveedor de nube |
| `--bwlimit <limit>` | Limita el ancho de banda de la transferencia, como `10M` |
| `--skip-dns` | En migrate: deja el DNS sin cambios |

Una copia enviada es un artefacto de copia de seguridad. Arráncala con `rdc backup restore`.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Hoja de referencia de la CLI RDC](/es/docs/rdc-cheat-sheet)
