---
title: Descarga de copias de seguridad
description: Copia la imagen cifrada de un repositorio en un directorio local o en una unidad externa, conserva un archivo por instantánea o reconstrúyela desde el almacén de copias sin ninguna máquina.
category: Guides
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: es
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Descarga de copias de seguridad

`rdc backup download` guarda una copia de la imagen cifrada de un repositorio en un directorio local o en una unidad externa. La copia es el mismo texto cifrado que está en la máquina, y la clave de disco que lo abre permanece en la configuración, así que el registro en el [almacenamiento de configuración](/es/docs/config-storage) es la forma de mantenerla a salvo. Sin la clave de disco no se puede abrir la imagen.

## Descargar desde una máquina

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Monta la unidad. `--to` debe ser un directorio existente y con permiso de escritura, y nunca se crea.
2. Ejecuta el comando. Cada ejecución toma una instantánea temporal del repositorio, envía las diferencias con rsync y compara un sha256 con la instantánea de la máquina.
3. Encuentra la imagen en `<machine>/<name>.<tag>.<time>.img`, con un archivo `.state.json` al lado.

Cada ejecución escribe su propio archivo, así que las copias anteriores se conservan. Para ahorrar transferencia y espacio, añade `--update`: la ejecución convierte entonces la copia anterior más reciente en la nueva instantánea mediante un delta de rsync, y el destino necesita espacio para una copia, no para dos. La copia anterior deja de existir y la salida nombra ambas instantáneas. `--update <file>` elige otra copia. Primero se comprueba el espacio libre.

Opciones útiles: `--all -m <machine>` copia todos los repositorios grand de la máquina (`--include-forks` añade los forks), `--bwlimit <rate>` limita el ancho de banda (`100Mbps`, `12.5M`), `--checkpoint` congela antes el repositorio, `--retries <n>` fija los reintentos tras un fallo de red (3 por defecto), `--skip-verify` omite la comparación sha256 y `--skip-space-check` avisa en lugar de rechazar cuando el espacio libre puede ser escaso.

### Ejecuciones interrumpidas

El archivo de estado registra `status`, que permanece en `incomplete` (no utilizable) hasta que se verifica una ejecución. Tras una interrupción, ejecuta de nuevo el mismo comando. Solo se envían las diferencias, y termina con 0 cuando el estado pasa a `complete`.

### Requisitos y unidades

La transferencia necesita rsync 3.1.3 o posterior en local, sin alternativa SFTP. En macOS ejecuta `brew install rsync`, porque el openrsync incluido no puede ejecutarla. En Windows, instala MSYS2 con rsync o usa la aplicación de escritorio. FAT32 no admite un archivo de más de 4 GiB, y la ejecución se rechaza. exFAT sin soporte de archivos dispersos almacena el tamaño aparente completo.

## Descargar desde el almacén de copias

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` reconstruye la imagen a partir del almacén de fragmentos sin intervención de ninguna máquina. Admite exactamente un nombre de repositorio y ninguna de las opciones de descarga desde máquina anteriores, porque la obtención desde el almacén verifica cada fragmento y se reanuda sola.

- **Token.** `REDIACC_TOKEN` necesita los ámbitos `backup:read` y `backup:restore`. Un inicio de sesión de la CLI nunca incluye `backup:restore`, así que crea el token en la página API Tokens del portal, en un equipo, como propietario o administrador de la organización.
- **Instantánea.** Se obtiene la más reciente del repositorio indicado. Un fork tiene sus propias instantáneas, así que indícalo como `name:tag`. `--at <time|snapshot>` elige otra, y `--from <storeId>` lee un [almacén](/es/docs/backup-destinations) concreto.
- **Script.** Cuando las copias de seguridad del repositorio proceden de dos máquinas y `rdc` no puede saber a cuál se refiere el comando, se rechaza el script. Indica la máquina una vez, como `mail@<machine>`, y el mismo comando funciona cada noche. Para una máquina que no está en la configuración, el rechazo muestra un código que se usa en lugar de su nombre.
- **Reanudación.** Una obtención interrumpida conserva la copia parcial, y el mismo comando continúa.

La imagen se escribe en `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` es la hora UTC y el id corto de la instantánea, así que cada instantánea conserva su propio archivo y una descarga nunca modifica otra. Fuera de Linux permanece cifrada y no se puede abrir en local, así que envíala a una máquina Linux con `rdc backup upload`.

Para ahorrar transferencia y espacio, `--update <file>` convierte una imagen anterior del mismo directorio en la instantánea descargada. La imagen anterior deja de existir y la salida nombra ambas instantáneas.

## Subir una copia de vuelta

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` envía una imagen descargada a una máquina y la registra como un repositorio nuevo. La transferencia se reanuda tras una interrupción, y la máquina comprueba el sha256 y confirma que la imagen es un repositorio cifrado válido antes de colocarla. El archivo de estado junto a la imagen aporta la clave de disco, o `--from-repo <name>` nombra el repositorio que la aporta si el archivo se ha perdido. Otras opciones: `--as <name>` da nombre al repositorio, `--datastore <name>` elige el datastore, `--up` lo inicia, `--bwlimit` y `--retries` equivalen a los de la descarga, y `--skip-verify` omite la comparación sha256.

Una imagen subida devuelve datos propios del cliente. Su primera licencia nunca espera por el número de máquinas, aunque el repositorio arranque días después o desde otro equipo con la misma configuración. Si la cuenta no conoce el repositorio del que se copió la imagen, la licencia cuenta como trabajo nuevo, y `rdc` lo indica antes de la transferencia. Un `rdc` más antiguo que cambie la configuración antes de esa primera licencia pierde el origen, y la licencia cuenta entonces como trabajo nuevo: conviene actualizar primero cada `rdc` que use la configuración.

## Instantáneas de transferencia obsoletas

Una transferencia interrumpida bruscamente puede dejar su instantánea. `rdc machine prune <machine>` la elimina (`--dry-run` lista primero).

## Relacionado

- [Copia de seguridad y restauración](/es/docs/backup-restore)
- [Copias entre máquinas](/es/docs/backup-restore-machine-copy)
- [Limpieza](/es/docs/pruning)
