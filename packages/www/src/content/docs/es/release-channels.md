---
title: Canales de versiones
description: "En qué se diferencian Edge y Stable, y qué canal usar."
category: Concepts
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: es
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc distribuye las actualizaciones de la CLI a través de dos canales, **Stable** y **Edge**. Ambos se conectan al mismo producto, así que una cuenta, su plan y sus límites son idénticos en cualquiera de los dos. Los canales se diferencian solo en lo pronto que una versión llega a una instalación.

## Comparar los canales

| | Stable | Edge |
|---|---|---|
| **Cadencia de despliegue** | Tras 7 días de maduración en Edge | Cada fusión en main |
| **Ideal para** | Producción y cargas de pago | Acceso anticipado y evaluación |
| **Contrapartida** | Las funciones más nuevas llegan hasta 7 días después | Código más reciente y menos probado |
| **Planes, límites, cuenta y datos** | Iguales | Iguales |

Edge es el canal predeterminado: los scripts de instalación y `rdc update` lo usan salvo que se elija un canal o ya esté guardado en la configuración. La producción y las cargas de pago seleccionan Stable. Las correcciones críticas urgentes pueden publicarse en Stable sin esperar a la maduración.

## Cómo funciona la promoción

1. Cada fusión en main se publica de inmediato en Edge.
2. Tras 7 días en Edge, la versión se promueve a Stable.
3. Una corrección crítica urgente puede ir a ambos canales a la vez.

Así, Stable va como máximo 7 días por detrás de Edge, y la maduración detecta las regresiones antes de que lleguen a él.

## Un producto, dos canales

Una cuenta vive en su región de datos (`eu.rediacc.cloud`, `us.rediacc.cloud` o `asia.rediacc.cloud`) sea cual sea el canal que se use. Cambiar de canal nunca afecta a la cuenta, a sus datos ni a su suscripción. Consulta [Regiones de datos](/es/docs/data-regions).

## Cambiar de canal

La CLI usa el canal elegido en la instalación. Los comandos de instalación, la configuración de los gestores de paquetes y las etiquetas de Docker de cada canal están en [Instalación](/es/docs/installation). Para cambiar una CLI ya instalada:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Política de versiones

El administrador root de un despliegue fija en **/account/admin/version-policy** las versiones de cliente más antiguas que acepta el servicio, de modo que una versión se puede retirar sin esperar a que se actualicen todas las instalaciones. Cada tipo de cliente (CLI, escritorio y web) tiene su propia fila.

1. **Añadir** con el nombre del tipo de cliente, junto a **Añadir política para:**, abre una fila nueva para un tipo de cliente que no la tiene.
2. **Edit** define la **Min Version**, por debajo de la cual el servicio rechaza al cliente, y la **Warn Version**, por debajo de la cual se avisa al cliente de que actualice.
3. **Guardar**, o **Añadir** en una fila nueva, registra el cambio con la hora y el administrador que lo hizo.

## Relacionado

- [Instalación](/es/docs/installation)
- [Regiones de datos](/es/docs/data-regions)
