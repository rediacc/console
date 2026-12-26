---
title: Clústeres de Kubernetes
description: "Declara, aprovisiona, escala, captura instantáneas y elimina clústeres con rdc cluster."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: es
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Clústeres de Kubernetes

Un clúster es un conjunto con nombre de grupos de nodos en una red privada. Se declara primero en la configuración y se aprovisiona después. Esta página cubre los comandos del ciclo de vida. Para el modelo y los forks, consulta [Kubernetes](/es/docs/kubernetes).

## Crear un clúster

1. Declara el clúster y sus grupos. Todavía no se aprovisiona nada:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   La especificación de un grupo es `name:role:count[:size]`. Los roles son `ceph`, `k8s-server`, `k8s-agent` e `hyperconverged`. Un clúster tiene un solo servidor de control: si se declaran varios, solo se instala el primero. Los nodos hiperconvergentes ejecutan almacenamiento y Kubernetes a la vez y requieren una activación explícita, ya que ambos compiten por la memoria.

2. Aprovisiona las máquinas, configura el agente de Rediacc en cada una e instala los componentes, empezando por Ceph:

   ```bash
   rdc cluster create prod
   ```

Los proveedores de nube aprovisionan mediante OpenTofu, igual que `rdc machine provision`. `--provider kvm` crea un clúster de pruebas local (consulta [VM experimentales](/es/docs/experimental-vms)).

## Inspeccionar y modificar un clúster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Los grupos `k8s-agent` se escalan en el sitio. Ampliar un grupo de esta forma solo funciona por ahora con `--provider kvm`. En un proveedor de nube, crea primero la máquina y añádela con `rdc cluster join`. Ampliar un grupo `ceph` se hace directamente con cephadm.

## Obtener un kubeconfig

```bash
rdc cluster kubeconfig prod
```

El kubeconfig se obtiene por SSH bajo demanda y se guarda en caché local con permisos solo para el propietario. Nunca se guarda en el archivo de configuración.

## Capturar una instantánea de un clúster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

La instantánea cubre todos los datastores respaldados por Ceph en un mismo instante y no detiene nada. Es coherente ante fallos: sincroniza antes una escritura concreta si debe quedar incluida. Los datastores del backend local se listan como fuera de la instantánea.

## Relacionado

- [Kubernetes](/es/docs/kubernetes)
- [Plataforma Kubernetes](/es/docs/kubernetes-platform)
- [Configuración de la máquina](/es/docs/setup)
