---
title: rdc repo diff
description: "Muestra un diff a nivel de archivo al estilo git entre dos repositorios bifurcados con copy-on-write sin montar ni recorrer a mano los dos árboles."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: es
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` lista los archivos que cambiaron entre dos repositorios relacionados: un fork y su original, o dos repositorios cualesquiera que comparten un ancestro copy-on-write. El comando es de solo lectura. Se ejecuta en la máquina, y su coste depende del número de bloques modificados y no del tamaño del repositorio, así que un repositorio de 1 GB y uno de 100 GB con las mismas ediciones tardan lo mismo.

## Cuándo usarlo

- Ver qué archivos tocó un agente de IA en un fork de producción antes de volver a fusionar el cambio.
- Tras una restauración, confirmar que volvió el conjunto de archivos esperado y que nada más se ha desviado.
- Inspeccionar la divergencia acumulada de un fork de larga duración.

Ambos lados deben compartir un ancestro copy-on-write, así que no se pueden comparar repositorios sin relación.

## Ejecutar un diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

La referencia posicional es el destino (el lado nuevo). `--base` es el lado antiguo y por defecto es el padre registrado en la configuración local.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` es añadido, `M` modificado, `D` eliminado y `R` renombrado.

## Opciones

| Opción | Descripción |
|---|---|
| `--base <ref>` | Repositorio con el que comparar |
| `--name-only` | Una ruta por línea, sin letra de estado |
| `--stat` | Cambio de bytes y bloques por archivo, con un total |
| `--content [path]` | Diff unificado de un archivo de texto. Los archivos binarios informan `Binary files differ` |
| `--fast` | Omite la confirmación del contenido. Más rápido, pero un archivo puede notificarse como modificado de más |
| `-o json` | Salida estructurada para scripts y agentes |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Salida JSON

El resultado está en `data` del sobre estándar ([referencia de la salida JSON](/es/docs/ai-agents-json-output)): los recuentos `added`, `modified`, `deleted` y `renamed`, `total_bytes_changed` y un array `entries`. El progreso va a stderr, así que stdout queda limpio para `jq`.

| Campo de la entrada | Descripción |
|---|---|
| `status` | `A`, `M`, `D` o `R` |
| `path`, `old_path` | Ruta en el lado de destino. `old_path` aparece en los cambios de nombre |
| `type` | `file`, `dir`, `symlink` u `other` |
| `old_size`, `size` | Tamaño en bytes en cada lado |
| `bytes_changed`, `blocks_changed` | Cantidad de datos modificados, redondeada a bloques completos |
| `content_changed` | Si cambió el contenido, no solo los metadatos |
| `mode_changed`, `uid_changed`, `gid_changed` | Cambios de metadatos, con el valor antiguo y el nuevo al lado cuando es verdadero |
| `old_target`, `new_target` | Destinos de los enlaces simbólicos, para los enlaces simbólicos modificados |

## Limitaciones

- Un cambio de nombre solo se detecta cuando el mismo archivo mantiene su identidad. Eliminar y volver a crear se muestra como una eliminación más una adición.
- `--content` admite solo archivos de texto.
- Un sistema de archivos muy fragmentado alarga la ejecución aunque hayan cambiado pocos bytes.

## Relacionado

- [Ramificación al estilo git](/es/docs/repo-branching)
- [Repositorios](/es/docs/repositories)
- [Git diff para imágenes de disco cifradas](/es/blog/git-diff-for-encrypted-disk-images)
