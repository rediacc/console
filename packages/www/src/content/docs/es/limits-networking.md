---
title: Puertos, rutas y certificados
description: Qué puertos abre Rediacc, cómo exponer más y los límites de rutas HTTPS y de certificados.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: es
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Puertos, rutas y certificados

Una máquina no abre ningún puerto hasta que se configura una IP pública con `rdc machine infra set <machine> --public-ipv4 <ip>`. Después, queda abierto un pequeño conjunto fijo y todo lo demás permanece cerrado hasta que se solicite.

## Puertos abiertos por defecto

| Puerto | Protocolo | Finalidad |
|---|---|---|
| 80 | TCP | HTTP, gestionado por Traefik |
| 443 | TCP | HTTPS, gestionado por Traefik |
| 10000-10010 | TCP | Rango para el reenvío TCP gestionado por Rediacc |

Los puertos 80 y 443 se diferencian de los puertos TCP sin procesar. El proxy inverso comprueba cada petición con una tabla de enrutamiento explícita. Una petición a un dominio sin servicio configurado recibe un 404 y nunca llega al código de la aplicación.

## Abrir otro puerto

Los puertos de bases de datos, cachés, brokers de mensajes, DNS y correo están cerrados por defecto. Para exponer un puerto desde un servicio, añade etiquetas en su archivo compose:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Para abrir un puerto para todos los servicios de una máquina:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Evita exponer externamente los puertos de bases de datos o cachés. Los servicios web usan rutas HTTPS automáticas, y los servicios de almacenamiento permanecen internos.

## Rutas HTTPS y certificados

Cada servicio con la etiqueta `rediacc.service_port` obtiene automáticamente una ruta HTTPS. El número de rutas solo está limitado por el tope de 61 servicios del repositorio.

Los certificados vienen de Let's Encrypt, que permite 50 nuevos por dominio registrado y semana. La rapidez con la que se alcanza ese tope depende del [token de Cloudflare](/es/docs/networking-tls#configure-issuance):

- **Con token**, cada repositorio obtiene un certificado comodín en su primer despliegue, y sus forks lo usan. 50 repositorios nuevos bajo un mismo dominio en una semana alcanzan el tope.
- **Sin token**, cada dirección recibe su propio certificado, así que un fork nuevo pide uno por cada servicio web. 50 direcciones nuevas en una semana alcanzan el tope.

## Relacionado

- [Redes](/es/docs/networking)
- [Límites y cuotas](/es/docs/limits)
