---
title: "Referencia del servidor: almacenamiento"
description: "Backends de datastore en un servidor: BTRFS local o Ceph RBD, cómo funcionan los forks en cada uno y renet kube para los nodos de clúster."
category: Concepts
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: es
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referencia del servidor: almacenamiento

Un datastore contiene los repositorios de una máquina. Es local, un sistema de archivos BTRFS en el disco de la máquina y el valor predeterminado, o está respaldado por un clúster Ceph externo mediante una imagen RBD. El backend se elige al inicializar el datastore. Los comandos de repositorio se comportan igual en ambos. Para el resumen de comandos, consulta [Referencia del servidor: comandos](/es/docs/server-reference-commands).

## Inicializar un datastore

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## En qué se diferencian los forks

- **Local:** un fork es un reflink de BTRFS de la imagen del repositorio.
- **Ceph:** un fork es una instantánea RBD, protegida y clonada. Crea uno a nivel de datastore con `renet datastore fork --parent {image} --tag {tag}`.

Ambos son copy-on-write y de tiempo constante sea cual sea el tamaño de los datos. Consulta [Arquitectura](/es/docs/architecture) para el modelo.

En el backend de Ceph no hay una capa de cifrado por imagen, así que la memoria del nodo depende del ajuste del daemon de Ceph. Un segundo cliente puede asignar la misma imagen en solo lectura con una capa copy-on-write local, lo que encaja con el escalado horizontal de cargas casi solo de lectura.

## Paquetes de Ceph en openSUSE Leap

En openSUSE Leap 16.0, `renet ceph install` instala una compilación fijada de `ceph-common` y `cephadm` desde el repositorio OBS original. OBS conserva solo su última compilación, así que la fijada desaparece cuando OBS recompila. Para instalar desde una copia, pon una URL en la primera línea de `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

El espejo debe servir el repositorio de OBS sin modificar, porque las comprobaciones de firma siguen activas. Un repositorio vuelto a firmar se rechaza. La variable de entorno `REDIACC_CEPH_ZYPPER_MIRROR` sustituye al archivo, y un valor no válido se ignora con una línea de registro.

## Nodos de clúster

En un nodo de clúster, `renet kube` es el equivalente de `renet compose`. Define `KUBECONFIG` y aplica manifiestos o charts de Helm desde el `up()` de un Rediaccfile:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

El flujo de trabajo del usuario está en [Kubernetes](/es/docs/kubernetes), manejado con `rdc cluster` y los comandos de repositorio.

## Relacionado

- [Referencia del servidor](/es/docs/server-reference)
- [Plataforma Kubernetes](/es/docs/kubernetes-platform)
- [Configuración de la máquina](/es/docs/setup)
