---
title: "Panduan Migrasi"
description: "Pindahkan proyek yang sudah ada, beserta file, layanan Docker, dan databasenya, ke repositori Rediacc terenkripsi."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: id
sourceHash: "4501bb7c04b05623"
---

# Panduan Migrasi

Proyek yang sudah ada, baik di server tradisional maupun di mesin development, dipindahkan ke repositori terenkripsi dalam enam langkah: buat repositori, unggah file, perbaiki kepemilikan, tambahkan Rediaccfile, sesuaikan file compose, lalu jalankan layanannya. Prasyaratnya adalah [CLI rdc](/id/docs/installation) yang sudah terinstal dan mesin yang sudah melalui [Penyiapan Mesin](/id/docs/setup).

Sebuah repositori menampung aplikasi dan datanya. Sistem operasi server sumber tidak ikut dipindahkan.

## Periksa aplikasi lebih dulu


`rdc repo import-check` memeriksa aplikasi di tempatnya berjalan saat ini dan menyiapkan pemindahannya. Perintah ini hanya membaca: tidak mengubah apa pun di sumber, tidak menginstal apa pun di sana, dan tidak menjalankan satu pun langkah yang dicetaknya.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Sumbernya adalah mesin Linux yang menerima kunci SSH dari konfigurasi. Mesin itu tidak memerlukan `rdc machine setup`. Tanpa `-m`, perintah memeriksa komputer tempat perintah itu dijalankan, dan `--path <dir>` memeriksa direktori kode sumber.

Laporan diawali satu baris untuk tiap aplikasi beserta hasil penilaiannya:

| Penilaian | Arti |
|---------|---------|
| ready | Repositori menerima file compose apa adanya |
| needs changes | Repositori menerimanya setelah perubahan yang tercantum |
| needs a container first | Aplikasi berjalan di luar kontainer, atau kode sumbernya tidak memiliki Dockerfile |
| cannot be moved as it is | Repositori menolak pengaturan yang dipakai aplikasi, atau aplikasi hanya berjalan di Windows |
| unknown | Ada yang tidak dapat dibaca, dan laporan menyebutkan apa |

Aplikasi yang siap atau memerlukan perubahan juga mendapat ukuran repositori, draf Rediaccfile, dan perintah pemindahan secara berurutan. Laporan menyebut nama rahasia dan tidak pernah menampilkan nilainya. Laporan diakhiri dengan hal-hal yang tidak diperiksa. Dengan `-o json`, agen AI membaca laporan yang sama.

Database tidak boleh disalin file demi file saat sedang menulis. Langkah-langkahnya menghentikan aplikasi selama penyalinan dan menjalankannya lagi sesudahnya.

Mesin Windows tidak dapat diperiksa. Perintah menyatakannya dan mencetak daftar periksa sebagai gantinya. Dengan `--path`, perintah membaca proyek .NET di direktori kode sumber dan memberi tahu mana yang dapat berjalan di Linux.

## 1. Buat repositori

Tentukan ukurannya untuk proyek ditambah image Docker dan data kontainer.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Repositori yang dihentikan dapat diperbesar dengan `rdc repo resize`, dan yang sedang berjalan dengan `rdc repo expand`.

## 2. Unggah file

Pasang (mount) repositori tanpa menjalankan layanan, lihat pratinjau transfernya, lalu unggah.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Jika hasil sinkronisasi berikutnya harus sama persis dengan direktori lokal, tambahkan `--mirror`. Opsi ini menghapus file di sisi jarak jauh yang tidak ada di lokal, jadi jalankan dulu dengan `--dry-run`. Opsi lainnya ada di [Alat](/id/docs/tools).

## 3. Perbaiki kepemilikan file

File yang diunggah membawa kepemilikan pengguna lokal. File repositori memiliki satu pemilik bersama, sehingga VS Code, terminal, dan alat-alat memiliki akses yang sama. Perintah ini menerapkannya:

```bash
rdc repo admin ownership my-project
```

Jika ada kontainer Docker, perintah ini mendeteksi direktori data yang dapat ditulisinya dan melewatinya, karena layanan seperti MariaDB atau Nextcloud memakai pengguna mereka sendiri sebagai pemilik filenya.

- Jalankan setelah mengunggah.
- Jalankan lagi setelah `repo up` pertama jika direktori data harus dikecualikan. Sebelum kontainer pernah berjalan, tidak ada yang dikecualikan, dan kontainer membuat ulang datanya saat pertama kali dijalankan.
- `--uid <uid>` memilih pemilik lain untuk file lama. Pertahankan nilai default untuk repositori baru.

## 4. Tambahkan Rediaccfile

`Rediaccfile` di direktori root proyek menentukan cara layanan dijalankan dan dihentikan.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Gunakan `renet compose --`, perintah agen Rediacc di mesin, jangan pernah `docker compose` atau `sudo docker`. Pembungkus ini menambahkan jaringan host, alamat per layanan, dan penemuan layanan yang diandalkan repositori, dan `docker compose` biasa ditolak saat validasi. `sudo` juga membuang `DOCKER_HOST`, sehingga kontainer dikirim ke daemon sistem. Rincian siklus hidup ada di [Layanan](/id/docs/services).

## 5. Sesuaikan file compose

Hapus pemetaan `ports:` dan `network_mode`, lalu hubungkan layanan berdasarkan namanya. Rinciannya dan contoh sebelum-sesudah ada di [Memigrasikan File Compose](/id/docs/migration-compose).

## 6. Jalankan layanan

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` memasang repositori, menjalankan daemon Docker-nya, dan menjalankan `up()` dari Rediaccfile. Agar layanan berjalan otomatis setelah server di-reboot, jalankan `rdc repo admin autostart enable my-project`, yang menyimpan kunci di server sehingga siapa pun yang memiliki akses root dapat memasang repositori itu. Lihat [Autostart saat boot](/id/docs/services-autostart).

## Database dan dependensi

Untuk proyek dengan database, seperti WordPress dengan MariaDB atau API dengan Redis, unggah file, jalankan `repo up` agar kontainer membuat direktori datanya, lalu jalankan perbaikan kepemilikan. Database yang sudah berisi data dihentikan di sumber sebelum filenya disalin, atau dipindahkan dengan alat dump-nya sendiri. Lewati `node_modules` saat mengunggah dan instal dependensi di `up()`.

## Pemecahan masalah

| Gejala | Solusi |
|---------|-----|
| Permission denied setelah mengunggah | Jalankan `rdc repo admin ownership my-project` |
| Kontainer berhenti berfungsi setelah perbaikan kepemilikan | Hentikan dengan `rdc repo down`, hapus direktori data kontainer itu, lalu jalankan `rdc repo up`; kontainer akan membuatnya kembali |
| Kontainer tidak mau berjalan | Baca `rdc repo logs my-project -c <container>` dan pastikan layanan dijalankan lewat `renet compose` |

## Terkait

- [Memigrasikan File Compose](/id/docs/migration-compose)
- [Layanan](/id/docs/services)
- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
