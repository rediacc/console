---
title: Continuidad bancaria durante el apagón
description: >-
  Mantenga las operaciones bancarias durante cortes de energía con duplicación
  de datos intercontinental.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: es
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
---

> **Cuando se apagan las luces, su negocio permanece encendido.**

**Nota:** Este es un **ejemplo de caso de uso** que demuestra cómo Rediacc puede resolver este problema. Como startup, estos escenarios representan aplicaciones potenciales en lugar de estudios de casos completos.

**Escenario de crisis:** Un apagón masivo afectó a España y Portugal el 28 de abril de 2025, provocado por una línea de transmisión dañada en Francia. El corte de energía derribó la infraestructura de TI crítica, lo que provocó que los principales bancos y empresas de tecnología perdieran el acceso a sus sistemas.

## El problema

La red eléctrica ibérica se enfrentó a una cascada de fallos catastróficos:

* Un **incendio en el suroeste de Francia** dañó una línea de transmisión crítica 
* Los daños provocados por la **desconexión repentina** de las interconexiones transfronterizas 
* España y Portugal quedaron **aislados eléctricamente** de la red europea

**Impacto en las empresas:** 
* Los centros de datos en toda España experimentaron **pérdida de energía inmediata** 
* Los generadores de respaldo no se activaron en varias ubicaciones debido a fallas en el sistema de control. 
* Los sistemas bancarios se desconectaron, impidiendo transacciones en todo el país.

**Desafíos de la infraestructura de TI:** 
* **Los sistemas de respaldo locales** fueron ineficaces ya que estaban ubicados en la misma región afectada 
* **Procedimientos de recuperación de emergencia** dependían del acceso local a servidores físicos 
* **Los planes de continuidad del negocio** no tuvieron en cuenta el corte de energía a nivel nacional que duró más de 4 horas

## Impacto de la crisis

La interrupción del servicio de TI provocó: 
* **Las transacciones financieras se retrasaron** en todo el país
* Los datos críticos de las empresas quedaron inaccesibles durante horas
* Las principales plataformas de comercio electrónico experimentan un cierre total 
* Los sistemas de servicio al cliente fallan en múltiples industrias

## Solución Rediacc

Así podría prepararse un banco con una segunda sede en otro continente:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Duplicación de datos intercontinental** 
* Las copias de las bases de datos bancarias centrales van a centros de datos de Estados Unidos **según un calendario**
* Cada copia es tan antigua como su última ejecución. Los cambios posteriores no están en ella

### 2. **Transición operativa perfecta** 
* Cuando los servidores españoles se quedan sin luz, el equipo **inicia las copias** en los servidores de EE. UU. y apunta el dominio a ellos
* Los clientes ven una interrupción hasta que las copias funcionan y el dominio ha cambiado

### 3. **Continuación del servicio remoto** 
* Los centros de llamadas en países no afectados podrían acceder a los sistemas replicados y seguir atendiendo a los clientes 
* Las aplicaciones de banca móvil seguirían funcionando al conectarse a centros de datos alternativos

## Resultado potencial

**Continuidad del negocio:** 
* Un banco con una copia en otra región puede volver a atender a sus clientes mientras sigue el apagón local

**Continuidad del servicio:** 
* Podría seguir procesando transacciones mientras las instituciones sin una segunda región no podrían hacerlo

**Protección financiera:** 
* Se evitarían las pérdidas por fallos de transacciones que se acumulan por cada hora que un sistema de pagos está caído 
* Los cambios posteriores a la última copia permanecen en los servidores españoles hasta que vuelve la luz
