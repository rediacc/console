---
title: "Operasional Hub"
description: "Pantau lingkungan Hub dengan dasbor dan log audit, serta bersihkan data pengguna yang terbengkalai."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: id
sourceHash: "8207245f4d8e46db"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Operasional Hub

Halaman ini membahas tugas operasional untuk Hub yang sudah berjalan: dasbor, log audit, dan pembersihan data pengguna yang terbengkalai. Untuk pemasangan, lihat [Hub](/id/docs/hub).

## Dasbor

Setiap pengguna memiliki dasbor di `/_hub/dashboard` pada domain Hub. Dasbor menampilkan lingkungan yang berjalan beserta status dan templatenya, tautan sekali klik ke setiap rute, timer idle, serta pemakaian disk, jumlah kontainer, dan jumlah image per pengguna. Statistik diperbarui kira-kira setiap 30 detik.

## Log audit

Setiap peristiwa kontainer atau image yang dipicu pengguna pada daemon per pengguna (create, start, stop, destroy, kill, pull, push) ditambahkan sebagai satu baris JSON ke `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Log ini tetap berlanjut ketika kontainer dihapus dan kontainer baru dibuat. Batasi ukurannya dengan `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Membersihkan data terbengkalai

Data-root per pengguna menumpuk di host yang berjalan lama. Lihat pratinjaunya, lalu hapus data-root yang daemonnya sudah tidak ada dan yang lebih tua dari ambang batas (default 30 hari). Image di dalamnya ikut terhapus:

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Agar berjalan setiap hari, jadwalkan perintah kedua dengan penjadwal di host, misalnya cron. `--max-age` menerima jam, hari, atau minggu, seperti `12h`, `30d`, atau `2w`, tetapi tidak `0`.

## Menghentikan lingkungan pengguna

[Dasbor](#dashboard) memiliki tombol **Stop** pada setiap lingkungan. Pengguna menghentikan lingkungannya sendiri. Administrator melihat semua lingkungan dan dapat menghentikan masing-masing. Penghentian mengakhiri proses yang berjalan. Ruang kerja dan folder home tetap ada, kecuali dalam [mode sementara](/id/docs/hub-configuration#ephemeral-mode).

Untuk menunjuk administrator, isi `HUB_ADMIN_USERS` di `hub/.env` dengan nama pengguna mereka, dipisahkan koma, lalu mulai ulang Hub di mesin:

```bash
sudo systemctl restart rediacc-hub
```

Mulai ulang tidak menghentikan lingkungan, dan pengguna tetap dalam keadaan masuk.

Root juga dapat bekerja di mesin Hub, tanpa perlu masuk ke Hub. Jika Hub mendengarkan di port selain 7112, tambahkan `--port <port>`:

```bash
sudo renet hub status           # all containers, as JSON
sudo renet hub stop alice       # stop one user's container
sudo renet hub signout alice    # end one user's sign-in, --all for everyone
```

Menghapus pengguna di penyedia baru berlaku saat pengguna itu mencoba masuk lagi. `signout` mengakhiri akses sekarang juga dan menutup terminal yang terbuka, tetapi lingkungan tetap berjalan sampai `stop` atau batas waktu idle. Keluarkan pengguna sebelum menghentikan lingkungan, karena permintaan berikutnya dari pengguna yang masih masuk akan memulai lingkungan itu lagi.

`HUB_ADMIN_USERS`, ketiga perintah, dan `--max-age` dalam hari atau minggu memerlukan agen Rediacc yang lebih baru dari 4.0.1. `rdc machine setup <machine>` memperbaruinya.

## Terkait

- [Hub](/id/docs/hub)
- [Konfigurasi Hub](/id/docs/hub-configuration)
- [Hub OAuth](/id/docs/hub-oauth)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
