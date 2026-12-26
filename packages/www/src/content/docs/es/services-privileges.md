---
title: Privilegios y capacidades
description: "Qué pueden hacer las funciones del Rediaccfile, cómo concede más un operador y qué etiquetas de capacidades pueden solicitar los contenedores."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: es
sourceHash: "cdaecf96720e54a1"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Privilegios y capacidades

`up()` y `down()` se ejecutan como el usuario universal (`rediacc`), no como root, dentro de un sandbox que limita dónde pueden leer y escribir. El entorno se construye para la función: las variables que se listan en [Servicios](/es/docs/services), los valores `REDIACC_SECRET_*` del repositorio y un `PATH` mínimo. `sudo` no está disponible en ningún caso. Una máquina cuyo kernel no tiene el sandbox rechaza `up()` y `down()` en lugar de ejecutarlos sin confinamiento.

## Qué falla y cómo corregirlo

Cuando una línea necesita más que lo predeterminado, falla con el error del sandbox. El diario y la CLI imprimen la línea correspondiente del Rediaccfile junto con el comando de concesión.

| Un Rediaccfile hace | Ve | Solución |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Quita `sudo`. El paso o no necesita root o necesita una concesión |
| `chown` o `rm -rf` de un directorio que es de un contenedor | `Operation not permitted` | Ejecuta el paso en un contenedor puntual como root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Escribe `.env` u otros archivos en el montaje | Funciona, los archivos pertenecen al usuario universal | Ninguna |
| Lee una ruta protegida del sistema o un dispositivo de bloques | `Permission denied` | Pide a un operador una concesión de ruta |
| Lee directamente un secreto de tipo archivo | `Permission denied` | Usa `secrets:` de compose o un secreto en modo env |
| `nvidia-smi` sin una concesión de dispositivo | Falta el dispositivo | Concede el dispositivo, consulta [GPU](/es/docs/gpu) |
| `sysctl -w` | `Permission denied` | Defínelo una vez en la máquina como administrador |

## Conceder más acceso

Solo un operador concede acceso, desde fuera del repositorio:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` añade una ruta, de solo lectura salvo que se indique `:rw`. La máquina rechaza una ruta que llegue a otro repositorio, al datastore o a la propia configuración de Rediacc.
- `--root` ejecuta las funciones como root sin reducción de privilegios. Una copia de seguridad en frío rechaza un repositorio así.
- Un agente no puede dar `--root` salvo que el operador haya definido `REDIACC_ALLOW_GRAND_REPO` antes de que arrancara el agente.
- Un fork empieza sin ninguna concesión.

## Declarar lo que necesita un Rediaccfile

Una línea de comentario indica un requisito. Es solo una petición y no concede nada:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` compara la declaración con las concesiones. Cuando falta una, `up()` se rechaza antes de ejecutar ninguna línea y el mensaje imprime el comando de concesión exacto. `down()` nunca lo comprueba, de modo que un comentario editado no puede bloquear el `repo down` de un operador. `machine converge` omite un repositorio así como `needs_lifecycle_grant`.

## Etiquetas de capacidades

Los contenedores arrancan con un conjunto mínimo de capacidades de Linux. Un servicio pide más con una etiqueta de compose:

| Etiqueta | Concede | Úsala para |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Punto de control y restauración con CRIU. `--checkpoint` no se acepta en esta versión. Consulta [Reglas de migración en vivo](/es/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` y `/dev/net/tun` | Un cliente WireGuard dentro del contenedor |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Todos los servicios usan la red del host, así que confina un túnel WireGuard a un espacio de nombres de red dentro del contenedor para que no cambie el enrutamiento del host. Opciones como `privileged: true`, `pid: host` e `ipc: host` se rechazan sean cuales sean las etiquetas, y el daemon de Docker del repositorio las responde con `403`.

## Relacionado

- [Servicios](/es/docs/services)
- [GPU](/es/docs/gpu)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
