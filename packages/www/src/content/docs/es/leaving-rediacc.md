---
title: "Dejar Rediacc"
description: "Llévate cada aplicación con sus datos, sus claves y su configuración, y ejecútala con Docker normal."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: es
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Dejar Rediacc

Estos pasos llevan una aplicación a un servidor Linux sin Rediacc. Mientras tanto, las aplicaciones siguen funcionando en sus máquinas. Haz los pasos 1 y 2 antes de que termine el plan de pago. Sirven para repositorios Docker en el almacenamiento local predeterminado, no para repositorios de Kubernetes ni Ceph. Las instantáneas en un bucket propio solo se pueden leer con una cuenta de Rediacc abierta, así que descárgalas antes.

- El servidor nuevo necesita Docker con Compose y `cryptsetup`. Lleva allí la imagen en una unidad externa o cópiala con `rsync --sparse`.
- La unidad necesita espacio para la imagen, que puede alcanzar el tamaño completo del repositorio. El servidor nuevo necesita además espacio para los archivos extraídos.
- Los comandos usan la etiqueta `latest` y la configuración `rediacc`. Otra etiqueta sustituye a `latest` en los punteros y nombres de archivo. Para otra configuración, añade `--config <name>`; su archivo es `<name>.json`.

## 1. Guardar la configuración y las claves

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` descarga la configuración más reciente y la conserva en este dispositivo. Omítelo si la configuración nunca estuvo en el [almacenamiento de configuración](/es/docs/config-storage).
2. Copia `~/.config/rediacc/rediacc.json` en un lugar seguro. Contiene en texto claro las claves SSH, la clave de disco de cada repositorio y los secretos guardados.
3. Los otros dos comandos muestran la clave de disco de un repositorio, que es el campo `credential`, y sus secretos. Guarda ambos en un gestor de contraseñas. Necesitan un terminal interactivo.
4. Con una contraseña maestra, los secretos del archivo siguen cifrados y los comandos de arriba la piden. `rdc config master-password remove` convierte el archivo en texto claro.

## 2. Copiar la aplicación y sus datos

La aplicación solo está detenida mientras se copia su imagen.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Vuelve a iniciar la aplicación con `rdc repo up my-app`, el último comando de arriba. La copia es `server-1/my-app.latest.<time>.img` en la unidad, y los cambios posteriores no están en ella. Para el traslado definitivo, ejecuta otra vez los dos primeros comandos y deja la aplicación detenida. Cada ejecución escribe su propio archivo. Con `--update` envía solo las diferencias, y la copia nueva sustituye a la anterior.

Para estados anteriores, descarga también las copias de seguridad alojadas. `rdc backup manifests -o json` muestra los identificadores, cada uno con su repositorio y su máquina:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Cada instantánea recibe su propio archivo, `my-app.latest.<snapshot>.img`, así que una sola carpeta sirve para todas. El token y las opciones están en [Descarga de copias de seguridad](/es/docs/backup-download).

## 3. Abrir la copia sin Rediacc

La imagen es un disco Linux cifrado estándar. En cualquier servidor Linux con `cryptsetup`, abre el archivo más reciente e introduce la clave de disco del paso 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` conserva los propietarios de los archivos, que las bases de datos necesitan. Una imagen descargada con `--store` queda directamente en la carpeta indicada con `--to`, sin la carpeta de la máquina.

## 4. Iniciarla con Docker normal

Adapta primero el archivo compose:

1. Añade `ports:` a cada servicio que deba ser accesible. Antes lo hacía el proxy de Rediacc.
2. Sustituye las variables que define Rediacc, como `SERVICE_IP`, `DB_IP` y otros nombres `<SERVICE>_IP`, y `REDIACC_*`. Usa el nombre del servicio para conectar y `0.0.0.0` para escuchar.
3. Sustituye cada variable `REDIACC_SECRET_<KEY>` y, en `secrets:`, cada ruta de archivo que proporciona Rediacc por un `.env` o un archivo de secreto propio de la aplicación.
4. Traslada los volúmenes con nombre. Sus datos están en `.rediacc/docker/data/volumes/<volume>/_data`.
5. Ejecuta a mano lo que `up()` hace en el Rediaccfile antes de iniciar los contenedores.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Lee la salida de `docker compose config` antes de iniciar. Avisa de cada variable sin definir. Compose arranca igualmente y usa un valor vacío, también con un secreto olvidado.

Los nombres de servicio siguen funcionando entre los contenedores. Después apunta el dominio al servidor nuevo, con el proxy inverso que prefieras para HTTPS.

## Qué ocurre cuando termina el plan

| Qué | Tras el final |
|---|---|
| Aplicaciones en marcha | Siguen funcionando y se pueden reiniciar. Consulta [Qué necesita cada operación](/es/docs/subscription-licensing-operations) |
| Renovaciones de licencia | Continúan, sea cual sea el número de máquinas |
| Copias de seguridad alojadas | No se crean nuevas. Se pueden restaurar y descargar durante 30 días y después se eliminan. Llegan recordatorios por correo |
| Copias en un bucket propio | Los archivos siguen en el bucket, pero solo una cuenta de Rediacc abierta puede leerlos. Descárgalos como en el paso 2, con `--from <store-id>` |
| Cuenta cerrada | El propietario puede restaurarla durante 30 días. Después se eliminan la cuenta y sus datos, incluido el almacenamiento de configuración |
