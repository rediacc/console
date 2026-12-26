---
title: "Klaster Kubernetes"
description: "Deklarasikan, sediakan, skalakan, buat snapshot, dan hapus klaster dengan rdc cluster."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: id
sourceHash: "cb5828c9e951fc17"
---

# Klaster Kubernetes

Klaster adalah sekumpulan kelompok node (pool) bernama di jaringan privat. Klaster dideklarasikan di konfigurasi terlebih dahulu, baru kemudian disediakan. Halaman ini membahas perintah siklus hidupnya. Untuk model dan fork, lihat [Kubernetes](/id/docs/kubernetes).

## Membuat klaster

1. Deklarasikan klaster dan pool-nya. Belum ada yang disediakan:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   Spesifikasi pool berbentuk `name:role:count[:size]`. Peran yang tersedia adalah `ceph`, `k8s-server`, `k8s-agent`, dan `hyperconverged`. Sebuah klaster memiliki satu server kontrol: jika beberapa dideklarasikan, hanya yang pertama yang dipasang. Node hyperconverged menjalankan penyimpanan dan Kubernetes sekaligus, dan harus dipilih secara eksplisit karena keduanya berebut memori.

2. Sediakan mesinnya, siapkan agen Rediacc di tiap mesin, dan instal komponennya, dimulai dari Ceph:

   ```bash
   rdc cluster create prod
   ```

Penyedia cloud menyediakan mesin lewat OpenTofu, sama seperti `rdc machine provision`. `--provider kvm` membuat klaster uji lokal (lihat [VM Eksperimental](/id/docs/experimental-vms)).

## Memeriksa dan mengubah klaster

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

Pool `k8s-agent` diskalakan di tempat. Menambah pool dengan cara ini sejauh ini hanya berfungsi dengan `--provider kvm`. Di penyedia cloud, buat mesinnya dulu lalu tambahkan dengan `rdc cluster join`. Penambahan pool `ceph` dilakukan langsung dengan cephadm.

## Mendapatkan kubeconfig

```bash
rdc cluster kubeconfig prod
```

Kubeconfig diambil lewat SSH saat diperlukan dan disimpan sementara secara lokal dengan izin hanya untuk pemilik. Kubeconfig tidak pernah disimpan di file konfigurasi.

## Membuat snapshot klaster

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

Snapshot mencakup setiap datastore berbasis Ceph pada satu saat yang sama dan tidak menghentikan apa pun. Snapshot ini bersifat crash-consistent: jika penulisan tertentu harus ikut tercakup, lakukan sync lebih dulu. Datastore pada backend lokal dicantumkan sebagai tidak termasuk dalam snapshot.

## Terkait

- [Kubernetes](/id/docs/kubernetes)
- [Platform Kubernetes](/id/docs/kubernetes-platform)
- [Penyiapan Mesin](/id/docs/setup)
