---
title: Secretos del repositorio
description: "Inyecta credenciales de despliegue en los contenedores sin escribirlas en la imagen del repositorio, y mantenlas fuera de los forks."
category: Guides
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: es
sourceHash: "e76a68871a2026e5"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Secretos del repositorio

Los secretos por repositorio son credenciales de despliegue que se entregan a los contenedores sin escribirse en la imagen cifrada del repositorio. Viven aparte de los datos del repositorio, así que un fork nunca los hereda. Un fork empieza con un mapa de secretos vacío y no puede actuar como el principal de producción frente a servicios externos.

Los secretos son de solo escritura. `get` devuelve un resumen SHA-256, nunca el valor, tanto a personas como a agentes. Un valor olvidado se busca en un gestor de contraseñas y se rota.

Para un recorrido guiado de definir, desplegar, verificar y rotar, consulta el [tutorial de gestión de secretos](/es/docs/tutorial-managing-secrets).

## Gestionar secretos

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Define** una clave nueva con `--current ""`.
2. **Elimina** una clave existente con `--current -` y su valor actual en la entrada estándar, como prueba de que lo conoces. Para **sobrescribir** una clave, elimínala primero y después define el valor nuevo.
3. **Rota** sin conocer el valor anterior pasando en su lugar `--rotate-secret`. Se audita como una rotación. `--current` y `--rotate-secret` son mutuamente excluyentes.

`-` lee un valor de la entrada estándar, lo que lo mantiene fuera del historial del shell y de la lista de procesos. Cada llamada lee un solo valor, por eso sobrescribir requiere dos comandos. Un secreto nunca va en la línea de comandos. `DB_HOST`, arriba, es una dirección y no un secreto, así que su valor puede estar ahí.

## Modos de entrega

| Modo | Entrega | Úsalo para |
|---|---|---|
| `env` | Se exporta como `REDIACC_SECRET_<KEY>`, y se referencia en compose como `${REDIACC_SECRET_<KEY>}` | Cadenas de conexión que la aplicación ya lee del entorno |
| `file` | Se escribe en un archivo respaldado en memoria en el host, se monta mediante `secrets:` de compose y se lee en `/run/secrets/<name>` | Todo lo sensible. El valor no aparece en `docker inspect` ni en el entorno del proceso |

Un archivo compose que usa ambos:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

El nombre en minúsculas (`stripe_live_key`) es el nombre de archivo dentro del contenedor. La parte final en mayúsculas de la ruta del host coincide con la `--key` indicada a `secret set`. `renet compose` rellena `${REDIACC_NETWORK_ID}`.

## Reglas de aislamiento

- Se rechaza una ruta de `secrets:`, `configs:` o `env_file:` de compose que apunte al directorio de secretos de otro repositorio, y `--unsafe` no lo anula.
- El sandbox del Rediaccfile solo puede leer los secretos de su propio repositorio.
- `rdc repo fork` no copia los secretos. Ejecuta `rdc repo secret set` en el fork para darle los suyos.

## Agentes

`repo secret list` y `repo secret get` están a disposición de los agentes de IA como herramientas MCP y devuelven solo nombres y resúmenes. `set` y `unset` se quedan en la CLI, donde los agentes se enfrentan a la misma puerta `--current` que las personas. Cuando la puerta rechaza, el error JSON lleva comandos en `errors[].next.options[].run`, que un agente transmite tal cual al usuario. Consulta [Seguridad de los agentes de IA](/es/docs/ai-agents-safety).

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Servicios](/es/docs/services)
- [Hoja de referencia de comandos](/es/docs/rdc-cheat-sheet#per-repo-secrets)
