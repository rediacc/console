---
title: "Haz un fork de un clúster de Kubernetes en marcha, datos incluidos"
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
sourceHash: "5c93cc464bff1b4e"
sourceCommit: 93783ca630fde28333ebf98e04f8cd52136233ce
translatedFrom: en
---

> Actualizado el 2026-12-13: cifras medidas de nuevo con la arquitectura actual.

> **Resumen.** Rediacc ya puede hacer un fork o mover un clúster de Kubernetes completo en marcha, datos incluidos, a otra máquina u otro centro de datos. En nuestro laboratorio de pruebas con KVM, el fork de un clúster tardó unos 85 segundos con un solo nodo y entre 125 y 161 segundos con varios, y el original siguió dando servicio: respondieron 4941 de 4943 comprobaciones de salud (99,96 %). Una migración dentro del mismo Ceph tuvo un corte de 21,6 segundos, o de 53 a 56 segundos contados de extremo a extremo. No es cero downtime y no lo vamos a llamar así. Es un corte breve y medido. Nadie más ofrece esto.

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
| Snapshot de grupo de Ceph | Snapshot copy-on-write de los volúmenes del clúster, el original sigue dando servicio | 1,2 a 8,7 s |
| Fork de datastore | Clon copy-on-write de un datastore | 0,3 a 10,5 s |
| Fork de un clúster completo | Snapshot de grupo, identidad nueva para el fork, el original intacto | ~85 s con un nodo, 125 a 161 s con varios |
| Migración de clúster dentro del mismo Ceph | Remapeo con fencing sin copiar ni un byte y reinicio en el destino | 21,6 s de corte, 53 a 56 s de extremo a extremo |

El fork deja el original en marcha e intacto. La migración precopia mientras el clúster sigue dando servicio, luego se detiene, envía el delta final y reinicia en el destino. Con el mismo Ceph, el corte midió 21,6 segundos tal como lo cuenta el orquestador, y de 53 a 56 segundos si se cuenta dentro de la ventana el desmontaje de los volúmenes en los nodos. La cifra más larga es la honesta para planificar.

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

Las cifras anteriores salen de nuestro laboratorio KVM. Otro hardware y otros tamaños de clúster las cambiarán. La forma de la historia se mantiene porque las copias son copy-on-write, pero cada equipo debería medir en su propio equipo antes de prometer nada.

## Pruébalo

La guía completa, con el modelo de objetos y la disposición del almacenamiento, está en la [documentación de Kubernetes](/es/docs/kubernetes). Quien ya usa Rediacc puede actualizar la CLI y empezar con un fork de espacio de nombres. Es la misma idea en todos los niveles.
