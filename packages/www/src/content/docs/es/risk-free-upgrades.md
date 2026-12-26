---
title: Actualizaciones sin riesgos
description: "Prueba actualizaciones de bases de datos sin riesgo con forks instantáneos, copias de seguridad programadas y una promoción."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: es
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Pruébalo todo. No arriesgues nada. Actualice con confianza.**

Nota rápida: Rediacc aún no tiene clientes en producción. Este es un ejemplo de caso de uso que muestra cómo la arquitectura maneja este escenario en la práctica, no un estudio de caso de una implementación real. Un tamaño así necesita un pedido Enterprise que lo permita: sin él, una app puede contener hasta 1 TB.

**Escenario de crisis:** Durante una actualización de la base de datos, se produjo un **error inesperado** que impidió volver a la versión anterior o continuar con la nueva. Los clientes no podían acceder a los sistemas, y más de 5000 empleados no podían trabajar. La única salida fue una restauración completa del sistema, lo que costó horas de tiempo del ingeniero mientras el negocio estuvo sin funcionar.

## El problema

Mehmet gestiona bases de datos en producción que su equipo no puede permitirse desconectar. Hoy está actualizando una **base de datos PostgreSQL de 100 TB de la versión 13 a la 14**. Su plan:

1. **Realice una copia de seguridad** → Sin embargo, la copia de seguridad demora **varios días** debido al tamaño de los datos.
2. **Realice la actualización el fin de semana** → Se notifica a los departamentos de una interrupción el **sábado 01:00-05:00**

## Impacto de la crisis

* Se produce un **error inesperado** durante la actualización
* La base de datos **no puede volver a la versión anterior ni pasar a la nueva versión**
* Incluso los equipos de soporte externos no pueden resolver el problema.

**Impactos:**
* Los clientes **no pueden acceder a los sistemas de pago y pedido**
* Los empleados de la empresa (**5000+ personas**) no pueden trabajar
* Comienza la **pérdida de reputación** y aumentan las quejas

**Solución temporal:**
* La última copia de seguridad se carga en **un nuevo servidor** → **El costo del hardware se duplica**
* Los datos de los jueves y viernes están **solo en el entorno en vivo**, por lo que se produce una pérdida de datos
* **Se crean dos bases de datos con diferentes versiones** → Aumentan las inconsistencias

## Solución Rediacc

Aquí es lo que cambia con Rediacc:

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Clonación instantánea**
* Se crea un **clon de la base de datos de 100 TB en cuestión de segundos**
* Las pruebas de actualización se realizan **sin afectar el sistema en vivo**

### 2. **Copias de seguridad programadas**
* Una [estrategia de copias de seguridad](/es/docs/backup-restore-schedules) por hora conserva un punto de restauración para cada hora, y cada ejecución sube solo las celdas que cambiaron
* Un paso fallido del ensayo se repite desde un fork nuevo; las copias son los puntos de restauración del sistema en vivo, no un registro de qué paso falló

### 3. **Promoción**
* Si la actualización falla en el fork, **el entorno en vivo no se ve afectado**
* Si tiene éxito, `rdc repo promote` intercambia los datos del fork bajo la identidad del repositorio en vivo y conserva los datos antiguos como un fork de respaldo, de modo que una promoción de ese fork lo revierte
* La promoción detiene ambos repositorios durante el intercambio, y las escrituras que el sistema en vivo recibió después del fork no están en los datos promovidos, salvo que la actualización se repita en el repositorio en vivo o se congelen antes las escrituras (`rdc repo freeze`)

## Resultado

**Ahorro de tiempo y costos:**
* Una copia completa para ensayar tardó **segundos en lugar de una copia de respaldo de varios días**; la primera copia de 100 TB sigue tardando lo que tarde la subida

**Actualización sin riesgos:**
* Los errores se encontraron primero en el fork, **antes de tocar el sistema en producción**

**Inactividad breve y planificada:**
* La única interrupción es la parada y el intercambio de la promoción, en lugar de una ventana de fin de semana
