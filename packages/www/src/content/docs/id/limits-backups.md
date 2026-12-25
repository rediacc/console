---
title: Batas dan Kuota Cadangan
description: Batas proses bersamaan, retensi, dan kuota penyimpanan untuk cadangan Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: id
sourceHash: "d244d01bbed443e3"
---

# Batas dan Kuota Cadangan

Pencadangan dibatasi oleh aturan proses bersamaan, kebijakan retensi, dan kuota penyimpanan per langganan.

## Batas

| Batas | Nilai |
|---|---|
| Snapshot per repositori | Tidak ada batas selain kuota penyimpanan. Setiap snapshot dapat dipulihkan secara mandiri |
| Snapshot bersamaan untuk satu repositori | 1. Proses kedua dilewati, tidak diantrekan. Jalankan lagi sesudahnya |
| Snapshot dingin (cold) bersamaan | 1 per datastore. `rdc backup snapshot --cold` kedua langsung ditolak dan tidak menghentikan apa pun |
| Frekuensi pencadangan | Tidak ada jeda minimum. Batasi kecepatan unggah dengan `rdc backup strategy set <name> --bwlimit "6M"` |
| Pencadangan antarmesin | Didukung. Tujuan memerlukan ruang datastore yang cukup |

## Retensi

Tetapkan retensi dengan `rdc backup retention set` dan flag `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly`, atau `--keep-within`. Retensi diterapkan di sisi server. Lihat pratinjau sebuah kebijakan dengan `rdc backup retention preview`. `rdc backup retention clear` menghapus kebijakan, dan default dari paket atau server berlaku lagi. Setiap paket memiliki batas atasnya sendiri untuk nilai-nilai ini.

## Kuota penyimpanan

Snapshot disimpan di penyimpanan chunk yang di-hosting, dihitung per langganan dalam **byte unik yang tersimpan secara fisik**: yang benar-benar tersimpan setelah deduplikasi. Data yang dipakai bersama oleh beberapa snapshot, atau oleh repositori dalam satu keluarga fork, dihitung satu kali. Kuota per paket ada di [halaman harga](/id/pricing). Sebuah langganan dapat memiliki nilai khusus sendiri, jadi periksa angka sebenarnya:

```bash
rdc backup usage
```

Akun terdaftar (gratis) tidak memiliki penyimpanan yang di-hosting dan mencadangkan ke penyimpanan S3 miliknya sendiri.

Kuota diperiksa sebelum data dipindahkan. Snapshot yang akan melampaui kuota ditolak saat mesin meminta mengunggah. Mencapai kuota persis diizinkan, dan kelebihan satu byte ditolak. Unggahan yang masih berjalan dihitung sebagai terpakai. Melampaui kuota tidak pernah menghapus apa pun: unggahan baru berhenti dan snapshot yang ada tetap tersimpan.

## Saat langganan berakhir

Penyimpanan cadangan menjadi hanya baca. Snapshot yang ada tetap dapat dibaca, tetapi snapshot baru tidak diunggah. Jika paket berbayar berakhir dan akun beralih ke paket Free, data disimpan paling sedikit **30 hari**, lalu dihapus. Jika langganan kedaluwarsa tanpa peralihan itu, data disimpan selama **60 hari**. Penangguhan itu sendiri tidak menghapus apa pun. Pengembalian dana pada langganan menunda penghapusan.

Salinan antarmesin yang dibuat dengan `rdc repo push` tidak memakai kuota ini. Salinan itu disimpan di datastore tujuan dan dibatasi oleh ruang kosongnya.

## Terkait

- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Batas & Kuota](/id/docs/limits)
