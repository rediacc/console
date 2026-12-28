---
title: Certificados TLS
description: "Certificados automáticos de Let's Encrypt, cobertura comodín, exportación de certificados a un repositorio y sincronización de la caché del cliente."
category: Guides
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: es
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Certificados TLS

Los certificados se emiten automáticamente mediante Let's Encrypt. Con un token de Cloudflare son certificados comodín, emitidos con el desafío DNS-01. Sin él, cada dirección recibe su propio certificado. Las credenciales se definen una vez por configuración y las comparten todas las máquinas. La renovación ocurre en la máquina unos 30 días antes del vencimiento sin necesidad de hacer nada.

## Configurar la emisión

1. Crea un token de API de Cloudflare con `Zone:Zone:Read` y `Zone:DNS:Edit` sobre los dominios que quieras proteger.
2. Guárdalo y haz push de la configuración:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Sin el token, HTTPS funciona para cada dirección que apunte a la máquina, siempre que Let's Encrypt pueda llegar allí al puerto 443. No se pueden emitir certificados comodín, así que cada dirección nueva pide su propio certificado, y un fork pide uno por cada servicio web. Let's Encrypt permite [50 por dominio y semana](/es/docs/limits-networking#https-routes-and-certificates).

## Qué obtiene cada ruta

Con el token:

- **Las rutas automáticas** usan un comodín por repositorio, `*.marketing.server-1.example.com`, que se solicita en el primer `rdc repo up`.
- **Los forks** reutilizan el comodín del original y nunca provocan una solicitud nueva.
- **Las rutas con dominio personalizado** (`rediacc.domain`) usan el comodín del dominio base, `*.example.com`. Su segunda dirección, bajo la máquina, usa `*.server-1.example.com`.
- **Las rutas con `tls.certresolver=letsencrypt`** reciben nombres comodín añadidos a partir del nombre de host de la ruta. Un nombre de host fuera del dominio base recibe un certificado solo para ese nombre.

## Usar un certificado dentro de un contenedor

Un servicio que lee por sí mismo los archivos de certificado, como un servidor de correo, se acoge con la etiqueta `rediacc.cert_export=true` en su contenedor enrutado. La máquina escribe entonces en el montaje del repositorio los certificados de los hosts nombrados en las reglas de Traefik de ese repositorio:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Solo se exportan los hosts propios de un repositorio, de modo que ningún repositorio puede recibir el certificado de otro. Los archivos se actualizan cada pocos minutos y cada vez que cambian las rutas. Monta el directorio como solo lectura desde el archivo compose. Un archivo compose en un subdirectorio como `mail/` llega a él a través del directorio superior:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Si `data/tls/<domain>/` sigue vacío, comprueba tres cosas:

1. El contenedor enrutado lleva `rediacc.cert_export=true`.
2. El dominio aparece en una de sus reglas `Host` o `HostSNI` de Traefik y tiene un certificado emitido.
3. La exportación está instalada. `rdc machine infra push <machine>` la instala junto con el proxy; vuelve a ejecutarlo en caso de duda.

## Caché de certificados del cliente

La CLI guarda en la configuración una copia comprimida de los certificados emitidos, indexada por dominio base. Permite que varias máquinas compartan certificados y sirve de inventario sin conexión.

| Acción | Comando |
|---|---|
| Descargar de una máquina | `rdc machine infra tls pull <machine>` |
| Enviar a una máquina | `rdc machine infra tls push <machine>` |
| Descargar al comprobar el estado | `rdc machine status <machine> --sync-certs` |
| Mostrar la caché | `rdc machine infra tls status` |
| Eliminar entradas obsoletas | `rdc config prune --certs-only` |

`rdc repo up` descarga automáticamente cuando la copia en caché del dominio base tiene más de 6 horas. `rdc machine infra push` envía la caché a la máquina, y gana el certificado con vencimiento más lejano. Cada descarga elimina las entradas obsoletas de rutas automáticas y los certificados caducados desde hace más de 7 días.

## Relacionado

- [Redes](/es/docs/networking)
- [Etiquetas de enrutamiento](/es/docs/networking-labels)
- [DNS y puertos](/es/docs/networking-dns-ports)
- [Configuración de la máquina](/es/docs/setup#infrastructure-configuration)
