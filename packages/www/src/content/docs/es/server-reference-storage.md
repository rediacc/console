---
title: "Referencia del servidor: almacenamiento"
description: "Backends de datastore en un servidor: disco local o Ceph, lo que cuestan los forks en cada uno y el comando de despliegue para los nodos de clúster."
category: Concepts
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: es
sourceHash: "3ed9b29927eeda57"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Referencia del servidor: almacenamiento

Un datastore contiene los repositorios de una máquina. Es local, en el propio disco de la máquina y el valor predeterminado, o está respaldado por un clúster Ceph externo. El backend se elige al crear el datastore. Los comandos de repositorio se comportan igual en ambos. Para el resumen de comandos, consulta [Referencia del servidor: comandos](/es/docs/server-reference-commands).

## Inicializar un datastore

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Las opciones y los comandos para mover y retirar están en [Configuración de la máquina: datastore](/es/docs/setup-datastore).

## En qué se diferencian los forks

- **Local:** cada repositorio se bifurca por separado con `rdc repo fork`.
- **Ceph:** los repositorios se bifurcan igual, y además se puede bifurcar un datastore entero de una vez con `rdc datastore fork {datastore} --tag {tag}`.

En ambos, un fork comparte con su origen los datos sin cambios, así que está listo en segundos sea cual sea el tamaño y solo ocupa disco extra a medida que cambia. Consulta [Arquitectura](/es/docs/architecture) para el modelo.

En ambos backends, cada repositorio está cifrado con su propia clave. El volumen de Ceph que hay debajo no se cifra una segunda vez. En el backend de Ceph, la memoria del nodo depende del ajuste del propio clúster Ceph. Una segunda máquina puede acoplar el mismo datastore en solo lectura, lo que encaja con el escalado horizontal de cargas casi solo de lectura.

## Paquetes de Ceph en openSUSE Leap

En openSUSE Leap 16.0, Rediacc instala una compilación fijada de `ceph-common` y `cephadm` desde el repositorio OBS original. OBS conserva solo su última compilación, así que la fijada desaparece cuando OBS recompila. Para instalar desde una copia, pon una URL en la primera línea de `/etc/rediacc/ceph-zypper-mirror`:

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
