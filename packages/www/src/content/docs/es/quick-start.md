---
title: Inicio rápido
description: Instala rdc, añade un servidor y ejecuta un servicio en contenedores en un repositorio cifrado.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: es
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Inicio rápido

Rediacc ejecuta entornos de contenedores cifrados y aislados en servidores que son propiedad del cliente. Un repositorio es un archivo cifrado en disco; cuando se monta, se convierte en una carpeta con su propio daemon de Docker y los datos de la aplicación. Esta página va desde una estación de trabajo nueva hasta un servicio en marcha y un fork de él.

Intervienen dos herramientas. `rdc` es la CLI de la estación de trabajo. El agente de Rediacc se ejecuta en el servidor y lo instala `rdc machine setup`, así que no se instala nada a mano en el servidor.

## Instalar la CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` comprueba las herramientas y la clave SSH. Windows, los gestores de paquetes y Docker se tratan en [Instalación](/es/docs/installation); los requisitos del servidor están en [Requisitos](/es/docs/requirements).

## Dar una clave SSH a rdc

El servidor debe confiar en la clave pública de la estación de trabajo.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Añadir y configurar el servidor

Si tienes una cuenta, ejecuta `rdc auth login` y después [`rdc vault enable`](/es/docs/config-storage-sync) antes de añadir un servidor. A partir de entonces, el portal de la cuenta muestra los servidores y las aplicaciones de este ordenador.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

La configuración analiza las claves de host, instala el agente de Rediacc y crea el datastore cifrado. Las opciones están en [Configuración de la máquina](/es/docs/setup).

## Crear e iniciar un repositorio

1. Crea un repositorio de 2 GB. Se monta y se inicia su daemon de Docker:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Lista las plantillas y aplica una. Un repositorio necesita un `docker-compose.yml` y un `Rediaccfile` antes de poder iniciar nada:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Inicia los servicios y después comprueba el estado:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` monta el repositorio cuando hace falta.

## Trabajar dentro del repositorio

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code y la terminal se abren dentro del sandbox del repositorio, donde `docker ps` lista solo los contenedores de este repositorio. El túnel reenvía un puerto de un contenedor a `localhost`. La transferencia de archivos y más opciones están en [Herramientas](/es/docs/tools).

## Hacer un fork del repositorio

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Un fork es una copia aislada que comparte con el original los datos sin cambios, así que está lista en segundos sea cual sea el tamaño del repositorio. Es un lugar seguro para probar una migración o una actualización. Eliminar el fork deja intacto el original.

## Copia de seguridad y traslado

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Las instantáneas van al almacén de fragmentos y necesitan un servidor de cuentas y un repositorio con licencia. `repo push` copia un repositorio a otra máquina. Consulta [Copia de seguridad y restauración](/es/docs/backup-restore) para las programaciones, la retención y las restauraciones.

## Relacionado

- [Repositorios](/es/docs/repositories) para redimensionar, hacer fork y promover
- [Servicios](/es/docs/services) para el Rediaccfile
- [Redes](/es/docs/networking) para dominios y TLS
- [Arquitectura](/es/docs/architecture) para el modelo de aislamiento
- [Guía de migración](/es/docs/migration) para traer un proyecto existente
- [Reglas de Rediacc](/es/docs/rules-of-rediacc) antes del primer despliegue en producción
- [Solución de problemas](/es/docs/troubleshooting)
