---
title: Operaciones del Hub
description: "Supervisa los entornos del Hub con el panel y el registro de auditoría, y limpia los datos abandonados por usuario."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: es
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Operaciones del Hub

Esta página cubre las tareas del día a día de un Hub en funcionamiento: el panel, el registro de auditoría y la limpieza de datos de usuarios abandonados. Para la instalación, consulta [Hub](/es/docs/hub).

## Panel

Cada usuario tiene un panel en `/_hub/dashboard` en el dominio del Hub. Muestra los entornos en ejecución con su estado y plantilla, enlaces de un clic a cada ruta, temporizadores de inactividad, y el uso de disco y el número de contenedores e imágenes por usuario. Las estadísticas se actualizan cada 30 segundos aproximadamente.

## Registro de auditoría

Cada evento de contenedor o imagen iniciado por un usuario en un daemon por usuario (create, start, stop, destroy, kill, pull, push) se añade como una línea JSON a `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

El registro continúa a través del punto de control y la restauración. Limita su tamaño con `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Limpiar los datos abandonados

Los data-roots por usuario se acumulan en hosts de larga duración. Previsualiza y después elimina aquellos cuyo daemon ya no existe y que son más antiguos que el umbral (30 días por defecto):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Para ejecutarlo a diario, programa el comando con un temporizador de systemd (`OnCalendar=daily`, `Persistent=true`) cuyo servicio ejecute el segundo comando.

## Detener el entorno de un usuario

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Relacionado

- [Hub](/es/docs/hub)
- [Configuración del Hub](/es/docs/hub-configuration)
- [OAuth del Hub](/es/docs/hub-oauth)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
