---
title: "Kubernetes"
description: "Jalankan Kubernetes dengan model repositori yang sama seperti Docker: repositori adalah namespace, dan klaster yang sedang berjalan dapat di-fork atau dipindahkan beserta datanya."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: id
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Klaster Kubernetes mengikuti model yang sama dengan repositori Docker. Klaster adalah sekumpulan mesin yang diberi nama, repositori adalah namespace di dalamnya, dan fork menyalin data secara instan. Klaster yang sedang berjalan, termasuk datanya, dapat di-fork, atau dipindahkan ke mesin lain pada penyimpanan Ceph yang sama dengan peralihan singkat. Beban kerja dimulai ulang di tujuan, jadi ini adalah peralihan dengan durasi yang diukur, bukan peralihan tanpa waktu henti. Pemindahan ke klaster pada penyimpanan Ceph lain masih eksperimental: perintahnya mendukung, tetapi belum terbukti berhasil dari awal sampai akhir.

Klaster menjalankan [k3s](https://k3s.io/), yang diinstal dan dikelola oleh Rediacc.

## Konsep

| Konsep | Repositori Docker | Repositori Kubernetes |
|---|---|---|
| Tempat berjalan | Daemon Docker terisolasi | Namespace dalam klaster |
| Variabel lingkungan | `DOCKER_HOST` | `KUBECONFIG` |
| Di-deploy oleh | `renet compose` di Rediaccfile | File di `manifests/`, diterapkan oleh `rdc repo up` |
| Fork | Salinan repositori | Salinan namespace dan volumenya |
| Salinan seluruh klaster | Tidak berlaku | `rdc cluster fork`, `rdc cluster migrate` |

Node klaster didaftarkan sebagai mesin biasa bernama `<cluster>-<pool>-<n>`. Perintah status dan terminal berfungsi pada node tersebut tanpa perubahan. Pencadangan ke penyimpanan hanya mencakup repositori Docker: repositori di klaster tidak disertakan.

## Membuat repositori di klaster

Tempat repositori berada menentukan runtime-nya. Tidak ada flag tipe.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Sebagian besar perintah repositori menerima repositori Kubernetes dan menentukan sendiri penempatannya: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync`, dan lainnya. Untuk memakai `kubectl` secara langsung:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Deploy di klaster

`rdc repo up` menerapkan setiap file di folder `manifests/` repositori ke namespace-nya, lalu menjalankan `up()` dari Rediaccfile. Subfolder tidak dibaca. Rediaccfile tidak memerlukan perintah apa pun untuk manifest:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` diatur di kedua fungsi, dan `DOCKER_HOST` tidak. Rediaccfile yang berisi `renet compose` ditolak di klaster, sehingga satu Rediaccfile tidak dapat melayani mesin sekaligus klaster. Rediacc tidak mengubah file compose menjadi manifest.

## Membuat fork repositori

```bash
rdc repo fork orders --tag joseph
```

Perintah ini membuat namespace `orders-joseph` di klaster yang sama, menyalin setiap volume, dan men-deploy beban kerjanya. Dengan token Cloudflare, URL fork langsung aktif di bawah sertifikat wildcard milik induknya. Fork selalu menyalin data dan hanya memakan waktu beberapa detik, berapa pun ukuran datanya. Lihat [Jaringan](/id/docs/networking) untuk URL.

## Membuat fork atau memindahkan seluruh klaster

Operasi tingkat klaster mencakup seluruh klaster beserta semua repositorinya:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Salinannya bersifat crash-consistent, sama seperti setelah daya dimatikan lalu dinyalakan. Secara default, fork klaster menyimpan penulisan di overlay sementara (`--writes local`). Berikan `--writes ceph` untuk klon yang permanen. Tujuan fork harus klaster yang berbeda, karena dua klaster tidak dapat berbagi satu host.

## Terkait

- [Klaster Kubernetes](/id/docs/kubernetes-clusters): mendeklarasikan, menyediakan, menskalakan, dan membuat snapshot
- [Platform Kubernetes](/id/docs/kubernetes-platform): penyimpanan, distribusi, registry, dan URL
- [Jaringan](/id/docs/networking)
- [Arsitektur](/id/docs/architecture)
