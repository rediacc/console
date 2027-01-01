---
title: Inicio automático y recuperación
description: Cómo el inicio automático levanta los repositorios en el arranque, cómo el reconciliador periódico recupera los que caen más tarde y cómo inspeccionar el estado de la recuperación.
category: Guides
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: es
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Inicio automático y recuperación

Los repositorios con el inicio automático activado se levantan solos en el arranque. Si alguno cae después, un reconciliador periódico lo recupera, sin avisos ni reinicios manuales. Cómo activar y desactivar el inicio automático se explica en [Servicios: inicio automático en el arranque](/es/docs/services-autostart).

## Cómo funciona el inicio automático

Al activar el inicio automático se añade un archivo de clave aleatorio como segundo método de desbloqueo del volumen cifrado del repositorio, de modo que la máquina lo monta sin la clave de disco. La clave de disco sigue funcionando igual. En el arranque, la unidad `rediacc-autostart.service` monta cada repositorio con inicio automático, arranca su daemon de Docker y ejecuta el hook `up()` del Rediaccfile. Al apagar, ejecuta `down()`, detiene Docker y cierra los volúmenes.

> **Nota de seguridad:** el archivo de clave abre el repositorio sin la clave de disco. Cualquiera con root en la máquina puede montar los repositorios con inicio automático. Sopesa eso frente al modelo de amenazas antes de activar el inicio automático en repositorios sensibles.

Los repositorios creados antes de que existiera el desbloqueo rápido con archivo de clave pagan una derivación de clave de varios segundos en cada montaje. Convertirlos es una tarea del operador en la máquina, con el repositorio desmontado.

## El reconciliador periódico

El inicio automático del arranque se ejecuta una vez por arranque, y el vigilante del router solo reinicia los contenedores dentro de un repositorio montado con un daemon de Docker en marcha. El reconciliador cubre el resto. La unidad `rediacc-autostart-reconcile.timer` se activa cada 3 minutos aproximadamente y comprueba cada repositorio con inicio automático:

1. ¿Está montado el volumen?
2. ¿Está en marcha su daemon de Docker?
3. ¿Están levantados sus servicios?

Cuando una comprobación falla, el reconciliador monta el volumen, arranca el daemon y ejecuta `up()`, usando el archivo de clave. Se omiten los repositorios sanos, los que pertenecen a una [copia de seguridad en frío](/es/docs/backup-restore-cold) en curso y los que están en su ventana de espera.

| Capa | Se ocupa de |
|-------|---------|
| Vigilante del router | Un contenedor que cayó dentro de un repositorio sano |
| Reconciliador | Un repositorio cuyo volumen o daemon de Docker desapareció |

## Espera creciente y marcadores de fallo

Un repositorio que no logra recuperarse se reintenta con retrasos crecientes.

| Número de fallos | Espera antes del siguiente intento |
|---------------|------------------------------|
| 1 | 1 minuto |
| 2 | 2 minutos |
| 3 | 5 minutos |
| 4 | 15 minutos |
| 5 | 30 minutos |
| 6 y posteriores | 60 minutos |

Tras 5 fallos consecutivos, el reconciliador escribe un archivo marcador y registra un error. El marcador sobrevive a la rotación de registros y significa que el repositorio necesita la atención de un operador. La recuperación automática continúa, con un intento cada 60 minutos. Una recuperación correcta elimina el marcador.

Causas habituales:

- Una licencia del repositorio no fiable o caducada.
- Un archivo de clave borrado, que no deja forma de montar sin la clave de disco.
- Un Rediaccfile defectuoso, como un error de sintaxis o un `up()` que siempre falla.

## Inspeccionar la recuperación

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Cada archivo marcador lleva el nombre del GUID de un repositorio. Asócialo con un nombre mediante `rdc repo list`. Una vez corregida la causa, el siguiente intento llega en un plazo de 60 minutos. Para volver a intentarlo en el siguiente disparo del temporizador, borra el marcador y la espera guardada:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Relacionado

- [Servicios: inicio automático en el arranque](/es/docs/services-autostart)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
