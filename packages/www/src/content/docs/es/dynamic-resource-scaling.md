---
title: Escalado dinámico de recursos
description: Cree una arquitectura en la nube con flexibilidad ilimitada para capacitación en IA y cargas de trabajo dinámicas.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: es
sourceHash: "916d6f43d17d1a37"
sourceCommit: "d827daeabdb59af00e59890ab4f49b5136912f6d"
---

> **¿Es rígida su arquitectura en la nube? Construya con flexibilidad ilimitada.**

**Nota:** Este es un **ejemplo de caso de uso** que demuestra cómo Rediacc puede resolver este problema. Como startup, estos escenarios representan aplicaciones potenciales en lugar de estudios de casos completos.

**Escenario de crisis:** Los tiempos de entrenamiento de IA **se extendieron 2 o 3 veces**, lo que provocó retrasos en el proyecto. Los ingenieros experimentaron una pérdida significativa de productividad mientras esperaban recursos, lo que amenazó la ventaja competitiva de la empresa.

## El problema

Los ingenieros de software de la empresa están experimentando problemas de rendimiento con los servidores **locales** utilizados para el **entrenamiento del modelo de IA**: 
* Durante el **horario de oficina** (08:00-17:00), las solicitudes del servidor alcanzan el 99% de su capacidad 
* La capacitación que requiere una alta potencia de procesamiento hace que el hardware **sea insuficiente**

**Buscar solución:** 
* El costo de actualización del servidor **no se considera adecuado** debido a **6 a 7 horas de uso diario** 
* Aunque se considera la migración a la nube, el **costo de transferencia de datos** y las **dificultades de sincronización** son obstáculos

## Impacto de la crisis

* Los tiempos de entrenamiento de IA **se extienden 2-3 veces**, los proyectos se retrasan 
* Los ingenieros experimentan **pérdida de productividad** mientras esperan recursos 
* La empresa enfrenta el riesgo de **perder gradualmente su ventaja competitiva**

## Solución Rediacc

El ingeniero de sistemas Yüksel desarrolla **un modelo híbrido** con Rediacc:

![Escalado de nube híbrida](/img/hybrid-cloud-scaling.svg)

### 1. **Migración instantánea a la nube** 
* Durante el horario de oficina, los servicios locales se clonan en la nube **con todos los datos y configuraciones** 

### 2. **Escalado dinámico** 
* Se alquilan servidores en el entorno de la nube **tanto como sea necesario para la capacitación en IA** 
* La capacidad de cálculo crece con el número de servidores alquilados

### 3. **Sincronización nocturna** 
* Al final de la jornada laboral, el equipo **trae la copia de la nube** de vuelta al entorno local
*Los ingenieros que trabajan de noche continúan sus operaciones con **datos actualizados**

## Resultado

**Ventaja de costos:** 
* Los servidores en la nube se alquilan **por horas**, solo mientras hacen falta
* Se eliminó la necesidad de actualizar los servidores locales **

**Aumento de rendimiento:** 
* El entrenamiento se ejecuta en servidores alquilados y ya no espera a los locales
* Los ingenieros ya no esperan un servidor libre en horario de oficina

**Trabajo flexible:** 
* La copia traída sustituye a la local, así que se trabaja **en un solo lado a la vez**
* El turno de noche trabaja con **el estado de la última transferencia**
