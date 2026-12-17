---
title: "Kubernetes Kümeleri"
description: "rdc cluster ile kümeleri tanımlayın, sağlayın, ölçeklendirin, anlık görüntüleyin ve kaldırın."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: tr
sourceHash: "155c44d3026e15c4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Kubernetes Kümeleri

Küme, özel bir ağdaki adlandırılmış düğüm havuzları kümesidir. Önce yapılandırmada tanımlanır, sonra sağlanır. Bu sayfa yaşam döngüsü komutlarını kapsar. Model ve fork'lar için bkz. [Kubernetes](/en/docs/kubernetes).

## Küme oluşturma

1. Kümeyi ve havuzlarını tanımlayın. Henüz hiçbir şey sağlanmaz:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:3
   ```

   Bir havuz tanımı `name:role:count[:size]` biçimindedir. Roller `ceph`, `k8s-server`, `k8s-agent` ve `hyperconverged`'dir. Hiper yakınsak düğümler depolamayı ve Kubernetes'i birlikte çalıştırır ve ikisi bellek için rekabet ettiğinden açıkça seçilmesi gereken bir tercihtir.

2. Makineleri sağlayın, her birinde Rediacc ajanını kurun ve bileşenleri, önce Ceph olmak üzere yükleyin:

   ```bash
   rdc cluster create prod
   ```

Bulut sağlayıcıları, `rdc machine provision` gibi OpenTofu üzerinden sağlama yapar. `--provider kvm` yerel bir test kümesi oluşturur (bkz. [Deneysel VM'ler](/en/docs/experimental-vms)).

## Kümeyi inceleme ve değiştirme

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool k8s --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

`k8s-agent` havuzları yerinde ölçeklenir. Bir `ceph` havuzunu büyütmek doğrudan cephadm ile yapılır.

## Kubeconfig alma

```bash
rdc cluster kubeconfig prod
```

Kubeconfig, istek üzerine SSH ile getirilir ve yerelde yalnızca sahibin izinleriyle önbelleğe alınır. Yapılandırma dosyasında asla saklanmaz.

## Kümeyi anlık görüntüleme

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Anlık görüntü, Ceph destekli her veri deposunu tek bir anda kapsar ve hiçbir şeyi durdurmaz. Çökme tutarlıdır: belirli bir yazmanın dahil olması gerekiyorsa önce onu eşitleyin. Yerel arka uçtaki veri depoları anlık görüntünün dışında listelenir.

## İlgili sayfalar

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes platformu](/en/docs/kubernetes-platform)
- [Makine Kurulumu](/en/docs/setup)
