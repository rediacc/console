---
title: Datastores
description: "Dimensiona, amplía y elige un backend para el pool de almacenamiento que contiene los repositorios cifrados."
category: Guides
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: es
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Datastores

Un datastore es el pool de almacenamiento de una máquina que contiene las imágenes de los repositorios. `rdc machine setup` crea por defecto un datastore local: un sistema de archivos BTRFS respaldado por un archivo en el propio disco del servidor. Ese backend sirve para casi todos los despliegues de una sola máquina y no necesita nada más que el servidor.

## Dimensionar el datastore

`--datastore-size` en `rdc machine setup` acepta un porcentaje del disco disponible (`95%`, el valor predeterminado) o un tamaño absoluto como `50G` o `1T`. Los repositorios se dimensionan aparte al hacer `repo create` y pueden crecer mientras funcionan, así que no hace falta sobreaprovisionar.

Comprueba el espacio libre de una máquina:

```bash
rdc machine status server-1 --system
```

## Ampliar un datastore

Cambia el tamaño en línea, nombrando el datastore que imprime `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Los volúmenes de repositorio dentro del datastore se amplían aparte con `rdc repo expand` (en ejecución) o `rdc repo resize` (detenido).

## Usar Ceph para almacenamiento compartido

Para almacenamiento compartido o escalable, crea en su lugar el datastore en un clúster Ceph externo. El datastore vive en una imagen RBD con BTRFS encima, y los forks usan clones copy-on-write de RBD en lugar de reflinks de BTRFS.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opción | Descripción |
|--------|-------------|
| `--backend <type>` | `local` (respaldado por archivo, se queda en la máquina) o `rbd` (Ceph, se puede mover entre máquinas) |
| `--pool <name>` | Pool de Ceph, `rbd` por defecto |
| `--image <name>` | Nombre de la imagen RBD, por defecto el nombre del datastore |
| `--cluster <name>` | Vincula el datastore a un clúster de Kubernetes; entonces contiene solo repositorios de Kubernetes |

La configuración guarda solo los nombres del pool y de la imagen. Los llaveros de Ceph permanecen en las máquinas.

## Crear un repositorio en un datastore con nombre

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Mover o retirar un datastore

| Tarea | Comando |
|------|---------|
| Mostrar el estado | `rdc datastore status <datastore>` |
| Conectar a otra máquina | `rdc datastore attach <datastore> --to <machine>` |
| Desconectar de su máquina | `rdc datastore detach <datastore>` |
| Hacer un fork de un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminar | `rdc datastore delete <datastore>` |

## Relacionado

- [Configuración de la máquina](/es/docs/setup) para el inicio con tres comandos
- [Arquitectura](/es/docs/architecture) para comparar los dos backends
- [Kubernetes](/es/docs/kubernetes) para clústeres y volúmenes persistentes
- [Repositorios](/es/docs/repositories) para crear y redimensionar repositorios
