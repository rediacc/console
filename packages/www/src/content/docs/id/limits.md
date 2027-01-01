---
title: Batas & Kuota
description: >-
  Referensi tentang batas, nilai maksimum, dan kuota yang berlaku untuk
  repositori, layanan, jaringan, dan penyimpanan Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: id
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Batas & Kuota

Halaman ini mengumpulkan batas-batas yang memengaruhi sebuah deployment. Tiga di antaranya bersifat tetap dan tidak berubah mengikuti perangkat keras: 61 layanan per repositori, kernel Linux minimal 6.1, dan batas sertifikat per domain dari Let's Encrypt. Selebihnya fleksibel dan bertambah seiring kemampuan mesin. Angka yang bergantung pada paket (ukuran repositori, pengguna, repositori, penyimpanan cadangan yang di-hosting) ada di [halaman harga](/id/pricing).

## Layanan per repositori

Satu repositori menjalankan hingga **61 layanan** sekaligus. Setiap layanan mendapat alamat IP privat sendiri, dan blok alamat sebuah repositori memuat 61 slot. Mencapai batas ini biasanya menandakan masalah arsitektur: pindahkan sidecar dan agen pemantauan ke repositori terpisah, atau kurangi jumlah proses yang berdiri sendiri.

## Repositori dan fork

Tidak ada batas tetap untuk jumlah repositori per mesin. Disk, RAM, dan CPU yang menentukan:

| Sumber daya | Pengaruh |
|---|---|
| Disk | Setiap repositori dienkripsi dan disimpan di pool datastore, dan semua repositori harus muat di dalamnya |
| RAM | Setiap repositori yang berjalan memulai daemon Docker dan kontainernya sendiri |
| CPU | Operasi menjalankan, mencadangkan, dan membuat fork secara paralel menambah beban sementara |

Mesin dengan RAM 32 GB dan penyimpanan 500 GB lazim menjalankan 100 repositori atau lebih. Fork juga tidak dibatasi. Fork berbagi data yang tidak berubah dengan sumbernya, memiliki alamat dan daemon Docker sendiri, dan hanya memakai disk untuk data yang ditulis setelah dibuat.

## Ukuran datastore dan repositori

Datastore adalah pool berukuran tetap yang dibuat saat penyiapan mesin. Ukurannya tidak pernah bertambah sendiri.

- Ukuran minimum yang disarankan adalah 50 GB, dan maksimumnya sebesar disk.
- [Perbesar pool](/id/docs/setup-datastore#grow-a-datastore) secara manual. Pool dari penyiapan mesin diperbesar selagi digunakan, pool lokal tambahan secara offline.
- Pool memerlukan **kernel Linux 6.1 atau lebih baru**.

Setiap repositori memiliki ukuran maksimum yang ditetapkan saat dibuat, secara default 10 GB. Ubah secara manual dengan `rdc repo resize`, atau atur [kebijakan ukuran otomatis](/id/docs/repositories-storage#automatic-size-policy) agar mesin memperbesarnya secara online hingga batas atas yang ditentukan. Hanya repositori yang bertambah otomatis, pool tidak pernah. Repositori hanya menempati ruang sebanyak yang ditulis, dan [`repo trim`](/id/docs/repositories-storage#reclaim-space-with-trim) mengembalikan ruang yang dibebaskan ke pool. Jumlah seluruh kuota dapat melebihi ukuran pool, jadi pantau [laporan kesehatan penyimpanan](/id/docs/monitoring#storage-health).

## CLI

| Batas | Nilai |
|---|---|
| Perintah `rdc` bersamaan per mesin | Tidak terbatas; masing-masing membuka koneksi SSH sendiri |
| Repositori yang dijalankan bersamaan (`repo up --all`) | 3 secara default, diatur dengan `--concurrency` |
| Durasi sesi `rdc` | Tanpa batas waktu |

## Terkait

- [Port, rute, dan sertifikat](/id/docs/limits-networking)
- [Batas dan kuota cadangan](/id/docs/limits-backups)
- [Sistem yang didukung dan batas checkpoint](/id/docs/limits-platform)
- [Persyaratan](/id/docs/requirements)
