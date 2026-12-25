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
sourceHash: "d9a509cf877e79ad"
sourceCommit: "0eb7a1dfb98a45a151eee6938f761aa536c07264"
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

1. Lee la política vigente y de dónde procede con `rdc backup retention my-app`.
2. Ejecuta `preview` para ver qué eliminaría la próxima limpieza y el espacio que liberaría. No se elimina nada.
3. Ejecuta `set` con al menos una regla. `set` reemplaza todas las reglas, así que pasa la política completa cada vez, y `set` sin reglas se rechaza.
4. Ejecuta `clear` para volver al valor predeterminado. Nunca significa no conservar nada, ni conservarlo todo.

| Regla | Conserva |
|------|-------|
| `--keep-last <n>` | Las instantáneas más recientes |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | La instantánea más reciente de cada uno de esos periodos |
| `--keep-within <duration>` | Todas las instantáneas dentro de ese intervalo respecto a la más reciente del flujo, como `24h` |
| `--stream <id>` | Aplica la política a un solo flujo |

Una estrategia puede llevar la política de sus repositorios: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, y `--retention none` la elimina. Las instantáneas que superan sus comprobaciones también están protegidas, consulta [Verificar y reparar](/es/docs/backup-restore-verify).

Una sola instantánea se elimina con `rdc backup snapshots delete my-app <snapshot-id>`, y los datos que solo ella usaba se liberan en la siguiente recolección de basura. Una instantánea de un fork se rechaza bajo el nombre de su aplicación, así que indica el fork, como `my-app:test`. Cuando el repositorio de una instantánea ya no está en la configuración, la elimina una persona en una terminal escribiendo su id. Lo mismo vale para `rdc backup purge --lineage <id>` cuando de la aplicación solo quedan forks.

## Destrucción diferida

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Con una ventana de `D` días (de 0 a 30), el borrado de una instantánea, la purga de un repositorio (`rdc backup purge`) y un cambio de retención que conserva menos esperan `D` días, y se pueden deshacer hasta entonces con `undelete` o `purge --cancel`. Una instantánea borrada sigue pudiendo restaurarse mientras espera, y se avisa de inmediato al propietario y a los administradores. Un cambio que conserva más se aplica al instante. Los bytes se eliminan `D + 7` días después de la solicitud.

Límites: el servidor de cuentas aplica la ventana, no el almacén de objetos, por lo que esto no es almacenamiento WORM. No protege frente a un propietario o administrador que espere a que pase, ni frente a la pérdida del propio almacenamiento cuando hay un único destino.

## Almacenamiento activo y en espera

`rdc backup usage` informa de dos cifras. Activo es lo que las instantáneas conservadas pueden restaurar, y solo eso cuenta para la cuota del plan. En espera es el almacenamiento que ya no nombra ninguna instantánea conservada, retenido durante un periodo de gracia de 7 días antes de borrarse y sin coste.

El almacenamiento en espera tiene un tope del doble de la cuota del plan. Por encima del tope, a un flujo que confirmó hace menos de 60 minutos se le rechaza una subida nueva hasta que se vacíe, y la ejecución cuenta como objetivo incumplido. Un flujo que se ejecuta cada hora o con menos frecuencia nunca se rechaza. `rdc backup reconcile --check` compara el libro de bytes almacenados con el almacén y termina con 1 si hay diferencia.

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Limpieza](/es/docs/pruning)
- [Destinos de copia de seguridad](/es/docs/backup-destinations)
