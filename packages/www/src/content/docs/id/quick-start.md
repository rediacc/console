---
title: Mulai Cepat
description: Instal rdc, tambahkan server, dan jalankan layanan berbasis kontainer di repositori terenkripsi.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: id
sourceHash: "221846a8e7bff970"
---

# Mulai Cepat

Rediacc menjalankan lingkungan kontainer yang terenkripsi dan terisolasi di server milik pelanggan. Repositori adalah satu file terenkripsi di disk; saat dipasang (mount), repositori menjadi folder dengan daemon Docker dan data aplikasinya sendiri. Halaman ini memandu Anda dari workstation yang masih kosong hingga layanan yang berjalan beserta fork-nya.

Ada dua alat yang terlibat. `rdc` adalah CLI di workstation. Agen Rediacc berjalan di server dan diinstal oleh `rdc machine setup`, sehingga tidak ada yang perlu diinstal di server secara manual.

## Menginstal CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` memeriksa toolchain dan kunci SSH. Windows, pengelola paket, dan Docker dibahas di [Instalasi](/id/docs/installation); persyaratan server ada di [Persyaratan](/id/docs/requirements).

## Memberi rdc kunci SSH

Server harus memercayai kunci publik workstation.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Menambahkan dan menyiapkan server

Jika Anda punya akun, jalankan `rdc auth login` lalu [`rdc vault enable`](/id/docs/config-storage-sync) sebelum menambahkan server. Setelah itu, portal akun menampilkan daftar server dan aplikasi dari komputer ini.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Perintah kedua memindai kunci host, menginstal agen Rediacc, dan membuat datastore terenkripsi. Opsi-opsinya ada di [Penyiapan Mesin](/id/docs/setup).

## Membuat dan menjalankan repositori

1. Buat repositori berukuran 2 GB. Repositori dipasang dan daemon Docker-nya dimulai:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Lihat daftar templat dan terapkan salah satunya. Repositori memerlukan `docker-compose.yml` dan `Rediaccfile` sebelum apa pun dapat dimulai:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Mulai layanannya, lalu periksa keadaannya:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` memasang repositori jika diperlukan.

## Bekerja di dalam repositori

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code dan terminal terbuka di dalam sandbox repositori, tempat `docker ps` hanya menampilkan kontainer repositori ini. Tunnel meneruskan port kontainer ke `localhost`. Transfer file dan opsi lainnya ada di [Alat](/id/docs/tools).

## Membuat fork repositori

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Fork adalah salinan terisolasi yang berbagi data yang tidak berubah dengan aslinya, sehingga siap dalam hitungan detik sebesar apa pun repositorinya. Fork adalah tempat yang aman untuk menguji migrasi atau upgrade. Menghapus fork tidak mengubah aslinya.

## Mencadangkan dan memindahkan

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Snapshot dikirim ke penyimpanan chunk dan memerlukan server akun serta repositori berlisensi. `repo push` menyalin repositori ke mesin lain. Lihat [Pencadangan & Pemulihan](/id/docs/backup-restore) untuk jadwal, retensi, dan pemulihan.

## Terkait

- [Repositori](/id/docs/repositories) untuk mengubah ukuran, fork, dan promote
- [Layanan](/id/docs/services) untuk Rediaccfile
- [Jaringan](/id/docs/networking) untuk domain dan TLS
- [Arsitektur](/id/docs/architecture) untuk model isolasi
- [Panduan Migrasi](/id/docs/migration) untuk membawa proyek yang sudah ada
- [Aturan Rediacc](/id/docs/rules-of-rediacc) sebelum deploy produksi pertama
- [Pemecahan Masalah](/id/docs/troubleshooting)
