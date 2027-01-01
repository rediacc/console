---
title: Límites y cuota de las copias de seguridad
description: Límites de concurrencia, retención y cuota de almacenamiento de las copias de seguridad de Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: es
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# Límites y cuota de las copias de seguridad

Las copias de seguridad están limitadas por reglas de concurrencia, por la política de retención y por una cuota de almacenamiento por suscripción.

## Límites

| Límite | Valor |
|---|---|
| Instantáneas por repositorio | Sin límite más allá de la cuota de almacenamiento. Cada instantánea se restaura de forma independiente |
| Instantáneas simultáneas de un repositorio | 1. Una segunda ejecución se omite, no se pone en cola. Vuelve a ejecutarla después |
| Instantáneas en frío simultáneas | 1 por datastore. Un segundo `rdc backup snapshot --cold` se rechaza de inmediato y no detiene nada |
| Frecuencia de copia | Sin intervalo mínimo. Limita la velocidad de subida con `rdc backup strategy set <name> --bwlimit "6M"` |
| Copia entre máquinas | Compatible. El destino necesita espacio suficiente en el datastore |

## Retención

Declara la retención con `rdc backup retention set` y las opciones `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` o `--keep-within`. La retención se aplica en el servidor. Previsualiza una política con `rdc backup retention preview`. `rdc backup retention clear` elimina la política, y vuelve a aplicarse el valor predeterminado del plan o del servidor. Cada plan tiene su propio máximo para estos valores.

## Cuota de almacenamiento

Las instantáneas van al almacén de fragmentos alojado, que se mide por suscripción en **bytes únicos físicos almacenados**: lo que se conserva tras la deduplicación. Las instantáneas que comparten datos, y los repositorios de una misma familia de forks, cuentan esos datos una sola vez. La cuota de cada plan está en la [página de precios](/es/pricing). Una suscripción puede tener su propia excepción, así que comprueba la cifra real:

```bash
rdc backup usage
```

Las cuentas registradas (gratuitas) no tienen almacenamiento alojado y hacen la copia en su propio almacén S3.

La cuota se comprueba antes de mover datos. Una instantánea que la superaría se rechaza cuando la máquina pide subirla. Llegar exactamente a la cuota está permitido, y un byte más se rechaza. Las subidas en curso cuentan como usadas. Superar la cuota nunca elimina nada: se detienen las subidas nuevas y las instantáneas existentes se conservan.

## Cuando una suscripción caduca

El almacenamiento de copias pasa a solo lectura. Las instantáneas existentes siguen siendo legibles, y no se sube ninguna nueva. Cuando termina un plan de pago y la cuenta pasa al plan Gratis, los datos se conservan al menos **30 días** y después se eliminan. Cuando una suscripción caduca sin ese cambio, los datos se conservan **60 días**. Una suspensión por sí sola no elimina nada. Un reembolso de la suscripción pone en pausa la eliminación.

Las copias entre máquinas hechas con `rdc repo push` no usan esta cuota. Llegan al datastore de destino y están limitadas por su espacio libre.

## Relacionado

- [Destinos de copia de seguridad](/es/docs/backup-destinations)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Límites y cuotas](/es/docs/limits)
