---
title: "Monitorización: salud del almacenamiento y scrub"
description: "Lee el informe de salud del almacenamiento sobre cuota, espacio compartido y recuperable, y comprueba el scrub semanal de integridad del datastore."
category: Guides
tags:
  - operations
subcategory: operations
order: 9.2
language: es
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Monitorización: salud del almacenamiento y scrub

Un repositorio solo ocupa disco por los datos que contiene, y los forks comparten con su original los datos sin cambios. El informe de salud del almacenamiento muestra lo que cada repositorio cuesta realmente al pool, y el scrub semanal detecta la corrupción silenciosa.

## Informe de salud del almacenamiento

```bash
rdc machine status server-1 --storage-health
```

| Columna | Significado |
|---|---|
| Quota | Tamaño máximo al que puede crecer el repositorio |
| Allocated | Lo que el repositorio ocupa ahora en el pool |
| Unique | Datos que pertenecen solo a este repositorio |
| Shared | Datos compartidos con forks y otros repositorios relacionados |
| Reclaimable | Espacio asignado que ya no se usa; [`rdc repo trim`](/es/docs/repositories-storage#reclaim-space-with-trim) lo devuelve. `-` cuando está desmontado |
| Discards | Si el espacio liberado dentro del repositorio vuelve al pool |
| Divergence | Parte del repositorio que es exclusiva de él |
| Frag | Puntuación de fragmentación; informativo |

La cuota y la asignación difieren a propósito. Un repositorio con una cuota de 20 GB que guarda 6 GB cuesta al pool unos 6 GB, así que la cuota total puede superar el tamaño del pool.

Debajo de la tabla, un resumen del pool muestra el nivel de llenado y cuánto espacio fijan las instantáneas de copia de seguridad. Mientras se ejecuta una copia, su instantánea sigue referenciando datos compartidos, de modo que los borrados y los trims liberan menos espacio hasta que termina el ciclo. Las instantáneas obsoletas de copias interrumpidas se eliminan automáticamente, o con `rdc machine prune`. Un segundo resumen da el tamaño virtual, los datos únicos, los datos compartidos y la eficiencia. Una eficiencia cercana al 100 % es normal con muchos forks de un mismo original.

El análisis tarda entre 5 y 15 segundos.

### Sobre la fragmentación

La columna Frag sale alta con cargas de bases de datos y contenedores y no predice la velocidad de lectura en SSD. No existe deliberadamente ningún comando de desfragmentación: desfragmentar haría que los forks y las instantáneas dejaran de compartir datos y puede inflar el uso del pool.

## Scrub semanal

Cada máquina ejecuta cada semana un scrub de integridad de su datastore, el domingo a las 02:00 hora de la máquina con un retraso aleatorio de hasta una hora, con prioridad de E/S en reposo. Calcula unos 8 minutos por cada 100 GB en SSD. La programación se configura automáticamente al instalar o actualizar el agente de Rediacc.

El último resultado aparece como `scrub_status` en `rdc machine status server-1 --system --output json`.

| Estado | Significado |
|---|---|
| `ok` | El último scrub no encontró errores |
| `never_run` | El scrub está programado pero aún no se ha ejecutado |
| `overdue` | El último scrub fue hace más de 14 días |
| `errors_found` | Discrepancias de sumas de verificación; consulta `total_errors` y `uncorrectable` |
| `failed` | El scrub terminó con un error |

Los bloques no corregibles no se pueden reparar, porque un datastore de un solo disco no guarda una segunda copia. Restaura el repositorio afectado desde la última copia de seguridad ([Copia de seguridad y restauración](/es/docs/backup-restore)).

### Ejecutar un scrub ahora

Tras un corte de corriente o una migración de disco:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

El comando termina cuando acaba el scrub y no muestra ningún resultado. Lee el resultado en `scrub_status`.

## Relacionado

- [Monitorización](/es/docs/monitoring)
- [Repositorios](/es/docs/repositories)
- [Límites](/es/docs/limits)
