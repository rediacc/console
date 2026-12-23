---
title: Kubernetes
description: "Ejecuta Kubernetes con el mismo modelo de repositorios que Docker: un repositorio es un namespace, y un clúster en ejecución se puede bifurcar o mover con sus datos."
category: Guides
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: es
sourceHash: "30fa7424a082c210"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes

Los clústeres de Kubernetes siguen el mismo modelo que los repositorios de Docker. Un clúster es un conjunto con nombre de máquinas, un repositorio es un namespace dentro de él, y los forks copian los datos al instante. Un clúster en ejecución, datos incluidos, se puede bifurcar o mover a otra máquina del mismo almacenamiento Ceph con un corte breve. Las cargas de trabajo se reinician en el destino, así que se trata de un corte medido y no de cero tiempo de inactividad. Mover a un clúster en otro almacenamiento Ceph es experimental: el comando lo admite, pero no se ha probado de principio a fin.

El clúster ejecuta [k3s](https://k3s.io/), instalado y gestionado por Rediacc.

## Conceptos

| Concepto | Repositorio Docker | Repositorio Kubernetes |
|---|---|---|
| Hogar de ejecución | Daemon de Docker aislado | Namespace en un clúster |
| Variable de entorno | `DOCKER_HOST` | `KUBECONFIG` |
| Envoltorio de despliegue | `renet compose` | `renet kube` |
| Fork | Copia del repositorio | Copia del namespace y sus volúmenes |
| Copia de todo el lugar | No aplicable | `rdc cluster fork`, `rdc cluster migrate` |

Los nodos del clúster se registran como máquinas normales con el nombre `<cluster>-<pool>-<n>`. Los comandos de estado, terminal y copia de seguridad funcionan en ellos sin cambios.

## Crear un repositorio en un clúster

El hogar del repositorio decide su entorno de ejecución. No hay ninguna opción de tipo.

```bash
rdc repo create shop -m server-1 --size 10G     # Docker repository on a machine
rdc repo create shop --datastore prod --size 10G  # Kubernetes repository: namespace "shop" in cluster "prod"
```

La mayoría de los comandos de repositorio aceptan un repositorio de Kubernetes y resuelven por sí mismos dónde está: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` y los demás. Para usar `kubectl` directamente:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Admitir ambos entornos en un Rediaccfile

Mover un repositorio entre Docker y Kubernetes se basa en una convención, no en la conversión de manifiestos. Un repositorio que ofrece ambas rutas en `up()` y `down()` se mueve libremente en ambas direcciones. `KUBECONFIG` se define en un destino de clúster y `DOCKER_HOST` en un destino de máquina.

```bash
up() {
  if [ -n "$KUBECONFIG" ]; then
    renet kube apply -f manifests/
  else
    renet compose -- up -d
  fi
}
```

Un repositorio sin el entorno de ejecución del destino se rechaza tras la transferencia de datos, con un mensaje que nombra la ruta que falta. No se corrompe nada.

## Hacer un fork de un repositorio

```bash
rdc repo fork shop --tag joseph
```

Esto crea el namespace `shop-joseph` en el mismo clúster, copia todos los volúmenes y despliega las cargas de trabajo. La URL del fork está activa de inmediato bajo el certificado comodín del original. Los forks siempre copian los datos y tardan segundos, sea cual sea el tamaño de los datos. Consulta [Redes](/es/docs/networking) para las URL.

## Hacer un fork de un clúster entero o moverlo

Las operaciones de clúster completo actúan sobre todo el lugar con todos sus repositorios:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

La copia es coherente ante fallos, igual que un ciclo de apagado y encendido. Por defecto, un fork de clúster mantiene las escrituras en una capa temporal (`--writes local`). Pasa `--writes ceph` para un clon duradero. El destino de un fork debe ser otro clúster, ya que dos clústeres no pueden compartir un mismo host.

## Relacionado

- [Clústeres de Kubernetes](/es/docs/kubernetes-clusters): declarar, aprovisionar, escalar y capturar instantáneas
- [Plataforma Kubernetes](/es/docs/kubernetes-platform): almacenamiento, distribución, registro y URL
- [Redes](/es/docs/networking)
- [Arquitectura](/es/docs/architecture)
