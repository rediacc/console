---
title: "Haz un fork de un clúster de Kubernetes en marcha en 46 segundos"
description: "Rediacc ya puede hacer un fork o mover un clúster de Kubernetes completo en marcha, con sus datos, a otra máquina u otro centro de datos con un corte breve. Las cifras medidas están dentro."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: es
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **Resumen.** Rediacc ya puede hacer un fork o mover un clúster de Kubernetes completo en marcha, datos incluidos, a otra máquina u otro centro de datos. En nuestro laboratorio de pruebas con KVM, el fork de un clúster de 2 nodos tardó unos 46 segundos. Una migración entre máquinas tuvo un corte de unos 16 segundos. No es cero downtime y no lo vamos a llamar así. Es un corte breve y medido. Nadie más ofrece esto.

## La historia del archivo único, hasta ahora

Rediacc siempre ha tenido un truco central. Todo el sistema vive en un solo archivo: aplicaciones, bases de datos y ajustes juntos. Copias el archivo y tienes un segundo sistema. Mueves el archivo y el sistema se va con él.

Hasta ahora, esa historia terminaba en una máquina. Un repositorio era un despliegue de Docker en un único host. Portabilidad vertical, si se quiere.

## Qué se ha lanzado

Hoy la misma idea funciona un nivel más arriba. Rediacc ya puede tratar un clúster como un conjunto de archivos: las imágenes de los nodos más cada volumen persistente. Así, el clúster entero en marcha se puede forkear o mover igual que siempre se ha podido con un repositorio.

El modelo mental no cambia. Una aplicación de Kubernetes es simplemente un espacio de nombres dentro del clúster. Se forkea como cualquier repositorio. El clúster es el contenedor y el espacio de nombres es el repositorio.

## Lo principal: forkear o mover el clúster entero

```bash
# Clonar un clúster entero, con los datos de sus repositorios, en un clúster nuevo
rdc cluster fork prod --to spare --tag staging

# Mover un clúster entero, con los datos de sus repositorios, a otra máquina u otro centro de datos
rdc cluster migrate prod --to spare
```

Las cifras reales, medidas de extremo a extremo en el laboratorio KVM:

| Operación | Qué hace | Medido |
|---|---|---|
| Fork de espacio de nombres | Clona en el sitio el espacio de nombres de un repositorio y sus PV | ~1 a 5 s |
| Fork de una imagen RBD | Clon copy-on-write de un PV respaldado por Ceph | ~5 s |
| Fork de un clúster completo de 2 nodos | Drenar, reflink del plano de control y del agente, reescribir la identidad con las IP nuevas, el original intacto | ~46 s |
| Migración de clúster entre máquinas | Precopia en caliente más el corte de parada y reinicio | ~16 s de corte |

El fork deja el original en marcha e intacto. La migración precopia mientras el clúster sigue dando servicio, luego se detiene, envía el delta final y reinicia en el destino. El corte son esos 16 segundos.

## Por qué nadie más ofrece esto

Lo comprobamos antes de afirmarlo.

- Velero y Kasten K10 hacen copias de seguridad de un clúster y lo restauran en otro sitio. Eso es parar y restaurar. Buenas herramientas, otro trabajo.
- `clusterctl move` de Cluster API traslada la definición del clúster. Se mueve la forma, no los datos.
- La replicación RBD de Ceph copia los volúmenes a un segundo clúster de forma asíncrona. Es recuperación ante desastres para los datos, no un traslado del clúster.

Ninguna hace un fork de un clúster en marcha con sus datos. Ese es el hueco que cubre esta versión.

## Conserva tu Kubernetes

Este no es un Kubernetes nuevo. Rediacc ejecuta k3s por ti o se conecta a un clúster que ya tienes con tu propio kubeconfig. Los volúmenes van sobre ceph-csi RBD. Tus manifiestos siguen siendo tuyos.

El aprovisionamiento no depende del proveedor. Funciona en tus propios hosts KVM o en nubes como Linode con VLAN privadas. Los grupos de nodos separan los nodos Ceph, pesados en disco, de los nodos de Kubernetes, pesados en CPU, de modo que cada lado escala a su ritmo.

## Las limitaciones, sin rodeos

Hay tres cosas que conviene dejar claras.

Durante el corte de una migración, las cargas de trabajo se reinician en el destino. No es migración en vivo y no se vende como tal.

La consistencia por defecto es de tipo crash: la misma semántica que un corte de corriente. Hay copias consistentes con la aplicación cuando los sistemas de archivos de la carga se congelan durante la copia.

Las cifras anteriores salen de nuestro laboratorio KVM con un clúster de 2 nodos. Tu hardware y el tamaño de tu clúster las cambiarán. La forma de la historia se mantiene porque las copias son copy-on-write, pero conviene medir en tu propio equipo antes de prometer nada a tu equipo.

## Pruébalo

La guía completa, con el modelo de objetos y la disposición del almacenamiento, está en la [documentación de Kubernetes](/es/docs/kubernetes). Si ya usas Rediacc, actualiza la CLI y empieza con un fork de espacio de nombres. Tarda unos segundos y es la misma idea en todos los niveles.
