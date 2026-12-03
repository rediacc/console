---
title: "Monitorización: salud del almacenamiento y scrub"
description: "Lee el informe de salud del almacenamiento sobre cuota, espacio compartido y recuperable, y comprueba el scrub semanal de BTRFS."
category: Guides
tags:
  - operations
subcategory: operations
order: 9.2
language: es
sourceHash: "6f258ffac35d97e0"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Monitorización: salud del almacenamiento y scrub

Los repositorios son imágenes BTRFS dispersas, y los forks comparten bloques con su original. El informe de salud del almacenamiento muestra lo que cada repositorio cuesta realmente al pool, y el scrub semanal detecta la corrupción silenciosa.

## Informe de salud del almacenamiento

```bash
rdc machine status server-1 --storage-health
```

| Columna | Significado |
|---|---|
| Quota | Tamaño máximo al que puede crecer el repositorio |
| Allocated | Lo que la imagen ocupa ahora en el pool |
| Unique | Datos que pertenecen solo a este repositorio |
| Shared | Bloques reutilizados con otros repositorios mediante reflinks |
| Reclaimable | Espacio asignado que ya no se usa; [`rdc repo trim`](/es/docs/repositories-storage#reclaim-space-with-trim) lo devuelve. `-` cuando está desmontado |
| Discards | Si el volumen cifrado transmite los descartes |
| Divergence | Parte de la imagen exclusiva de este repositorio |
| Frag | Extensiones por GB; informativo |

La cuota y la asignación difieren a propósito. Un repositorio con una cuota de 20 GB que guarda 6 GB cuesta al pool unos 6 GB, así que la cuota total puede superar el tamaño del pool.

Debajo de la tabla, un resumen del pool muestra el nivel de llenado y cuánto espacio fijan las instantáneas de copia de seguridad. Mientras se ejecuta una copia, su instantánea sigue referenciando bloques compartidos, de modo que los borrados y los trims liberan menos espacio hasta que termina el ciclo. Las instantáneas obsoletas de copias interrumpidas se eliminan automáticamente, o con `rdc machine prune`. Un segundo resumen da el tamaño virtual, los datos únicos, los datos compartidos y la eficiencia. Una eficiencia cercana al 100 % es normal con muchos forks de un mismo original.

El análisis tarda entre 5 y 15 segundos.

### Sobre la fragmentación

La columna Frag cuenta las extensiones de la imagen copy-on-write, así que sale alta con cargas de bases de datos y contenedores y no predice la velocidad de lectura en SSD. No existe deliberadamente ningún comando de desfragmentación: desfragmentar deja de compartir forks e instantáneas y puede inflar el uso del pool. Consulta [la prueba comparativa](/es/blog/i-benchmarked-btrfs-fragmentation).

## Scrub semanal

Cada máquina ejecuta un scrub de BTRFS cada semana, el domingo a las 02:00 hora de la máquina con un retraso aleatorio de hasta una hora, con prioridad de E/S en reposo. Calcula unos 8 minutos por cada 100 GB en SSD. El temporizador se instala automáticamente tras una actualización de renet.

El último resultado aparece como `scrub_status` en `rdc machine status server-1 --system --output json`.

| Estado | Significado |
|---|---|
| `ok` | El último scrub no encontró errores |
| `never_run` | El temporizador acaba de instalarse |
| `overdue` | El último scrub fue hace más de 14 días |
| `errors_found` | Discrepancias de sumas de verificación; consulta `total_errors` y `uncorrectable` |
| `failed` | El scrub terminó con un error |

Los bloques no corregibles no se pueden reparar, porque BTRFS en un solo disco no guarda una segunda copia. Restaura el repositorio afectado desde la última copia de seguridad ([Copia de seguridad y restauración](/es/docs/backup-restore)).

### Ejecutar un scrub ahora

Tras un corte de corriente o una migración de disco:

```bash
rdc term connect server-1 -c "sudo renet maintenance scrub --datastore /mnt/rediacc"
```

## Relacionado

- [Monitorización](/es/docs/monitoring)
- [Repositorios](/es/docs/repositories)
- [Límites](/es/docs/limits)
