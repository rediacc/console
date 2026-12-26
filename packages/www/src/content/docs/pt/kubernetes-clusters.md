---
title: "Clusters Kubernetes"
description: "Declare, aprovisione, escale, faça snapshot e remova clusters com o rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: pt
sourceHash: "cb5828c9e951fc17"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Clusters Kubernetes

Um cluster é um conjunto com nome de pools de nós numa rede privada. É declarado primeiro na configuração e aprovisionado depois. Esta página trata dos comandos do ciclo de vida. Para o modelo e os forks, consulte [Kubernetes](/pt/docs/kubernetes).

## Criar um cluster

1. Declare o cluster e os seus pools. Ainda nada é aprovisionado:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   A especificação de um pool é `name:role:count[:size]`. As funções são `ceph`, `k8s-server`, `k8s-agent` e `hyperconverged`. Um cluster tem um único servidor de controlo: se forem declarados vários, só o primeiro é instalado. Os nós hiperconvergentes executam armazenamento e Kubernetes em conjunto e são uma opção explícita, já que os dois competem pela memória.

2. Aprovisione as máquinas, configure o agente Rediacc em cada uma e instale os componentes, começando pelo Ceph:

   ```bash
   rdc cluster create prod
   ```

Os fornecedores de nuvem aprovisionam através do OpenTofu, tal como o `rdc machine provision`. O `--provider kvm` cria um cluster de teste local (consulte [VMs Experimentais](/pt/docs/experimental-vms)).

## Inspecionar e alterar um cluster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Os pools `k8s-agent` escalam no local. Aumentar um pool desta forma só funciona, para já, com `--provider kvm`. Num fornecedor de cloud, crie primeiro a máquina e adicione-a com `rdc cluster join`. Aumentar um pool `ceph` faz-se diretamente com o cephadm.

## Obter um kubeconfig

```bash
rdc cluster kubeconfig prod
```

O kubeconfig é obtido por SSH a pedido e guardado em cache localmente com permissões apenas para o proprietário. Nunca é guardado no ficheiro de configuração.

## Fazer snapshot de um cluster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

O snapshot abrange todos os datastores com Ceph num único instante e não pára nada. É consistente em caso de falha: sincronize primeiro uma escrita específica se ela tiver de ser incluída. Os datastores no backend local são listados como estando fora do snapshot.

## Relacionado

- [Kubernetes](/pt/docs/kubernetes)
- [Plataforma Kubernetes](/pt/docs/kubernetes-platform)
- [Configuração da Máquina](/pt/docs/setup)
