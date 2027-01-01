---
title: "Haz un fork de un clúster de Kubernetes en marcha, datos incluidos"
description: "Copia un clúster de Kubernetes completo y en marcha, con sus datos, para un ensayo, o muévelo a otra máquina con un corte breve. Las cifras medidas están dentro."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: es
audience: "Equipos de plataforma que ejecutan aplicaciones con estado en Kubernetes y necesitan copias de prueba realistas o una forma de mover clústeres"
readerProblem: "Probar una actualización o mover un clúster obliga a reconstruirlo desde copias de seguridad, lo que lleva horas y aun así no incluye los datos en vivo."
benefit: "Una copia completa del clúster en marcha, datos incluidos, en unos 85 segundos en un solo nodo, mientras el original sigue atendiendo."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "c2625d2748bf8021"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
translatedFrom: en
---

> Actualizado el 2026-12-13: cifras medidas de nuevo sobre la arquitectura actual.

> **En resumen.** Los equipos de plataforma que ejecutan aplicaciones con estado en Kubernetes rara vez tienen una copia realista de producción para hacer pruebas, y mover un clúster suele implicar una parada larga y una restauración. Rediacc hace un fork de un clúster completo en marcha, datos incluidos, en unos 85 segundos en un solo nodo, y en nuestro laboratorio de pruebas el original respondió 4941 de 4943 comprobaciones de salud (99,96 %) mientras se copiaba.

## El problema

Una actualización de Kubernetes, un cambio de almacenamiento o un despliegue arriesgado merecen un ensayo sobre el sistema real. En la práctica, el ensayo se hace en un clúster de staging que se ha ido desviando: otros datos, otros volúmenes, la configuración del trimestre pasado. Montar una copia fiel desde copias de seguridad lleva horas, y cuando por fin está lista ya se ha quedado vieja.

Mover un clúster a otra máquina tiene la misma forma. El camino habitual es hacer una copia de seguridad, parar, restaurar en otro sitio y cruzar los dedos para que no se haya quedado nada atrás.

## Qué cambia

- **Un ensayo sobre el clúster real.** Un solo comando crea un clúster aparte con las mismas aplicaciones, la misma configuración y los mismos datos de los volúmenes, y el original sigue funcionando.
- **Un traslado con un corte breve y medido.** Las cargas de trabajo se detienen un momento y arrancan de nuevo en el destino, con sus datos.
- **El mismo modelo que para una sola aplicación.** Una aplicación de Kubernetes es un espacio de nombres dentro del clúster y se le hace un fork como a cualquier repositorio. El clúster contiene los espacios de nombres; cada espacio de nombres es un repositorio.

En una frase: Rediacc trata los discos de los nodos del clúster y cada volumen persistente como un único conjunto que puede copiar o mover. La [documentación de Kubernetes](/es/docs/kubernetes) explica el modelo.

## Cómo se ve

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine on the same Ceph storage
rdc cluster migrate prod --to server-2
```

Esto no es un Kubernetes nuevo. Rediacc ejecuta k3s por el equipo, o se conecta a un clúster existente con su propio kubeconfig, y los manifiestos no cambian. Funciona en los hosts KVM del propio equipo o en nubes como Linode con VLAN privadas, y los grupos de nodos mantienen separados los nodos pesados en almacenamiento y los pesados en cómputo, para que cada lado escale por su cuenta.

## Pruebas

Medido de principio a fin en nuestro laboratorio de pruebas KVM:

| Operación | Resultado | Medido |
|---|---|---|
| Fork del clúster completo, un nodo | Un clúster aparte con su propia identidad; el original sigue atendiendo | ~85 s |
| Fork del clúster completo, varios nodos | Lo mismo, repartido entre nodos | De 125 a 161 s |
| Comprobaciones de salud del original durante el fork | Respondidas | 4941 de 4943 (99,96 %) |
| Traslado del clúster a otra máquina sobre el mismo almacenamiento Ceph | Tiempo de inactividad según lo cuenta el orquestador | 21,6 s |
| El mismo traslado, contado de principio a fin | Incluye liberar los volúmenes en el origen | De 53 a 56 s |

La cifra más larga del traslado es la que conviene usar para planificar.

Las herramientas de copia de seguridad como Velero y Kasten K10 hacen copia de seguridad de un clúster y lo restauran en otro. `clusterctl move` de Cluster API traslada la definición del clúster, no sus datos. La replicación RBD de Ceph copia volúmenes a un segundo clúster para recuperación ante desastres, no traslada el clúster. Un fork de clúster mantiene el original en marcha y se lleva sus datos.

## Límites

- **Un traslado tiene tiempo de inactividad.** Las cargas de trabajo se reinician en el destino durante el corte. No es migración en vivo, y el tiempo de inactividad indicado arriba es real.
- **Las copias son consistentes ante fallos.** Un fork o un traslado conserva el mismo estado que tendría tras un corte de luz. Las bases de datos se recuperan igual que después de un corte de luz, así que una aplicación que necesite un apagado limpio debería detenerse antes o volcar sus escrituras.
- **Las cifras de laboratorio son de laboratorio.** Otro hardware y otros tamaños de clúster las cambiarán. Mide en el equipo propio antes de prometerle una ventana a nadie.
- **Un traslado se queda en un mismo almacenamiento Ceph.** La cifra de 21,6 s corresponde a un traslado entre máquinas que lo comparten. Mover a un clúster en otro almacenamiento Ceph es experimental.

## Siguiente paso

La guía completa está en la [documentación de Kubernetes](/es/docs/kubernetes). Los equipos que ya usan Rediacc pueden actualizar la CLI y empezar con un fork de un espacio de nombres.
