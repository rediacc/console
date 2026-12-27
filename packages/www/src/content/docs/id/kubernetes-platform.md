---
title: "Platform Kubernetes"
description: "Penyimpanan, distribusi yang didukung, registry image, URL layanan, dan perangkat lunak pihak ketiga yang disertakan untuk klaster Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: id
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platform Kubernetes

Halaman ini menjelaskan apa yang disediakan klaster Rediacc di bawah beban kerja: penyimpanan, distribusi Kubernetes, penarikan image, dan URL layanan. Untuk perintahnya, lihat [Kubernetes](/id/docs/kubernetes) dan [Klaster Kubernetes](/id/docs/kubernetes-clusters).

## Penyimpanan

Volume persisten setiap repositori di-fork secara independen dari yang lain, dan fork berbagi data yang tidak berubah dengan sumbernya, sehingga siap dalam hitungan detik. Ada dua backend:

- **Ceph.** Volume berupa block image Ceph. Rediacc menyediakan pool Ceph di luar Kubernetes, dan setiap klaster serta setiap fork mendapat namespace sendiri untuk isolasi. Ceph juga menjadi backend repositori Docker biasa.
- **Lokal.** Tanpa Ceph, setiap volume berada di datastore mesin.

Lihat [Referensi Server: Penyimpanan](/id/docs/server-reference-storage) untuk perintah datastore.

## Distribusi

| Distribusi | Status |
|---|---|
| k3s | Default, tertanam dan diinstal oleh Rediacc. Traefik dan load balancer bawaannya dinonaktifkan dan digantikan proxy Rediacc. |
| Eksternal | Gunakan kubeconfig milik Anda. Pemeriksaan kesehatan dan akses kubeconfig berfungsi, dan perintah siklus hidup melaporkan bahwa perintah itu tidak berlaku. |

Fork dan migrasi klaster tidak dapat dijalankan pada distribusi yang tidak dapat menanamkan keadaannya, dengan pesan kesalahan yang jelas.

## Registry image

Cache pull-through opsional di node kontrol menghindari batas laju dari hulu dan penarikan yang ditolak. Cache ini menyimpan docker.io, ghcr.io, dan quay.io. Mirror peer-to-peer memungkinkan node berbagi image yang sudah ditarik, diaktifkan dengan `rdc cluster create --embedded-registry`. Registry ini hanya cache, dan fork serta pemindahan membawa image yang sudah dimiliki klaster.

## URL layanan

URL repositori Kubernetes meletakkan namespace di label paling kiri dan klaster di label kedua:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Dengan token Cloudflare, satu sertifikat wildcard dan satu catatan DNS mencakup klaster. Namespace dan fork mewarisi sertifikat wildcard dan catatan DNS induknya, sehingga URL fork langsung aktif. Tanpa token, setiap alamat mendapat [sertifikatnya sendiri](/id/docs/networking-tls). Router menemukan layanan yang diberi anotasi nilai `rediacc.*`, padanan label Docker di Kubernetes. Lihat [Jaringan](/id/docs/networking).

## Perangkat lunak pihak ketiga

Rediacc menyertakan beberapa binary pihak ketiga, termasuk k3s. Cetak versi, lisensi, dan URL sumbernya:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Terkait

- [Kubernetes](/id/docs/kubernetes)
- [Klaster Kubernetes](/id/docs/kubernetes-clusters)
- [Arsitektur](/id/docs/architecture)
