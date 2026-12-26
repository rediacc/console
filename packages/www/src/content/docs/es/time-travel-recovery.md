---
title: Recuperación del viaje en el tiempo
description: "Recupere datos borrados hace semanas a partir de instantáneas del repositorio, incluso después de que las copias de seguridad normales ya los hayan descartado."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: es
sourceHash: "e627d20115d988d3"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Cuando otros pierden datos para siempre, tú puedes viajar en el tiempo.**

**Nota:** Este es un **ejemplo de caso de uso** que muestra cómo Rediacc maneja este tipo de problema. Rediacc es una startup. Son escenarios realistas para los que el producto fue diseñado, no estudios de caso completos.

**Escenario de crisis:** Un empleado recién contratado **borró accidentalmente** filas críticas de la base de datos en producción hace 3 semanas. El sistema de respaldo solo conserva 2 semanas de historial. Con una configuración normal, esos datos se pierden para siempre.

## El problema

Mehmet gestiona la base de datos de una gran plataforma de comercio electrónico. Una mañana los clientes empiezan a quejarse de que registros de pedidos anteriores **no son visibles**. Investiga. Un ingeniero recién contratado había **borrado accidentalmente** filas críticas de la base de datos en producción hace 3 semanas, **conectándose a la base de datos en producción en lugar del entorno de prueba**. El error clásico que todo DBA ha cometido alguna vez o ha visto cometer a un junior.

**Sistema de respaldo existente:**
* Las copias de seguridad completas se realizan una vez por semana
* **Las copias de seguridad incrementales** se registran diariamente

**El dilema:** la eliminación ocurrió **antes de la copia de seguridad más antigua que se conserva**, por lo que los datos perdidos no están en ningún archivo de copia de seguridad. Las copias de seguridad diarias contienen **solo los cambios de las últimas 2 semanas**, por lo que **las filas eliminadas no se pueden recuperar**.

## Impacto de la crisis

Debido a la pérdida de datos:
* La empresa **no puede procesar las solicitudes de reembolso** de sus clientes
* Se producen inconsistencias en el sistema de pago
* Las quejas se difunden rápidamente en las redes sociales

**Resultados:**
* El equipo de atención al cliente está bajo **intensa presión**
* La reputación de la empresa está **rápidamente dañada**
* La recuperación manual de datos devuelve **solo una parte de los datos**

**Desafío adicional:**
* Para reducir los costos de almacenamiento, la empresa mantiene **solo las últimas 2 semanas de copias de seguridad**
* Los datos eliminados no están en las **copias de seguridad recientes**

## Solución Rediacc

Esta es la configuración de máquina del tiempo que Mehmet construye con Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Instantáneas**
* Una estrategia de copia de seguridad toma una instantánea del repositorio cada hora, y una política de retención conserva las instantáneas durante más de 3 semanas
* Estas instantáneas también cubren los momentos justo antes de que se eliminaran los datos

### 2. **Regresando en el tiempo**
* Mehmet elige un momento justo anterior a la eliminación con `rdc backup restore --at`
* La instantánea de hace 3 semanas se restaura con un nombre nuevo, junto a la base de datos en producción. El tiempo que tarda depende de su tamaño

### 3. **Recuperación completa**
* La copia restaurada aún contiene las filas eliminadas. Mehmet las copia de vuelta a la base de datos en producción
* Una restauración no recupera los secretos guardados en Rediacc. Mehmet vuelve a definir los que necesita la copia con `rdc repo secret set`

## Resultado

* Las filas eliminadas están **de vuelta en la base de datos en producción**
* La base de datos en producción **siguió funcionando** durante la restauración
* Cada instantánea horaria guardó **solo los datos que habían cambiado**
