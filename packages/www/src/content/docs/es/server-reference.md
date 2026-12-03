---
title: Referencia del servidor
description: "Estructura de directorios, servicios de systemd y flujos de trabajo diarios para trabajar directamente en un servidor de Rediacc."
category: Concepts
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: es
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referencia del servidor

Esta página describe el aspecto de un servidor de Rediacc por SSH: dónde están los archivos, qué servicios se ejecutan y cómo hacer las tareas habituales. La mayor parte del trabajo se hace desde una estación de trabajo con `rdc`. El acceso directo al servidor sirve para depurar. Para la arquitectura, consulta [Arquitectura](/es/docs/architecture), y para la diferencia entre las dos herramientas, [rdc frente a renet](/es/docs/rdc-vs-renet).

## Estructura de directorios

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` es el ID de red del repositorio, que muestra `renet list repositories`.

## Servicios de systemd

Cada repositorio tiene estas unidades:

| Unidad | Finalidad |
|---|---|
| `rediacc-docker-{id}.service` y `.socket` | Daemon de Docker aislado y su socket |
| `rediacc-loopback-{id}.service` | Alias de IP de loopback |
| `rediacc-k3s-{id}.service` | Nodo de clúster (solo en hosts de clúster) |

Compartidas por todos los repositorios:

| Unidad | Finalidad |
|---|---|
| `rediacc-router.service` | Descubrimiento de rutas |
| `rediacc-autostart.service` | Monta los repositorios en el arranque |
| `rediacc-autostart-reconcile.timer` | Cada pocos minutos, reinicia los repositorios con inicio automático que han caído |

## Tareas habituales

Todos los comandos `renet` necesitan root. `renet compose` y `renet docker` necesitan `--` antes de los argumentos que se pasan.

### Ejecutar un comando en un contenedor

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### Volver a crear los servicios tras un cambio de configuración

Ejecútalo desde el directorio que contiene `docker-compose.yml`:

```bash
sudo renet compose -- up -d
```

Los contenedores que cambiaron se vuelven a crear.

### Encontrar qué daemon ejecuta un contenedor

```bash
renet list containers
```

Se puede llegar directamente al mismo socket de Docker con `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps`.

### Crear e iniciar un repositorio

1. Créalo. Los repositorios están cifrados por defecto:

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. Añade `docker-compose.yml`, `Rediaccfile` y `.rediacc.json` al montaje.
3. Inícialo:

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## Consejos

- Ejecuta compose desde el directorio que contiene `docker-compose.yml`.
- No cambies nunca las asignaciones de plazas de `.rediacc.json` tras el despliegue.
- Usa las rutas de socket `/run/rediacc/...`, no las antiguas de `/var/run/`.
- Ejecuta de vez en cuando `renet prune --dry-run` para encontrar redes e IP huérfanas.
- Haz una instantánea de copia de seguridad antes de los cambios arriesgados (`rdc backup snapshot`).
- Perder la contraseña de un repositorio significa perder sus datos.

## Relacionado

- [Referencia del servidor: comandos](/es/docs/server-reference-commands)
- [Referencia del servidor: almacenamiento](/es/docs/server-reference-storage)
- [Redes](/es/docs/networking)
- [Hub](/es/docs/hub)
