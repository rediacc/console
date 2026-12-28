---
title: Configuración del tráfico público
description: "Define el dominio base, las direcciones públicas y el contacto TLS de una máquina, y después haz push de la configuración del proxy."
category: Guides
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: es
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Configuración del tráfico público

Una máquina que sirve repositorios en internet necesita un dominio base, sus direcciones públicas y un contacto TLS. Estos ajustes de infraestructura se guardan en la configuración, y un solo push despliega el proxy inverso que enruta el tráfico hacia los servicios de los repositorios.

## Configurar una máquina

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opción | Ámbito | Descripción |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Máquina | Dirección IPv4 pública |
| `--public-ipv6 <ip>` | Máquina | Dirección IPv6 pública |
| `--base-domain <domain>` | Máquina | Dominio base de las aplicaciones |
| `--cert-email <email>` | Configuración | Dirección que recibe Let's Encrypt para los certificados. No envía avisos de vencimiento |
| `--cf-dns-token <token>` | Configuración | Token de la API DNS de Cloudflare para el desafío del certificado |
| `--tcp-ports <ports>` | Máquina | Puertos TCP adicionales que reenviar, separados por comas (`25,143,993`) |
| `--udp-ports <ports>` | Máquina | Puertos UDP adicionales que reenviar (`53`) |

Las opciones con ámbito de máquina se aplican a una sola máquina. Las opciones con ámbito de configuración (`--cert-email`, `--cf-dns-token`) se definen una vez y las comparten todas las máquinas de la configuración. Los puntos de entrada del proxy existen solo para las familias de direcciones configuradas.

Revisa el resultado:

```bash
rdc machine infra show server-1
```

## Hacer push de la configuración

```bash
rdc machine infra push server-1
```

El push despliega el agente de Rediacc correspondiente, configura el proxy inverso y sus servicios, y crea en Cloudflare los registros DNS de la máquina (`server-1.example.com` y `*.server-1.example.com`) cuando hay un token de DNS. Los registros que faltan se crean, las direcciones cambiadas se actualizan y los registros correctos se dejan como están. Sin un token, el DNS se omite con una advertencia.

Los registros comodín de cada repositorio los crea `rdc repo up`.

## Comprobar el resultado

1. Ejecuta `rdc machine infra show server-1` para confirmar los ajustes guardados.
2. Despliega un repositorio cuyo servicio lleve una etiqueta `rediacc.service_port`.
3. Abre la URL que imprime `rdc repo up` al final del despliegue.

Las rutas nuevas se activan unos segundos después de un despliegue.

## Compartir certificados entre máquinas

Los certificados se guardan en caché en la configuración. `rdc machine infra tls push <machine>` copia la caché a una máquina, `tls pull` descarga desde ella y `tls status` lista el inventario en caché. Consulta [Redes](/es/docs/networking) para el flujo de los certificados.

## Relacionado

- [Redes](/es/docs/networking) para etiquetas, enrutamiento y registros DNS
- [Configuración de la máquina](/es/docs/setup) para la configuración básica
- [Aprovisionamiento en la nube](/es/docs/setup-cloud-provisioning), que puede configurar la infraestructura automáticamente
