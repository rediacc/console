---
title: "Repositori"
description: "Buat, pasang, tampilkan, fork, dan hapus repositori terenkripsi di mesin jarak jauh."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: id
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repositori

Repositori adalah unit terenkripsi dan terisolasi di mesin jarak jauh, dengan kuncinya sendiri yang disimpan di konfigurasi pelanggan. Setelah dipasang, repositori menyediakan sistem file terisolasi untuk data aplikasi, daemon Docker khusus yang terpisah dari milik host, dan rentang jaringan privat dengan alamat tersendiri untuk setiap layanan.

## Membuat repositori

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` dan `--size` (misalnya `5G` atau `50G`) wajib diisi. Perintah ini membuat nilai-nilai repositori, termasuk:

- **GUID repositori**: mengidentifikasi repositori di mesin.
- **Kunci disk**: frasa sandi yang membuka disk repositori dan cadangannya. Kunci disk disimpan di konfigurasi pelanggan, pada field `credential`, dan tidak disimpan di mesin.

> **Simpan kunci disk dengan aman.** Jika kunci disk hilang, data tidak dapat dipulihkan.

## Memasang dan melepas (mount dan unmount)

Pemasangan adalah bagian dari deployment: `rdc repo up` mendekripsi dan memasang repositori, lalu menjalankan Rediaccfile-nya. Tidak ada perintah pemasangan terpisah.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`--checkpoint` tidak diterima di versi ini. Aplikasi dimulai dari disknya. Untuk memulai dan menghentikan layanan, lihat [Layanan](/id/docs/services).

## Memeriksa status dan menampilkan daftar

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Daftar tersebut menampilkan kolom `Type`:

| Tipe | Arti |
|---|---|
| `grand` | Repositori tingkat teratas |
| `fork` | Fork dari repositori lain |
| `unknown` | CLI tidak dapat mengklasifikasikan repositori, biasanya sisa operasi yang terputus |

Bersihkan entri unknown dengan [`rdc machine prune --prune-unknown`](/id/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork adalah repositori baru yang berdiri sendiri, dengan GUID dan rentang jaringannya sendiri. Fork berbagi data yang tidak berubah dengan induknya, sehingga siap dalam hitungan detik berapa pun ukurannya, dan baru memakai disk tambahan saat datanya berubah.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork berawal dengan kunci disk dan data milik induk, termasuk kredensial yang tersimpan di file. Lihat [Yang tidak diisolasi Rediacc](/id/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Rahasia, izin GPU, dan izin hak istimewa tidak disalin. Fork berawal tanpa semua itu. Lihat [Rahasia](/id/docs/repositories-secrets).
- `--no-wait` membuat perintah selesai begitu kontainer dijalankan. Ikuti progresnya dengan `rdc machine status <machine> --containers`.

Untuk membekukan, menamai, dan menggabungkan fork seperti commit git, lihat [Branching ala Git](/id/docs/repo-branching).

## Memperbaiki kepemilikan

File yang diunggah dari workstation mempertahankan kepemilikan pengguna lokal. Serahkan file tersebut kepada pengguna universal `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` menetapkan pemilik lain. `--root-owned` menyerahkan file milik root kepada pemilik tersebut, dengan `--dry-run` untuk pratinjau dan `--undo` untuk membatalkannya. [Panduan migrasi](/id/docs/migration) menjelaskan kapan opsi ini dipakai.

## Memvalidasi dan menerapkan templat

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` memeriksa integritas sistem file. `template list` menampilkan templat yang tersedia.

## Menghapus

```bash
rdc repo delete my-app
```

Aplikasi dihentikan, dan mesinnya menyimpan disk selama setidaknya 7 hari. Sampai saat itu aplikasi dapat dikembalikan beserta datanya, rahasianya, dan cadangan cloud-nya:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Fork langsung dihapus, dan datanya tidak dapat dikembalikan. Seseorang juga dapat langsung menghapus aplikasi, dengan `--now` di terminal. Agen AI tidak dapat melakukannya.

Tambahkan `--dry-run` untuk pratinjau. Dengan `--now`, tambahkan `--purge-backups` agar cadangan cloud-nya dihapus setelah [masa tunggu penghapusan](/id/docs/backup-restore-retention#delayed-destruction), secara default 7 hari, tanpa menunggu kedaluwarsa.

## Terkait

- [Penyimpanan dan ukuran](/id/docs/repositories-storage): ubah ukuran, trim, dan pertumbuhan otomatis
- [Batas sumber daya](/id/docs/repositories-limits): memori, CPU, I/O, dan volume RAM
- [Rahasia](/id/docs/repositories-secrets): kredensial saat deployment
- [Memigrasikan repositori](/id/docs/repositories-migrate): jalannya pemindahan dan pembersihan
- [Layanan](/id/docs/services)
