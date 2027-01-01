---
title: Copias de seguridad programadas
description: Define estrategias de copia de seguridad con nombre, vincúlalas a máquinas, despliégalas como programaciones en la máquina y ejecuta, inspecciona o cancela copias.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: es
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Copias de seguridad programadas

Una estrategia es una programación con nombre, con un modo de copia, un límite de ancho de banda opcional, filtros de repositorios y una política de retención. Las estrategias se vinculan a máquinas, y un despliegue convierte las vinculadas en temporizadores programados en la máquina.

Una configuración habitual es una estrategia en caliente cada hora para todos los repositorios originales, más una semanal en frío para los repositorios que necesitan [instantáneas coherentes con la aplicación](/es/docs/backup-restore-cold). Las celdas compartidas se guardan una sola vez.

## Definir una estrategia

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opción | Efecto |
|--------|--------|
| `--destination <name>` | Una etiqueta para el destino. Añade `--target <storeId>` para elegir un almacén, consulta [Destinos de copia de seguridad](/es/docs/backup-destinations) |
| `--cron <expression>` | Programación, como `"0 2 * * *"` |
| `--mode <hot\|cold>` | Modo de copia |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Límites de subida, de lectura de disco y de CPU. `none` borra los dos últimos |
| `--include <repos>`, `--exclude <repos>` | Filtros separados por comas. Definir uno borra el otro, y `none` borra un filtro |
| `--include-forks`, `--no-include-forks` | Hacer también copias de seguridad de los forks de cada repositorio que cubre la estrategia. Desactivado por defecto |
| `--retention <spec>` | Por ejemplo `last=7,daily=7,weekly=4,monthly=6`. `none` lo elimina. Consulta [Declarar una política](/es/docs/backup-restore-retention#declare-a-policy) para saber a qué aplicaciones llega |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Consulta [Copias de seguridad de nivel crítico](/es/docs/backup-restore-critical) |
| `--enable`, `--disable` | Activa o desactiva la estrategia |

Los nombres desconocidos se rechazan al guardar la estrategia.

Lista e inspecciona con `rdc backup strategy list` y `rdc backup strategy show <name>`. Elimina con `rdc backup strategy remove <name>`, añade `--unbind` para quitarla de todas las máquinas, o `--destination <name>` para eliminar solo un destino.

## Originales y forks

Una estrategia hace copias de seguridad de los originales. Un fork es una copia para trabajar, así que su copia de seguridad es opcional. Sin `--include`, una estrategia cubre todo lo que hay en el datastore excepto los forks registrados en la configuración. Un repositorio que la configuración no conoce sigue cubierto.

| Para hacer copia de seguridad de | Usa |
|------------|-----|
| Un original | `--include orders` |
| Un fork | `--include orders:test` |
| Un original y sus forks | `--include 'orders:*'` |
| Todos los forks | `--include-forks` |

`--include` limita una estrategia a los nombres que lista. Para añadir un fork a una estrategia que lo cubre todo, dale al fork un objetivo con `--repo-rpo orders:test=24h`, o usa una segunda estrategia. `--exclude orders` deja fuera el original, y `--exclude 'orders:*'` también sus forks.

Crear, eliminar o promover un fork con rdc en un ordenador actualiza la programación desplegada. Se queda como está cuando el comando se ejecutó a través del servicio alojado, cuando hay una copia de seguridad en ejecución o cuando los temporizadores no nombran ningún servidor de cuentas. rdc lo indica entonces, y `rdc backup schedule -m server-1` la actualiza. Después de promover un fork, el original conserva sus copias de seguridad, ahora con los datos promovidos.

Cuando se elimina el original o se cambia el nombre de un fork en la configuración, el fork puede convertirse en un original que los temporizadores siguen dejando fuera. `rdc backup status` nombra esa aplicación y termina con 1.

Una programación desplegada con rdc 4.0.1 también hace copias de seguridad de los forks. Ejecuta `rdc backup schedule -m server-1` una vez después de la actualización, desde la configuración que la desplegó. La ejecución muestra primero los originales que se mantienen y los forks que se dejan fuera, y `--dry-run` muestra lo mismo sin cambiar nada. Los forks de los que se hacían copias de seguridad hasta entonces se nombran en una advertencia, con sus ids, porque otra configuración puede tener uno de ellos como original. Las instantáneas ya almacenadas no se eliminan.

Actualiza rdc en todos los ordenadores que comparten la configuración antes de usar `--include-forks`: rdc 4.0.1 descarta ese ajuste al guardar la configuración.

## Vincular y desplegar

Una estrategia que no está vinculada a ninguna máquina nunca se despliega. Vincular solo cambia la configuración local, así que la máquina no se toca hasta un despliegue.

1. Vincula: `rdc backup strategy bind hourly-hot --machine server-1`. Se deshace con `unbind`.
2. Vista previa: `rdc backup schedule -m server-1 --dry-run`. Lista cada estrategia como `created`, `updated`, `unchanged` o `removed`.
3. Despliega: `rdc backup schedule -m server-1`. Vuelve a ejecutarlo tras cada cambio de estrategia o de vinculación. Después de desactivar o desvincular la última estrategia, este comando quita los temporizadores de la máquina. Hasta entonces siguen ejecutándose. El comando pregunta antes, porque esto detiene todas las copias de seguridad programadas en esa máquina, y los temporizadores de otra configuración pueden tener el mismo aspecto. Un script lo confirma con `--adopt-origin`.

El despliegue solo toca las programaciones cuyo contenido cambió, así que repetirlo no hace nada. Si hay una copia en ejecución para una estrategia que va a cambiar, el despliegue se detiene con una sugerencia de cancelarla o de pasar `--force`, que aplica el cambio en el siguiente ciclo sin matar la ejecución. `--reset-failed` borra el registro de ejecuciones fallidas anteriores de la máquina tras un despliegue correcto, y está desactivado por defecto para que los fallos anteriores sigan siendo visibles para las alertas.

El despliegue compara los temporizadores nuevos con los de la máquina. Nombra cada original del que se haría copia con menos frecuencia, con el intervalo más largo o el número de copias por semana, antes y después. Varias copias dentro de una hora cuentan como una. A una persona se le avisa y el despliegue continúa, y a un agente de IA se le rechaza. Una hora definida en la propia máquina, con `systemctl edit`, sigue en vigor y no se compara.


## Ejecutar, inspeccionar y cancelar

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` inicia una copia ahora, incluso cuando no hay temporizadores desplegados. `status` muestra los temporizadores, los resultados recientes y una fila por destino, y nombra cada repositorio cuya propia copia se ha detenido. Un fork que ninguna programación cubre aparece como opcional y no es un hallazgo. Omite el nombre de la estrategia para actuar sobre todas.

## Mantener los repositorios grandes fuera de las estrategias frecuentes

Un repositorio grande y totalmente regenerable, o uno cuya copia duraría más que el intervalo, pertenece a una estrategia semanal mediante `--include`, ya que un retraso descarta todas las activaciones del temporizador durante él ([Instantáneas en frío](/es/docs/backup-restore-cold)). A menudo basta con copiar solo las fuentes originales.

## Espacio del pool e interrupciones

Cada ejecución trabaja a partir de una instantánea momentánea del datastore, de modo que los datos son coherentes mientras los repositorios siguen escribiendo. Hasta que termina la ejecución, esa instantánea fija bloques compartidos, así que los borrados y los [trims](/es/docs/repositories-storage#reclaim-space-with-trim) liberan menos espacio. El [informe de salud del almacenamiento](/es/docs/monitoring#storage-health) muestra cuánto está fijado. Una parada o un reinicio aborta la transferencia, y la siguiente ejecución continúa desde las celdas ya almacenadas.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Retención y almacenamiento](/es/docs/backup-restore-retention)
