---
title: Escalado de bases de datos heredadas
description: "Escala bases de datos heredadas sin migrarlas: copia los datos con regularidad a otros servidores y reparte las consultas de lectura."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: es
sourceHash: "2655892f756dd63a"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Su base de datos heredada lo está frenando. Libérate sin romperlo.**

**Nota:** Este es un **ejemplo de caso de uso** que demuestra cómo Rediacc puede resolver este problema. Rediacc es una startup, y estos escenarios son aplicaciones potenciales, no estudios de casos completos.

**Escenario de crisis:** A pesar de escalar los servidores 10 veces con Kubernetes, el rendimiento solo mejoró 2 veces. Los clientes se quejaron de tiempos de consulta lentos, los costos aumentaron sin resultados satisfactorios y la reputación estaba en riesgo.

## El problema

Los servicios de la empresa en el entorno de la nube estaban **luchando por responder**. Como solución, el equipo de software: 
* Realicé **escalado horizontal con Kubernetes** y **aumenté el número de servidores 10 veces** 
* Sin embargo, el rendimiento mejoró **sólo 2 veces**

**Detección de cuellos de botella:** 
* Se entendió que el origen del problema era una **base de datos heredada que no se puede escalar** 
* La base de datos no podría funcionar de forma distribuida como en las arquitecturas modernas.

**Dilema:** 
* Migrar a una base de datos moderna **podría llevar años** → Requirió reescribir código, migración de datos y procesos de prueba 
* La pérdida de costos y tiempo fue inaceptable.

## Impacto de la crisis

* Los clientes se quejan debido a **tiempos de consulta lentos** 
* Los costos del servidor están aumentando, pero **el rendimiento no es satisfactorio** 
* El riesgo de **pérdida de reputación** aumenta en un mercado competitivo

## Solución Rediacc

El ingeniero de sistemas Yüksel utiliza la función de respaldo cruzado de Rediacc:

![Escalado de base de datos heredado](/img/legacy-scaling.svg)

### 1. **Copias de datos periódicas**
* Los cambios en la base de datos heredada se transfirieron a otros servidores **a intervalos de 10 a 15 minutos** 
* **Solo se transfieren los datos modificados**, no toda la base de datos

### 2. **Distribución de consultas** 
* Las consultas de lectura se **distribuyeron a varias máquinas**. En un clúster, Rediacc las reparte. En servidores individuales, la app tiene que enviarlas allí
* Las operaciones de escritura se mantuvieron **en la base de datos principal** para garantizar la coherencia.

### 3. **Escalamiento de bajo costo** 
* La base de datos heredada fue soportada con servidores adicionales **sin ser modificada**
* No es necesario adquirir nuevo hardware → **Los servidores en la nube se alquilaron por horas** para optimizar costos

## Resultado

**Aumento de rendimiento:** 
* Las consultas de lectura se reparten entre varios servidores, así que la base principal responde menos
* Se pueden añadir más servidores para consultas de lectura cuando haga falta

**Control de Costos:** 
* No hubo que reescribir el sistema heredado → **Se preservaron los recursos financieros**

**Ganancia de tiempo:** 
* No hace falta reescribir nada ni pasar a otra base de datos
* Las copias tienen hasta 15 minutos de antigüedad. Sirven para informes y búsquedas, no para consultas que necesitan los datos más recientes
