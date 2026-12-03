---
title: Almacenamiento y cifrado
description: Cómo se cifran los repositorios con LUKS, los dos backends de datastore y los repositorios de Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: es
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Almacenamiento y cifrado

Los repositorios son imágenes de disco cifradas con LUKS que se guardan en un datastore por máquina. Esta página explica el modelo de cifrado, los dos backends de datastore y los repositorios de Kubernetes. Para el diseño general, consulta [Arquitectura](/es/docs/architecture).

## Cifrado LUKS

Los repositorios se guardan en el datastore del servidor (por defecto `/mnt/rediacc`). Cada repositorio:

1. Tiene una frase de contraseña de cifrado generada al azar, llamada credencial.
2. Es un único archivo de imagen, `{datastore}/repos/{guid}.img`.
3. Se abre con `cryptsetup` cuando se accede a él.

La credencial se guarda en la configuración de la CLI y **nunca** en el servidor, así que sin ella no se pueden leer los datos. Con el inicio automático activado, en el servidor queda un archivo de clave secundario para que el repositorio se monte en el arranque.

## Backends de almacenamiento

El backend se elige una sola vez, al ejecutar `datastore init`.

| Backend | Dónde viven los bytes | Cómo funciona un fork |
|---|---|---|
| **Local** (predeterminado) | Un sistema de archivos BTRFS sobre un dispositivo loop en el disco de la máquina, con las imágenes LUKS dentro | Un único `cp --reflink=always` |
| **Ceph RBD** | Una imagen RBD de un clúster Ceph externo con BTRFS simple encima | Instantánea RBD, protección y clon |

Ambos backends presentan el mismo modelo de repositorio, por lo que los comandos `repo`, las copias de seguridad y los forks se comportan igual. Con Ceph no se usa LUKS en la capa del datastore, y el aislamiento por inquilino procede de los espacios de nombres de RADOS. Consulta [Configuración de la máquina](/es/docs/setup) para inicializar cada backend y [Referencia del servidor](/es/docs/server-reference) para los comandos del datastore.

## Repositorios de Kubernetes

Una máquina también puede alojar **clústeres**. El clúster es el contenedor, y un repositorio de Kubernetes es un espacio de nombres (namespace) dentro de él.

- El estado del clúster de cada nodo vive en un archivo de imagen copy-on-write, de modo que un clúster se bifurca y migra como un conjunto de imágenes.
- Un repositorio de Kubernetes es el namespace `<repo>` más sus volúmenes. Los volúmenes persistentes son unidades copy-on-write independientes, lo que mantiene independientes los forks de cada repositorio.
- `KUBECONFIG` se inyecta igual que `DOCKER_HOST` en los repositorios Docker.

`rdc cluster fork` clona un clúster entero, datos incluidos, y `rdc cluster migrate` lo traslada a otra máquina o centro de datos con un corte breve. Consulta [Kubernetes](/es/docs/kubernetes) para el modelo, los comandos y los tiempos de corte medidos.

## Relacionado

- [Arquitectura](/es/docs/architecture)
- [Configuración de la máquina](/es/docs/setup)
- [Kubernetes](/es/docs/kubernetes)
