---
title: Etiquetas de enrutamiento
description: "Enruta el tráfico a los contenedores con etiquetas rediacc automáticas, dominios personalizados, etiquetas de Traefik y middlewares."
category: Guides
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: es
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Etiquetas de enrutamiento

Las etiquetas de Docker del `docker-compose.yml` indican al proxy cómo enrutar hacia un contenedor. Las etiquetas `rediacc.*` se inyectan automáticamente, y las etiquetas `traefik.*` se añaden a mano para dominios personalizados, TLS y middlewares. Para el modelo de enrutamiento, consulta [Redes](/es/docs/networking).

## Etiquetas automáticas

`renet compose` inyecta estas etiquetas. Nunca se escriben a mano.

| Etiqueta | Significado |
|---|---|
| `rediacc.service_name` | Identidad del servicio |
| `rediacc.service_ip` | Dirección asignada al servicio |
| `rediacc.network_id` | Identificador del entorno del repositorio |
| `rediacc.repo_name` | Nombre del repositorio |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Puertos en los que escucha el servicio |

Un contenedor con solo estas etiquetas no obtiene ninguna ruta desde internet. Los servicios internos como las bases de datos y las cachés deben quedarse en este estado. Para dar a un servicio una ruta HTTPS automática, añade la etiqueta `rediacc.service_port` con su puerto HTTP.

## Dominio personalizado con una etiqueta

`rediacc.domain` define un dominio sin escribir reglas de Traefik. Un valor sin puntos es un nombre corto, al que se añade el dominio base de la máquina. Un valor con puntos se usa tal cual.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Con un nombre de máquina configurado, el servicio obtiene dos rutas: `cloud.example.com` y `cloud.server-1.example.com`.

## Etiquetas de Traefik

`traefik.enable=true` indica al proxy que use las reglas propias del contenedor en lugar de una ruta automática. La sintaxis es la estándar de [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/).

| Etiqueta | Finalidad |
|---|---|
| `traefik.http.routers.<name>.rule` | Regla de enrutamiento, normalmente ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS sobre IPv4) y `websecure-v6` (HTTPS sobre IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` para certificados automáticos |
| `traefik.http.services.<name>.loadbalancer.server.port` | Puerto en el que escucha la aplicación dentro del contenedor |

`<name>` es cualquier identificador, coherente entre las etiquetas de una misma ruta.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Las rutas HTTPS públicas necesitan que la infraestructura de la máquina esté configurada antes. Consulta [Certificados TLS](/es/docs/networking-tls) y [DNS y puertos](/es/docs/networking-dns-ports).

## Middlewares

Los middlewares modifican las peticiones y las respuestas. Declara uno con etiquetas y asócialo al router.

Activar HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Permitir subidas grandes (aquí 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Se encadenan varios middlewares con comas: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. La [referencia de middlewares de Traefik](https://doc.traefik.io/traefik/middlewares/overview/) lista el resto.

## Relacionado

- [Redes](/es/docs/networking)
- [Certificados TLS](/es/docs/networking-tls)
- [DNS y puertos](/es/docs/networking-dns-ports)
