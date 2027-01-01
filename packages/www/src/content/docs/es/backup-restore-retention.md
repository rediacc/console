---
title: Retención y almacenamiento de copias de seguridad
description: Declara cuánto historial de instantáneas conservar, retrasa las solicitudes destructivas y lee el almacenamiento activo y en espera.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: es
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Retención y almacenamiento de copias de seguridad

El servidor aplica la retención sobre el almacén de fragmentos, así que no hace falta ninguna poda en el cliente. Una política pertenece a un linaje de repositorio: un repositorio y sus forks comparten un único historial, y una política definida sobre el nombre cubre a la familia. Cada flujo de copia (un repositorio en una máquina) también está protegido por separado, de modo que la retención nunca elimina las instantáneas más recientes de un flujo ni su ancla actual, y un fork que poda su historial no puede consumir el mínimo de otro flujo.

Sin una política declarada, se aplica un valor predeterminado del servidor o del plan.

## Declarar una política

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Lee la política vigente y de dónde procede con `rdc backup retention my-app`. Sin nombre, el comando solo lista las políticas que se han definido, con una aplicación y sus forks en una línea.
2. Ejecuta `preview` para ver qué eliminaría la próxima limpieza y el espacio que liberaría. No se elimina nada.
3. Ejecuta `set` con al menos una regla. `set` reemplaza todas las reglas, así que pasa la política completa cada vez, y `set` sin reglas se rechaza.
4. Ejecuta `clear` para volver al valor predeterminado. Entonces se aplica el valor predeterminado, que también elimina copias de seguridad antiguas. Con una ventana de eliminación diferida, el cambio puede surtir efecto más tarde.

| Regla | Conserva |
|------|-------|
| `--keep-last <n>` | Las instantáneas más recientes |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | La instantánea más reciente de cada uno de esos periodos |
| `--keep-within <duration>` | Todas las instantáneas dentro de ese intervalo respecto a la más reciente del flujo, como `24h` |
| `--stream <id>` | Aplica la política a un solo flujo |

Una estrategia puede llevar la política de sus repositorios: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, y `--retention none` la elimina. La política se envía a las aplicaciones que cubre la propia estrategia. Una estrategia que solo cubre un fork no define ninguna política, porque un fork comparte el historial de su aplicación. Por la misma razón, una política sobre una aplicación también elimina las copias de seguridad antiguas de sus forks.

Cuando dos estrategias con políticas distintas cubren la misma aplicación, no se envía ninguna de las dos políticas, y `rdc backup schedule` nombra ambas estrategias. Dales el mismo `--retention`, saca la aplicación de una de ellas o define una política para la propia aplicación con `retention set`. Una política que ya está vigente sigue en vigor hasta entonces, y `rdc backup retention clear my-app` vuelve al valor predeterminado.

Las instantáneas más recientes que han superado una comprobación también están protegidas, consulta [Verificar y reparar](/es/docs/backup-restore-verify).

Una sola instantánea se elimina con `rdc backup snapshots delete my-app <snapshot-id>`. Los datos que solo ella usaba se eliminan 7 días después del plazo de [destrucción diferida](#delayed-destruction). Una instantánea de un fork se rechaza bajo el nombre de su aplicación, así que indica el fork, como `my-app:test`. Cuando el repositorio de una instantánea ya no está en la configuración, la elimina una persona en una terminal escribiendo su id.

## Después de eliminar un repositorio

| Eliminado | Sus copias de seguridad en la nube |
|---------|-------------------|
| Una aplicación, por una persona que lo aprueba con una passkey | Se quedan como están hasta 7 días después de que la máquina suelte el disco, o hasta que termine el plazo de [destrucción diferida](#delayed-destruction) si eso ocurre más tarde. Después, las 3 más recientes de cada flujo se conservan durante 90 días y luego caducan |
| Una aplicación, por un script o una IA, o sin esa aprobación | Se quedan y cuentan para la cuota del plan hasta que una persona las elimina |
| Una aplicación, con `rdc repo delete my-app --now --purge-backups` | Todas se eliminan cuando termina el plazo, también las de sus forks. Solo una persona puede hacerlo. En un script, la aplicación se elimina, sus copias de seguridad se quedan y el comando termina con un error que muestra el comando con el que una persona las elimina |
| Un fork | Se quedan y cuentan para la cuota del plan hasta que una persona las elimina o la política de retención de la aplicación las quita |

La máquina conserva el disco de una aplicación al menos 7 días; con `--now`, no lo conserva.

Las instantáneas de un fork eliminado se almacenan junto con las de su aplicación. Una persona las elimina una por una, como se indica arriba. `rdc backup purge my-app` las elimina todas juntas, con todas las copias de seguridad de la aplicación, cuando termina el plazo de destrucción diferida.

### La aplicación ya está eliminada

Después de una eliminación con `--now`, `rdc backup purge my-app` sigue funcionando. Después de cualquier otra eliminación, el nombre de la aplicación ya no está en la configuración, así que sus copias de seguridad se eliminan por su id:

```bash
rdc backup purge --lineage <id>
```

1. Toma el comando con el id de la salida de la eliminación, o ejecuta `rdc backup purge my-app`, que lo indica. `rdc backup usage` también muestra los id.
2. Escribe el id una vez más cuando el comando lo pida.
3. Para anularlo antes de que termine el plazo, ejecuta el mismo comando con `--cancel`.

Cuando todavía hay forks de la aplicación en la configuración, sus copias de seguridad se eliminan también, y solo puede hacerlo una persona en una terminal. Sin sus copias de seguridad, una aplicación todavía se puede recuperar con `rdc repo undelete` mientras su máquina conserve el disco.

## Destrucción diferida

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Con una ventana de `D` días (de 0 a 30, 7 por defecto), el borrado de una instantánea, la purga de un repositorio (`rdc backup purge`) y un cambio de retención que conserva menos esperan `D` días, y se pueden deshacer hasta entonces con `undelete` o `purge --cancel`. Una instantánea borrada sigue pudiendo restaurarse mientras espera, y se avisa de inmediato al propietario y a los administradores. Un cambio que conserva más se aplica al instante. Una purga elimina los datos cuando termina la ventana. Tras el borrado de una instantánea o un cambio que conserva menos, los datos se eliminan `D + 7` días después de la solicitud.

Límites: el servidor de cuentas aplica la ventana, no el almacén de objetos, por lo que esto no es almacenamiento WORM. No protege frente a un propietario o administrador que espere a que pase, ni frente a la pérdida del propio almacenamiento cuando hay un único destino.

## Almacenamiento activo y en espera

`rdc backup usage` informa de dos cifras. Activo es lo que las instantáneas conservadas pueden restaurar, y solo eso cuenta para la cuota del plan. En espera es el almacenamiento que ya no nombra ninguna instantánea conservada, retenido durante un periodo de gracia de 7 días antes de borrarse y sin coste.

El almacenamiento en espera tiene un tope del doble de la cuota del plan. Por encima del tope, a un flujo que confirmó hace menos de 60 minutos se le rechaza una subida nueva hasta que se vacíe, y la ejecución incumple su [objetivo de protección](/es/docs/backup-restore-critical). Un flujo que se ejecuta cada hora o con menos frecuencia nunca se rechaza. `rdc backup reconcile --check` compara el libro de bytes almacenados con el almacén y termina con 1 si hay diferencia.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Limpieza](/es/docs/pruning)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
