---
title: Copias de seguridad de nivel crítico
description: Declara un objetivo de protección para un repositorio que debe perder minutos y no un día, deja la aplicación en reposo con un hook y ajusta el tamaño de celda.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: es
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Copias de seguridad de nivel crítico

Un repositorio que debe perder minutos y no un día declara un objetivo de protección. Las instantáneas se ejecutan entonces con una cadencia corta, solo se suben las celdas modificadas y la cuenta vigila el objetivo.

## Declarar un objetivo

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mide cuánto cambia el repositorio con `rdc backup churn`. El resultado da una proyección y una recomendación de tamaño de celda.
2. Declara el objetivo de un repositorio con `--repo-rpo <repo>=<duration>`, o de todos los repositorios que cubre la estrategia con `--rpo <duration>` (mínimo `5m`; `none` lo borra).
3. Lee la estimación de coste mensual que imprime el comando. Un repositorio sin medición se rechaza hasta que se haya ejecutado `churn` o se pase `--no-estimate`. `--dry-run` muestra el cambio sin escribirlo.

El objetivo es una ventana de pérdida: el tiempo entre el último cambio que una restauración puede recuperar y un fallo, incluido el tiempo de subida. Una ejecución que termina más tarde que el objetivo cuenta como fallo aunque la instantánea haya salido bien. `rdc machine health` muestra la cifra alcanzada junto al objetivo.

Un repositorio sin cambios registra una ejecución `unchanged` en lugar de una instantánea nueva. Cada ejecución tiene un plazo, de modo que una ejecución colgada se mata y cuenta como fallo. Los repositorios de una misma máquina comparten una única plaza de ejecución.

## Alertas de objetivo incumplido

Un flujo con objetivo envía su propia alerta cuando su siguiente ejecución está retrasada o sus tres últimas ejecuciones fallaron, como máximo una vez por flujo cada 6 horas. La alerta nombra el objetivo, la cifra alcanzada y el motivo. La detección se ejecuta cada hora, así que una alerta puede retrasarse hasta una hora respecto al fallo. Un flujo sin objetivo se queda en el resumen diario.

## Hook previo a la copia

Un repositorio puede dejar en reposo su aplicación alrededor de la congelación con dos funciones opcionales del Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

En una ejecución en caliente, se ejecuta `backup_prepare`, se congela el sistema de archivos y `backup_finish` se ejecuta siempre después, incluso tras un prepare fallido. La subida empieza solo cuando `backup_finish` devuelve, de modo que la aplicación nunca queda retenida durante la subida. Cada función tiene por defecto un límite de 30 segundos (300 como máximo) y se mata al superarlo. Una instantánea que usó el hook se registra como `app-quiesced`, y una sin él como `crash-consistent`. Una ejecución en frío nunca usa el hook.

El hook es código del repositorio y se ejecuta sin las credenciales de la copia de seguridad. Un hook que falla o agota el tiempo se registra y se notifica, y un finish que agotó el tiempo alerta de inmediato porque la aplicación puede seguir en reposo.

## Tamaño de celda

La celda predeterminada es de 4 MiB. Un repositorio con escrituras pequeñas y dispersas, como un almacén de correo, sube muchos menos bytes con 1 MiB, mientras que las escrituras grandes y agrupadas no ganan nada con una celda menor. `rdc backup churn` recomienda un tamaño, y `--repo-cell-size mail=1M` lo aplica en `strategy set`.

Cambiar el tamaño de celda vuelve a sembrar el repositorio: todas las celdas se suben de nuevo, se cobran como activas hasta que la retención descarta la cadena antigua, y los forks de la cuadrícula antigua dejan de deduplicarse. Una ejecución programada nunca cambia la cuadrícula por sí sola. Se rechaza un tamaño que partiría la imagen en más de 262.144 celdas.

## Relacionado

- [Retención y almacenamiento](/es/docs/backup-restore-retention)
- [Copias de seguridad programadas](/es/docs/backup-restore-schedules)
- [Verificar y reparar](/es/docs/backup-restore-verify)
