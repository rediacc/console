---
title: Redes
description: "Cómo se vuelven accesibles los servicios de repositorios aislados: aislamiento de red en el kernel, el proxy inverso, las rutas automáticas y un despliegue completo."
category: Guides
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: es
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Redes

Cada repositorio se ejecuta en su propio daemon de Docker aislado, con su propio rango de direcciones privadas. Un proxy inverso en la máquina descubre los contenedores en ejecución a partir de sus etiquetas y enruta hacia ellos el tráfico de internet, incluidos TLS y el reenvío TCP/UDP. Esta página cubre el modelo y un despliegue completo. Los detalles están en las páginas hijas.

Para saber cómo obtienen los servicios sus direcciones y el sistema de plazas de `.rediacc.json`, consulta [Servicios](/es/docs/services-networking).

## Aislamiento de red

El aislamiento es automático y necesita un kernel Linux 6.1 o posterior.

- Los servicios se enlazan a `0.0.0.0` o `127.0.0.1` como de costumbre. Aun así, cada uno acaba en su propia dirección asignada.
- Un repositorio no puede llegar a los servicios de otro repositorio. Los forks se tratan igual: una conexión que un fork hace a las direcciones de su original llega a los servicios del propio fork, de modo que un fork nunca toca el original (consulta [Límites](/es/docs/limits)).

## Cómo funciona el enrutamiento

Un proxy inverso Traefik en cada máquina detecta en segundos los contenedores en ejecución de todos los repositorios, lee sus etiquetas y aplica el resultado: enrutamiento HTTP/HTTPS, terminación TLS y reenvío TCP/UDP.

Un contenedor con la etiqueta `rediacc.service_port` iniciado con `renet compose` se vuelve enrutable sin configurar el proxy a mano. Actualizar el agente de Rediacc en una máquina no interrumpe el tráfico: el proxy sigue sirviendo su última configuración conocida y los contenedores de las aplicaciones no se tocan.

Dos niveles de etiquetas controlan el enrutamiento:

- **Las etiquetas `rediacc.*`** se inyectan automáticamente. Un servicio que además define `rediacc.service_port` obtiene una ruta automática, `{service}.{repo}.{machine}.{baseDomain}`. Un fork obtiene `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Con un token de Cloudflare usa el certificado comodín del original. Sin él, cada dirección recibe [su propio certificado](/es/docs/networking-tls).
- **Las etiquetas `traefik.*`** se escriben en el archivo compose para dominios personalizados, TLS y puntos de entrada.

Consulta [Etiquetas de enrutamiento](/es/docs/networking-labels) para ambos niveles.

## Desplegar una aplicación web

Esto despliega una aplicación en `app.example.com` con TLS. La base de datos no lleva etiquetas de Traefik y permanece interna.

1. Configura la máquina una sola vez ([Configuración de la máquina](/es/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Apunta un registro A de `app.example.com` a la IP pública de la máquina ([DNS y puertos](/es/docs/networking-dns-ports)).
3. Añade etiquetas al servicio en `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Inicia el repositorio desde un Rediaccfile cuyo `up()` ejecute `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

En unos segundos se descubre la ruta y se solicita un certificado, y `https://app.example.com` queda activo.

## Solución de problemas

El agente de Rediacc en la máquina informa del estado del proxy, sus rutas y la salud de estas. Desde la estación de trabajo:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Problema | Causa | Solución |
|---|---|---|
| Un servicio no aparece en las rutas | Contenedor detenido o faltan etiquetas | Comprueba el contenedor en el daemon del repositorio y sus etiquetas |
| El certificado no se emite | El DNS no apunta a la máquina, o el token de Cloudflare no es válido | Verifica la resolución DNS y los permisos del token |
| 502 Bad Gateway | La aplicación no escucha en `loadbalancer.server.port` | Haz coincidir el puerto con la aplicación |
| Puerto TCP inalcanzable | Puerto no registrado | Ejecuta `rdc machine infra set <machine> --tcp-ports ...` y después `rdc machine infra push` |
| Relay (STUN/TURN) inalcanzable | Direcciones guardadas en caché al arrancar | Vuelve a crear el servicio tras cambios de DNS o de IP |

## Relacionado

- [Etiquetas de enrutamiento](/es/docs/networking-labels)
- [Certificados TLS](/es/docs/networking-tls)
- [DNS y puertos](/es/docs/networking-dns-ports)
- [Servicios](/es/docs/services)
- [Configuración de la máquina](/es/docs/setup)
