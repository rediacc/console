---
title: Redes de los servicios
description: "Cómo obtienen los servicios sus propias direcciones IP, cómo se alcanzan los contenedores por nombre y cómo se comportan las políticas de reinicio."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: es
sourceHash: "3cc17f5ccb1ce400"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Redes de los servicios

Cada repositorio obtiene su propio rango de direcciones privadas, y cada servicio recibe su propia dirección dentro de él. Los servicios de repositorios distintos pueden usar los mismos puertos sin conflictos, y no pueden comunicarse entre sí. Para saber cómo se exponen los servicios mediante el proxy inverso, consulta [Redes](/es/docs/networking).

## El mapa de servicios

`.rediacc.json` en la raíz del repositorio asigna cada nombre de servicio a una **plaza**, y cada plaza es una dirección del rango del repositorio:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

No hace falta escribir el archivo a mano. `rdc repo up` analiza todos los directorios que tienen un Rediaccfile en busca de un archivo compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` o `compose.yaml`), añade los servicios nuevos a la siguiente plaza libre y guarda el resultado.

Un repositorio admite hasta 61 servicios (plazas de la 0 a la 60). Una plaza conserva su dirección durante toda la vida del repositorio, así que no cambies las asignaciones de plazas tras el despliegue.

Cada dirección se exporta al Rediaccfile como `{SERVICE}_IP`, con el nombre en mayúsculas y los guiones convertidos en guiones bajos: `listmonk-app` pasa a ser `LISTMONK_APP_IP`.

## Usar los servicios en compose

`renet compose`, el comando que usa un Rediaccfile para iniciar los servicios, activa la red del host en todos los servicios. No añadas `network_mode: host` a mano. Un servicio puede enlazarse a `0.0.0.0` o a `localhost` y acaba igualmente en su propia dirección. Para conectarte a otro servicio, usa su **nombre de servicio**, que se resuelve a la dirección correcta, también en los forks.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

No pongas `${POSTGRES_IP}` en cadenas de conexión guardadas en bases de datos o archivos de configuración. Eso incrusta una IP en bruto, rompe el aislamiento de los forks y no supera la validación.

Los forks obtienen rutas bajo el subdominio de su original, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Los dominios personalizados se omiten en los forks.

## Políticas de reinicio

`restart: always`, `unless-stopped` y `on-failure` se pueden dejar tranquilamente en compose. Rediacc los sustituye por `restart: no` en los contenedores en ejecución, de modo que el propio reinicio de Docker no pueda reanudar un contenedor desde un estado obsoleto durante el punto de control y la restauración. El valor original se guarda en `.rediacc.json` bajo `services.<name>.restart_policy`, y un vigilante a nivel de máquina reinicia los contenedores detenidos según ella.

- El vigilante espera 30 segundos tras una parada para no pelearse con un operador que acaba de ejecutar `docker stop`.
- `on-failure` reinicia solo tras una salida distinta de cero. Una parada limpia (salida 0) no es un fallo y se queda detenida.
- Los contenedores detenidos a propósito para una copia de seguridad en frío se reinician después sea cual sea su política.
- `docker inspect` muestra siempre `no`. La política guardada en `.rediacc.json` es la intención real.
- Una política guardada que está desactualizada se corrige ejecutando de nuevo `rdc repo up`, que vuelve a crear el contenedor.

## La red en puente está desactivada

El daemon de Docker de un repositorio no tiene red en puente. Un `docker run <image>` a secas en un shell del repositorio arranca, pero el contenedor no tiene DNS ni acceso saliente, porque de lo contrario eludiría el aislamiento entre repositorios. Usa `renet compose` para los servicios. Para la depuración puntual, pasa `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Relacionado

- [Servicios](/es/docs/services)
- [Redes](/es/docs/networking)
- [Copia de seguridad y restauración](/es/docs/backup-restore)
