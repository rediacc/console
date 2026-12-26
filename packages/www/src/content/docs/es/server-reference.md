---
title: Referencia del servidor
description: "Dónde están los archivos de los repositorios, qué servicios en segundo plano mantienen los repositorios en marcha y las tareas diarias en un servidor de Rediacc."
category: Concepts
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: es
sourceHash: "8a22892414c7dfef"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Referencia del servidor

Esta página explica lo que ofrece un servidor de Rediacc cuando una tarea necesita algo más que los comandos diarios de `rdc`: dónde están los archivos de los repositorios, qué mantiene los repositorios en marcha y cómo hacer las tareas habituales. La mayor parte del trabajo se hace desde una estación de trabajo con `rdc`. Para el diseño general, consulta [Arquitectura](/es/docs/architecture), y para las dos partes de Rediacc, [La CLI y el agente de servidor](/es/docs/cli-and-server-agent).

## Estructura de directorios

El datastore contiene todos los repositorios de la máquina, en `/mnt/rediacc` por defecto. Los archivos de un repositorio solo se pueden leer mientras está montado, y una shell abierta con `rdc term connect my-app` empieza dentro de él. Cada servicio tiene su propio directorio:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Las imágenes, los volúmenes y los datos de los contenedores de Docker también se guardan dentro del repositorio, así que se cifran con él y viajan con él en las copias de seguridad y los forks.

## Servicios de systemd

El agente de Rediacc se ejecuta como servicios en segundo plano en la máquina y no requiere atención en el funcionamiento normal. Estos servicios:

- Ejecutan un daemon de Docker aislado por cada repositorio montado.
- Mantienen las rutas del proxy inverso sincronizadas con los contenedores en ejecución.
- Montan en el arranque los repositorios con inicio automático y, cada pocos minutos, reinician cualquier repositorio con inicio automático que haya caído.

`rdc machine status server-1` los muestra, y `rdc machine health server-1` informa de un servicio que no está en ejecución. Tras una actualización, `rdc machine restart-services server-1` los pasa a la versión nueva. Consulta [Inicio automático](/es/docs/services-autostart).

## Tareas habituales

### Ejecutar un comando en un contenedor

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Volver a crear los servicios tras un cambio de configuración

Vuelve a ejecutar `rdc repo up` desde la estación de trabajo:

```bash
rdc repo up my-app
```

Los contenedores que cambiaron se vuelven a crear. Dentro de una shell del repositorio, `renet compose -- up -d`, ejecutado desde el directorio que contiene `docker-compose.yml`, hace lo mismo para un servicio.

### Encontrar qué daemon ejecuta un contenedor

```bash
rdc machine status server-1
```

El informe lista cada repositorio con sus contenedores. `rdc repo status my-app` lo limita a un repositorio.

### Crear e iniciar un repositorio

1. Créalo. Los repositorios están cifrados por defecto:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Añade `docker-compose.yml` y un `Rediaccfile` al repositorio.
3. Inícialo:

   ```bash
   rdc repo up my-app
   ```

## Consejos

- Ejecuta compose desde el directorio que contiene `docker-compose.yml`.
- No cambies nunca la plaza de dirección de un servicio en `.rediacc.json` tras el despliegue.
- Ejecuta de vez en cuando `rdc machine prune server-1 --dry-run` para encontrar recursos sobrantes.
- Haz una instantánea de copia de seguridad antes de los cambios arriesgados (`rdc backup snapshot`).
- Perder la contraseña de un repositorio significa perder sus datos.

## Relacionado

- [Referencia del servidor: comandos](/es/docs/server-reference-commands)
- [Referencia del servidor: almacenamiento](/es/docs/server-reference-storage)
- [Redes](/es/docs/networking)
- [Hub](/es/docs/hub)
