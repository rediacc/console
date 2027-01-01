---
title: Almacenamiento y cifrado
description: Cómo se cifran en reposo los repositorios con una clave guardada en la configuración del cliente, los dos backends de datastore y los repositorios de Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: es
sourceHash: "f5d9b49f65289ae0"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Almacenamiento y cifrado

En ambos backends de almacenamiento, cada repositorio se cifra en reposo con su propia clave, y la clave se guarda en la configuración del cliente. Los repositorios viven en un datastore por máquina. Esta página explica qué protege el cifrado, los dos backends de datastore y los repositorios de Kubernetes. Para el diseño general, consulta [Arquitectura](/es/docs/architecture).

Los repositorios se guardan en el datastore del servidor (por defecto `/mnt/rediacc`). Cada repositorio:

1. Tiene una frase de contraseña generada al azar, llamada clave de disco.
2. Se cifra por completo: los datos de la aplicación, las imágenes y los volúmenes de Docker por igual.
3. Solo se desbloquea mientras está montado, y solo con su clave de disco.

La clave de disco se guarda en la configuración de la CLI y **nunca** en el servidor, así que, mientras la app está detenida y bloqueada, nadie puede leer los datos sin ella, ni siquiera con root en el servidor o con una copia de sus discos. Mientras la app está en ejecución, una persona con root en el servidor sí puede. Con el inicio automático activado, en el servidor queda una clave secundaria para que el repositorio se monte en el arranque. Consulta [Inicio automático](/es/docs/services-autostart).

## Backends de almacenamiento

El backend se elige una sola vez, al crear el datastore.

| Backend | Dónde viven los datos | Forks |
|---|---|---|
| **Local** (predeterminado) | Un datastore en el propio disco de la máquina | Listos en segundos sea cual sea el tamaño, y solo ocupan disco extra a medida que el fork cambia |
| **Ceph RBD** | Una imagen en un clúster Ceph externo | Igual, y además se puede bifurcar un datastore entero de una vez con `rdc datastore fork` |

Ambos backends presentan el mismo modelo de repositorio, por lo que los comandos `repo`, las copias de seguridad y los forks se comportan igual. Con Ceph, los inquilinos están aislados entre sí dentro del clúster Ceph. Cada repositorio está cifrado con su propia clave en ambos backends. El volumen de Ceph que hay debajo no se cifra una segunda vez. Consulta [Configuración de la máquina](/es/docs/setup) para inicializar cada backend y [Referencia del servidor](/es/docs/server-reference) para los comandos del datastore.

## Repositorios de Kubernetes

Una máquina también puede alojar **clústeres**. El clúster es el contenedor, y un repositorio de Kubernetes es un espacio de nombres (namespace) dentro de él.

- Un clúster, con su estado y sus datos, se bifurca y migra como una sola unidad.
- Un repositorio de Kubernetes es el namespace `<repo>` más sus volúmenes. Los volúmenes persistentes de cada repositorio se bifurcan con independencia de los demás.
- `KUBECONFIG` se inyecta igual que `DOCKER_HOST` en los repositorios Docker.

`rdc cluster fork` clona un clúster entero, datos incluidos, y `rdc cluster migrate` lo traslada a otra máquina del mismo almacenamiento Ceph con un corte breve. Consulta [Kubernetes](/es/docs/kubernetes) para el modelo, los comandos y los tiempos de corte medidos.

## Relacionado

- [Arquitectura](/es/docs/architecture)
- [Configuración de la máquina](/es/docs/setup)
- [Kubernetes](/es/docs/kubernetes)
