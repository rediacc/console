---
title: Plataforma Kubernetes
description: "Almacenamiento, distribuciones compatibles, registro de imágenes, URL de servicios y software de terceros incluido en los clústeres de Rediacc."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: es
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Plataforma Kubernetes

Esta página describe lo que ofrece un clúster de Rediacc por debajo de las cargas de trabajo: almacenamiento, la distribución de Kubernetes, las descargas de imágenes y las URL de los servicios. Para los comandos, consulta [Kubernetes](/es/docs/kubernetes) y [Clústeres de Kubernetes](/es/docs/kubernetes-clusters).

## Almacenamiento

Los volúmenes persistentes de cada repositorio se bifurcan con independencia de los demás, y un fork comparte con su origen los datos sin cambios, así que está listo en segundos. Existen dos backends:

- **Ceph.** Los volúmenes son imágenes de bloques de Ceph. Rediacc aprovisiona el pool de Ceph fuera de Kubernetes, y cada clúster y cada fork obtiene su propio namespace para el aislamiento. Ceph también respalda los repositorios Docker normales.
- **Local.** Sin Ceph, cada volumen vive en el datastore de la máquina.

Consulta [Referencia del servidor](/es/docs/server-reference-storage) para los comandos del datastore.

## Distribución

| Distribución | Estado |
|---|---|
| k3s | Predeterminada, integrada e instalada por Rediacc. Su Traefik y su balanceador de carga incluidos están desactivados en favor del proxy de Rediacc. |
| Externa | Aporta un kubeconfig. Las comprobaciones de salud y el acceso al kubeconfig funcionan, y los comandos del ciclo de vida informan de que no se aplican. |

El fork y la migración de clústeres se niegan a ejecutarse en una distribución que no puede incorporar su estado, con un error claro.

## Registro de imágenes

Una caché opcional de tipo pull-through en los nodos de control evita los límites de tasa del origen y las descargas denegadas. Almacena en caché docker.io, ghcr.io y quay.io. Un espejo entre pares permite a los nodos compartir imágenes ya descargadas, y se activa con `rdc cluster create --embedded-registry`. El registro es solo una caché, y los forks y los movimientos llevan las imágenes que el clúster ya tiene.

## URL de los servicios

Las URL de los repositorios de Kubernetes ponen el namespace en la etiqueta más a la izquierda y el clúster en la segunda:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Con un token de Cloudflare, un certificado comodín y un registro DNS cubren el clúster. Los namespaces y los forks heredan el certificado comodín y el registro DNS del original, por lo que las URL de los forks están activas de inmediato. Sin token, cada dirección recibe [su propio certificado](/es/docs/networking-tls). El router descubre los servicios anotados con valores `rediacc.*`, el equivalente en Kubernetes de las etiquetas de Docker. Consulta [Redes](/es/docs/networking).

## Software de terceros

Rediacc incluye varios binarios de terceros, entre ellos k3s. Imprime sus versiones, licencias y URL de código fuente:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Relacionado

- [Kubernetes](/es/docs/kubernetes)
- [Clústeres de Kubernetes](/es/docs/kubernetes-clusters)
- [Arquitectura](/es/docs/architecture)
