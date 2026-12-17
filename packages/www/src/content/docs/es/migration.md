---
title: Guía de migración
description: "Mueve un proyecto existente, con sus archivos, servicios Docker y bases de datos, a un repositorio cifrado de Rediacc."
category: Guides
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: es
sourceHash: "5e57054e217a547b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Guía de migración

Un proyecto existente, tanto en un servidor tradicional como en una máquina de desarrollo, pasa a un repositorio cifrado en seis pasos: crear el repositorio, subir los archivos, corregir la propiedad, añadir un Rediaccfile, adaptar el archivo compose e iniciar los servicios. Los requisitos previos son la [CLI rdc](/es/docs/installation) instalada y una máquina que haya pasado por la [Configuración de la máquina](/es/docs/setup).

## 1. Crear un repositorio

Dimensiónalo para el proyecto más las imágenes de Docker y los datos de los contenedores.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Un repositorio detenido se puede ampliar con `rdc repo resize`, y uno en ejecución con `rdc repo expand`.

## 2. Subir los archivos

Monta el repositorio sin iniciar servicios, previsualiza la transferencia y después sube.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Las sincronizaciones posteriores que deban coincidir exactamente con el directorio local añaden `--mirror`, que elimina los archivos remotos que no existen en local. Ejecútalo antes con `--dry-run`. Hay más opciones en [Herramientas](/es/docs/tools).

## 3. Corregir la propiedad de los archivos

Los archivos subidos llevan la propiedad del usuario local. Los archivos del repositorio tienen un único propietario común, de modo que VS Code, las terminales y las herramientas tienen el mismo acceso. Este comando lo aplica:

```bash
rdc repo admin ownership my-project
```

Cuando existen contenedores de Docker, el comando detecta sus directorios de datos escribibles y los omite, porque servicios como MariaDB o Nextcloud son propietarios de sus archivos con sus propios usuarios.

- Ejecútalo después de la subida.
- Ejecútalo de nuevo tras el primer `repo up` cuando haya que excluir directorios de datos. Antes de que se hayan ejecutado los contenedores, no se excluye nada, y los contenedores recrean sus datos en el primer arranque.
- `--uid <uid>` elige otro propietario para archivos heredados. Mantén el valor predeterminado en los repositorios nuevos.

## 4. Añadir un Rediaccfile

El `Rediaccfile` en la raíz del proyecto define cómo se inician y se detienen los servicios.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Usa `renet compose --`, nunca `docker compose` ni `sudo docker`. El envoltorio añade la red del host, las direcciones por servicio y el descubrimiento de servicios en los que se apoyan los repositorios, y un `docker compose` a secas se rechaza durante la validación. Además, `sudo` descarta `DOCKER_HOST`, lo que envía los contenedores al daemon del sistema. Los detalles del ciclo de vida están en [Servicios](/es/docs/services).

## 5. Adaptar el archivo compose

Elimina las asignaciones `ports:` y `network_mode`, y conecta los servicios por nombre. Los detalles y un ejemplo de antes y después están en [Migrar archivos compose](/es/docs/migration-compose).

## 6. Iniciar los servicios

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` monta el repositorio, inicia su daemon de Docker y ejecuta `up()` de los Rediaccfile. Para iniciar los servicios automáticamente tras un reinicio del servidor, ejecuta `rdc repo admin autostart enable my-project`, que guarda una clave en el servidor, de modo que cualquiera con root puede montar el repositorio. Consulta [Servicios](/es/docs/services-autostart).

## Bases de datos y dependencias

Para los proyectos con base de datos, como WordPress con MariaDB o una API con Redis, sube los archivos, ejecuta `repo up` para que los contenedores creen sus directorios de datos y después aplica la corrección de propiedad. Omite `node_modules` en la subida e instala las dependencias en `up()`.

## Solución de problemas

| Síntoma | Solución |
|---------|-----|
| Permiso denegado tras la subida | Ejecuta `rdc repo admin ownership my-project` |
| Un contenedor dejó de funcionar tras la corrección de propiedad | Detén con `rdc repo down`, elimina el directorio de datos de ese contenedor y ejecuta `rdc repo up`; el contenedor lo recrea |
| Un contenedor no arranca | Lee `rdc repo logs my-project -c <container>` y confirma que el servicio se inició mediante `renet compose` |

## Relacionado

- [Migrar archivos compose](/es/docs/migration-compose)
- [Servicios](/es/docs/services)
- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
