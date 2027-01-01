---
title: Reglas de red
description: "Direcciones de servicio, nombres de servicio, rutas, reenvío de puertos y almacenamiento dentro de un repositorio de Rediacc."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: es
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Reglas de red

Cada repositorio tiene su propio daemon de Docker y su propio rango de direcciones privadas, y cada servicio recibe una dirección de él. Estas reglas describen cómo se encuentran los servicios entre sí, cómo les llega el tráfico desde fuera y dónde viven sus datos.

## Direcciones y aislamiento

- **Una dirección por servicio.** Los servicios se enlazan a `0.0.0.0` o `localhost`, y aun así cada uno acaba en su propia dirección. Enlazar a `${SERVICE_IP}` sigue funcionando, pero no es necesario.
- **Los health checks** pueden usar `localhost` o `${SERVICE_IP}`.
- **No pueden producirse conflictos de puertos entre repositorios.**
- **Los repositorios no pueden alcanzarse entre sí.** Las conexiones a direcciones fuera del rango del propio repositorio se bloquean. Un fork también está cubierto: sus conexiones a las direcciones de su original llegan a los servicios del propio fork, de modo que lee su propia copia de los datos y nunca la del original.
- **Un `docker run` simple no tiene red.** El daemon del repositorio desactiva la red en puente, así que un contenedor iniciado a mano no tiene acceso a la red. Usa `renet compose`, o pasa `--network host` a un contenedor puntual.

## Nombres de servicio

Los servicios se conectan entre sí por el nombre del servicio de compose, como `db` o `redis`. Cada nombre se resuelve a la dirección correcta dentro del repositorio. Los nombres DNS propios de Docker no funcionan con la red del host.

No guardes `${DB_IP}` ni direcciones en bruto en archivos o bases de datos. Un fork redirige las direcciones de su original, pero solo una generación: un fork de un fork sigue teniendo direcciones que no llevan a ninguna parte. Los nombres siempre se resuelven correctamente.

## Rutas

El nombre del servicio de compose es la primera parte de la URL de la ruta.

| Repositorio | URL |
|------------|-----|
| Original | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Con un token de Cloudflare, los forks usan el certificado comodín del original y no necesitan uno nuevo. Sin token, cada dirección de un fork recibe [su propio certificado](/es/docs/networking-tls). Los dominios personalizados usan etiquetas de Traefik y pertenecen al repositorio original, de modo que no son adecuados para forks. La configuración de dominios y TLS está en [Configuración del tráfico público](/es/docs/setup-infrastructure).

Reenvía los puertos que no son HTTP con etiquetas:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Almacenamiento

- Todo lo que guarda Docker, incluidas las imágenes, los volúmenes con nombre y las capas de los contenedores, está dentro del repositorio cifrado. Se copia y se bifurca junto con el repositorio.
- Se recomiendan los montajes bind bajo `${REDIACC_WORKING_DIR}` por claridad. Los volúmenes con nombre también son seguros.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Las instantáneas capturan todo el repositorio, incluidos los datos montados con bind.
- El datastore es un pool de tamaño fijo. `rdc machine status <machine> --system` muestra el espacio libre. Para ampliarlo, consulta [Ampliar un datastore](/es/docs/setup-datastore#grow-a-datastore).

## Relacionado

- [Reglas de Rediacc](/es/docs/rules-of-rediacc)
- [Redes](/es/docs/networking)
- [Servicios](/es/docs/services)
