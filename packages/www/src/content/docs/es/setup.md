---
title: Configuración de la máquina
description: "Crea una configuración, registra un servidor y prepáralo para repositorios cifrados."
category: Guides
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: es
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuración de la máquina

Una máquina es un servidor que aloja repositorios. Configurarla lleva tres comandos: crear una configuración, registrar el servidor y aprovisionarlo. El tráfico público, los backends de almacenamiento y el aprovisionamiento en la nube son opcionales y se tratan en sus propias páginas.

## Crear una configuración

Una configuración es un archivo con nombre que contiene los ajustes SSH, las máquinas y las asignaciones de repositorios. Se guarda en `~/.config/rediacc/<name>.json`; la configuración predeterminada es `rediacc.json` y se crea automáticamente en el primer uso.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` sustituye la ubicación del agente de Rediacc en las máquinas remotas. Para cambiar la clave más adelante, ejecuta `rdc config ssh set --key <path>`.

## Añadir una máquina

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opción | Descripción |
|--------|-------------|
| `--ip <address>` | Dirección IP o nombre de host del servidor |
| `--user <username>` | Usuario SSH, que necesita permisos de `sudo` |
| `--port <port>` | Puerto SSH, `22` por defecto |

El comando obtiene las claves de host SSH del servidor. Tras reinstalar un servidor, actualízalas con `rdc machine scan-keys server-1`. Lista las máquinas registradas con `rdc machine list`.

## Aprovisionar la máquina

```bash
rdc machine setup server-1
```

El comando instala el agente de Rediacc correspondiente, Docker, containerd y las herramientas de cifrado de disco, crea el usuario de sistema `rediacc` y prepara el datastore que contiene los repositorios cifrados. Se puede volver a ejecutar sin riesgo.

| Opción | Descripción |
|--------|-------------|
| `--datastore-path <path>` | Directorio del datastore en el servidor, `/mnt/rediacc` por defecto |
| `--datastore-size <size>` | Parte del disco que se asigna, `95%` por defecto; acepta `50G` o `1T` |
| `--offline` | Configuración aislada de la red: sin llamadas al gestor de paquetes, así que Docker y sus herramientas deben estar ya instalados |
| `--no-converge` | Omite el reinicio de los daemons de repositorio que usan un diseño de runtime anterior |
| `--debug` | Salida detallada |

Los backends de datastore y el cambio de tamaño están en [Datastores](/es/docs/setup-datastore).

## Verificar la conexión

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

El primer comando ejecuta un comando por SSH. `rdc doctor` comprueba las herramientas locales, la clave SSH y la configuración. Los fallos se explican en [Solución de problemas](/es/docs/troubleshooting).

## Configuración de la infraestructura

Una máquina que sirve tráfico público necesita un dominio base, direcciones públicas y un contacto TLS. Se definen con `rdc machine infra set` y se envían con `rdc machine infra push`. Las opciones y el comportamiento del DNS están en [Configuración del tráfico público](/es/docs/setup-infrastructure).

## Varias configuraciones

Mantén una configuración por entorno y selecciónala en cualquier comando con `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` imprime la configuración activa. La variable de entorno `REDIACC_CONFIG` selecciona una para todo un shell.

## Relacionado

- [Datastores](/es/docs/setup-datastore) para almacenamiento local y Ceph
- [Configuración del tráfico público](/es/docs/setup-infrastructure) para dominios, TLS y DNS
- [Aprovisionamiento en la nube](/es/docs/setup-cloud-provisioning) para crear servidores desde un proveedor
- [Requisitos](/es/docs/requirements) para los sistemas operativos de servidor compatibles
- [Repositorios](/es/docs/repositories) para el siguiente paso
