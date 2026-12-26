---
title: "Copias de seguridad que solo copian lo que cambió"
description: "Haz una copia diaria de una base de datos grande y guarda solo los datos que cambiaron desde la última ejecución."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: es
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Copia cada día, solo lo que cambió.**

**Nota:** Este es un **ejemplo de caso de uso** que muestra cómo Rediacc hace copias de seguridad de una base de datos grande. Somos una startup sin clientes de pago todavía, así que trátalo como un escenario para el que hemos diseñado el producto, no como un estudio de caso terminado. Un tamaño así necesita un pedido Enterprise que lo permita: sin él, una app puede contener hasta 1 TB.

## El problema

Mehmet gestiona DevOps en una empresa de comercio electrónico. El equipo hace cada día una **copia completa** de su base de datos de 10 TB.

**Donde el enfoque antiguo falla:**
* Cada copia completa lee, envía y guarda **los 10 TB de nuevo**
* El almacenamiento se llena, aunque de un día a otro cambia poco
* Una copia tarda horas y se solapa con el horario de trabajo

## Impacto de la crisis

* Los costos de almacenamiento se volvieron **insostenibles** para el presupuesto de TI 
* Las ventanas de respaldo excedieron el tiempo de mantenimiento disponible 
* El rendimiento del sistema se degrada durante las operaciones de copia de seguridad 
* El riesgo de pérdida de datos aumentó debido a copias de seguridad incompletas

## Solución Rediacc

Mehmet encontró Rediacc. Con él:

![Diagrama de copia de seguridad](/img/backup-optimization.svg)

### Tecnología de copia de seguridad inteligente 
* Cada copia de seguridad se puede restaurar como una **copia completa**, pero solo se almacenan físicamente **los datos modificados**
* Por ejemplo, si hay **cambios diarios promedio de 100 GB** en una base de datos de 10 TB, el sistema **registra solo esos 100 GB** 
* Cada instantánea se **restaura directamente**, sin una cadena de incrementos. Los secretos guardados en Rediacc no vuelven con ella y se definen de nuevo con `rdc repo secret set`

### Ventajas clave

**1. Ahorro de costos** 
* Con **100 GB** de cambios diarios, un mes de copias diarias añade **unos 3 TB** a los 10 TB iniciales, en lugar de **300 TB** de copias completas diarias

**2. Funciona con cualquier stack**
* Rediacc hace copia de seguridad del disco completo de un repositorio, así que funciona con cualquier base de datos que se ejecute en él, por ejemplo **MySQL, PostgreSQL, MongoDB** o SQL Server
* No es necesario **conocimiento separado** para diferentes sistemas

**3. Ciclos más rápidos, menos hardware**
* Las copias posteriores suben solo lo que cambió, así que tardan menos que la primera
* En este ejemplo, cada copia posterior transfiere **un 99 % menos de datos** que una copia completa (100 GB en lugar de 10 TB)

## Resultado

Con Rediacc, el equipo:
* Ocupa **unos 13 TB** tras un mes en este ejemplo, en lugar de 300 TB
* Procesos estandarizados de copia de seguridad y restauración. 
* Satisfizo todas sus necesidades con **una solución única** para diferentes sistemas de bases de datos
