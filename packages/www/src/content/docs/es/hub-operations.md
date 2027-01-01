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
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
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

El registro continúa cuando se elimina un contenedor y se crea uno nuevo. Limita su tamaño con `logrotate`:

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

Los data-roots por usuario se acumulan en hosts de larga duración. Previsualiza y después elimina aquellos cuyo daemon ya no existe y que son más antiguos que el umbral (30 días por defecto). Las imágenes que contienen también se eliminan:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Para ejecutarlo a diario, programa el segundo comando con el planificador del host, por ejemplo cron. `--max-age` admite horas, días o semanas, como `12h`, `30d` o `2w`, pero no `0`.

## Detener el entorno de un usuario

El [panel](#dashboard) tiene un botón **Stop** en cada entorno. Los usuarios detienen el suyo. Un administrador ve todos los entornos y puede detener cualquiera. Al detener un entorno terminan los procesos en ejecución. El espacio de trabajo y la carpeta personal se conservan, salvo en el [modo efímero](/es/docs/hub-configuration#ephemeral-mode).

Para designar administradores, define `HUB_ADMIN_USERS` en `hub/.env` con sus nombres de usuario, separados por comas, y reinicia el Hub en la máquina:

```bash
sudo systemctl restart rediacc-hub
```

El reinicio no detiene los entornos, y los usuarios siguen con la sesión iniciada.

Root también puede trabajar en la máquina del Hub, sin iniciar sesión. Cuando el Hub escucha en un puerto distinto de 7112, añade `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Eliminar un usuario en el proveedor surte efecto en el siguiente inicio de sesión. `signout` termina el acceso ahora y cierra los terminales abiertos, pero el entorno sigue en ejecución hasta `stop` o hasta que venza el tiempo de inactividad. Cierra la sesión de un usuario antes de detener el entorno, porque la siguiente petición de un usuario con la sesión iniciada vuelve a iniciarlo.

`HUB_ADMIN_USERS`, los tres comandos y `--max-age` en días o semanas necesitan un agente de Rediacc posterior a 4.0.1. `rdc machine setup <machine>` lo actualiza.

## Relacionado

- [Hub](/es/docs/hub)
- [Configuración del Hub](/es/docs/hub-configuration)
- [OAuth del Hub](/es/docs/hub-oauth)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
