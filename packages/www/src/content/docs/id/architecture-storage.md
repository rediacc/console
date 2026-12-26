---
title: Penyimpanan dan Enkripsi
description: Cara repositori dienkripsi saat tersimpan dengan kunci yang disimpan di konfigurasi pelanggan, dua backend datastore, dan repositori Kubernetes
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: id
sourceHash: "f5d9b49f65289ae0"
---

# Penyimpanan dan enkripsi

Pada kedua backend penyimpanan, setiap repositori dienkripsi saat tersimpan dengan kuncinya sendiri, dan kunci itu disimpan di konfigurasi pelanggan. Repositori berada di datastore milik masing-masing mesin. Halaman ini membahas apa yang dilindungi enkripsi, dua backend datastore, dan repositori Kubernetes. Untuk rancangan keseluruhan, lihat [Arsitektur](/id/docs/architecture).

Repositori disimpan di datastore server (default `/mnt/rediacc`). Setiap repositori:

1. Memiliki frasa sandi yang dibuat secara acak, disebut kunci disk.
2. Dienkripsi secara utuh: data aplikasi, image Docker, dan volume.
3. Terbuka hanya selama dipasang (mount), dan hanya dengan kunci disknya.

Kunci disk disimpan di konfigurasi CLI dan **tidak pernah** di server, sehingga selama aplikasi dihentikan dan terkunci, tidak ada yang dapat membaca data tanpanya, bahkan dengan akses root di server atau salinan disknya. Selama aplikasi berjalan, orang yang memiliki akses root di server bisa membacanya. Jika autostart diaktifkan, sebuah kunci sekunder tetap berada di server agar repositori dipasang saat boot. Lihat [Autostart](/id/docs/services-autostart).

## Backend penyimpanan

Backend dipilih sekali, saat datastore dibuat.

| Backend | Tempat data berada | Fork |
|---|---|---|
| **Local** (default) | Datastore di disk milik mesin itu sendiri | Siap dalam hitungan detik berapa pun ukurannya, disk tambahan hanya terpakai seiring fork berubah |
| **Ceph RBD** | Sebuah image di klaster Ceph eksternal | Sama, dan satu datastore utuh dapat di-fork sekaligus dengan `rdc datastore fork` |

Kedua backend menyajikan model repositori yang sama, sehingga perintah `repo`, cadangan, dan fork berperilaku identik. Dengan Ceph, tenant diisolasi satu sama lain di dalam klaster Ceph. Setiap repositori dienkripsi dengan kuncinya sendiri pada kedua backend. Volume Ceph di bawahnya tidak dienkripsi untuk kedua kalinya. Lihat [Penyiapan Mesin](/id/docs/setup) untuk menginisialisasi setiap backend dan [Referensi Server](/id/docs/server-reference) untuk perintah datastore.

## Repositori Kubernetes

Sebuah mesin juga dapat menampung **klaster**. Klaster adalah wadahnya, dan repo Kubernetes adalah namespace di dalamnya.

- Klaster, termasuk state dan datanya, di-fork dan dimigrasikan sebagai satu kesatuan.
- Repo Kubernetes adalah namespace `<repo>` beserta volumenya. Persistent volume setiap repo di-fork secara terpisah dari yang lain.
- `KUBECONFIG` disuntikkan sebagaimana `DOCKER_HOST` untuk repositori Docker.

`rdc cluster fork` mengkloning seluruh klaster, termasuk datanya, dan `rdc cluster migrate` memindahkannya ke mesin lain pada penyimpanan Ceph yang sama dengan cutover singkat. Lihat [Kubernetes](/id/docs/kubernetes) untuk modelnya, perintahnya, dan waktu cutover yang terukur.

## Terkait

- [Arsitektur](/id/docs/architecture)
- [Penyiapan Mesin](/id/docs/setup)
- [Kubernetes](/id/docs/kubernetes)
