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
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastores

Un datastore es el pool de almacenamiento de una máquina que contiene sus repositorios cifrados. `rdc machine setup` crea por defecto un datastore local, en el propio disco del servidor. Ese backend sirve para casi todos los despliegues de una sola máquina y no necesita nada más que el servidor.

## Dimensionar el datastore

`--datastore-size` en `rdc machine setup` acepta un porcentaje del disco disponible (`95%`, el valor predeterminado) o un tamaño absoluto como `50G` o `1T`. Los repositorios se dimensionan aparte al hacer `repo create` y pueden crecer mientras funcionan, así que no hace falta sobreaprovisionar.

Comprueba el espacio libre de una máquina:

```bash
rdc machine status server-1 --system
```

## Ampliar un datastore

Un datastore local adicional, es decir, uno de los que imprime `rdc datastore list`, se redimensiona sin conexión. Detén sus repositorios, desconéctalo, cambia su tamaño y vuelve a conectarlo:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Si se interrumpe un cambio de tamaño, ejecuta otra vez el mismo comando. Termina lo que quedó pendiente.

Un datastore en Ceph solo crece, y crece mientras está conectado. Ejecuta esto en la máquina que lo tiene:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

El datastore que crea `rdc machine setup` no está en esa lista. Amplíalo mientras está en uso, en la propia máquina:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Los volúmenes de repositorio dentro del datastore se amplían aparte con `rdc repo expand` (en ejecución) o `rdc repo resize` (detenido).

## Usar Ceph para almacenamiento compartido

Para almacenamiento compartido o escalable, crea en su lugar el datastore en un clúster Ceph externo. El datastore vive en una imagen de bloques de Ceph (RBD), se puede mover entre máquinas, y los forks en él son igual de rápidos que en un datastore local.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opción | Descripción |
|--------|-------------|
| `--backend <type>` | `local` (en el propio disco de la máquina, se queda en la máquina) o `rbd` (Ceph, se puede mover entre máquinas) |
| `--pool <name>` | Pool de Ceph, `rbd` por defecto |
| `--image <name>` | Nombre de la imagen RBD, por defecto el nombre del datastore |
| `--cluster <name>` | Vincula el datastore a un clúster de Kubernetes; entonces contiene solo repositorios de Kubernetes |

La configuración guarda solo los nombres del pool y de la imagen. Los llaveros de Ceph permanecen en las máquinas.

## Crear un repositorio en un datastore con nombre

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Mover o retirar un datastore

| Tarea | Comando |
|------|---------|
| Mostrar el estado | `rdc datastore status <datastore>` |
| Conectar a otra máquina | `rdc datastore attach <datastore> --to <machine>` |
| Tomarlo de una máquina que ya no existe | `rdc datastore attach <datastore> --to <machine> --force` |
| Desconectar de su máquina | `rdc datastore detach <datastore>` |
| Hacer un fork de un datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Eliminar | `rdc datastore delete <datastore>` |

Un datastore en Ceph pertenece a una sola máquina a la vez. `--force` deja fuera a la máquina anterior y, cuando vuelve, no toca el datastore. Para eso hace falta una versión actual en cada máquina que use el datastore: actualiza cada una con `rdc machine setup <machine>` y reiníciala una vez. Una versión anterior no sabe de quién es el datastore y puede montarlo una segunda vez, lo que destruye los datos. Además, usa una sola conexión de Ceph para todos sus datastores, así que dejarla fuera de uno detiene también los demás.

Cuando no hay ninguna máquina anotada como propietaria, puede que una versión anterior haya usado el datastore en último lugar, y `--force` por sí solo se rechaza. Añade `--old-machine-is-gone` solo cuando esa máquina vaya a seguir apagada o nunca vuelva a arrancar su versión anterior. Un fork no se puede tomar de una máquina que ya no existe: crea un nuevo fork de su original.

La clave de Ceph de cada máquina necesita los permisos `mon 'profile rbd'` y `osd 'profile rbd pool=<pool>'`. Con una clave más restringida, un datastore queda desconectado tras un reinicio, y `--force` se rechaza.

## Relacionado

- [Configuración de la máquina](/es/docs/setup) para el inicio con tres comandos
- [Arquitectura](/es/docs/architecture) para comparar los dos backends
- [Kubernetes](/es/docs/kubernetes) para clústeres y volúmenes persistentes
- [Repositorios](/es/docs/repositories) para crear y redimensionar repositorios
