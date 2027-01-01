---
title: "Pencadangan & Pemulihan"
description: "Ambil snapshot repositori terenkripsi ke penyimpanan chunk, dengan hanya sel yang berubah yang diunggah dan setiap snapshot dapat dipulihkan langsung, atau simpan salinan di mesin lain."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: id
sourceHash: "0d2da61a5cca09fd"
---

# Pencadangan & Pemulihan

Rediacc mencadangkan repositori terenkripsi dan memulihkannya di mesin yang sama atau mesin lain. Yang keluar dari mesin hanya ciphertext, dan untuk memulihkannya diperlukan kunci disk repositori dari konfigurasi.

Ada dua jalur yang terpisah. Repositori yang dicadangkan dengan satu cara tidak ikut dicadangkan dengan cara yang lain.

| Jalur | Perintah | Kegunaan |
|------|---------|-----|
| Snapshot ke penyimpanan chunk | `rdc backup snapshot` | Riwayat untuk kembali ke keadaan sebelumnya. Jalur utama |
| Salinan di mesin lain | `rdc repo push`, `rdc repo pull` | Keadaan saat ini di perangkat keras yang Anda kendalikan langsung. Tanpa akun cloud |

## Mengambil snapshot

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Proses pertama mengunggah semua sel yang sudah ditulis. Proses berikutnya hanya mengunggah sel yang belum ada di penyimpanan, dan setiap snapshot dapat dipulihkan langsung, tanpa rantai cadangan inkremental. Snapshot memerlukan server akun yang dapat dijangkau mesin dan repositori berlisensi; tanpa keduanya perintah ditolak, termasuk `--dry-run`. Lihat [Snapshot](/id/docs/backup-restore-snapshots).

## Memulihkan

`rdc backup restore` mengubah cadangan menjadi repositori yang aktif. Perintahnya sama untuk penyimpanan chunk maupun untuk salinan yang disimpan di sebuah mesin oleh push.

**Aturan pertama pemulihan:** Jangan pernah bekerja pada satu-satunya salinan milik pelanggan. Buat salinan lebih dulu, lalu pulihkan ke tempat baru.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Tampilkan id snapshot lengkap dengan `rdc backup manifests my-app -o json`; tabel hanya menampilkan bentuk pendeknya. Daftar itu juga memuat snapshot dari fork-nya dan dari mesin tempat repositori itu berada sebelumnya, masing-masing dengan repositori dan mesinnya.
2. Pilih titik waktunya dengan `--at`, yang menerima id snapshot atau waktu RFC 3339. Jika Anda memberi waktu, yang dipakai adalah snapshot terbaru repositori ini dari mesin ini pada atau sebelum waktu itu. Waktu yang tidak memiliki snapshot sebelumnya ditolak. Sebelum membaca apa pun, proses pemulihan menyebutkan dari repositori, mesin, dan waktu mana snapshot itu berasal. Jika snapshot itu milik repositori lain, misalnya fork, perintah bertanya lebih dulu, dan tanpa terminal perintah berhenti.
3. Beri nama hasilnya dengan `--as`. Pemulihan dengan nama baru tidak menimpa apa pun, dan nama yang sudah ada ditolak.
4. Tambahkan `--up` untuk men-deploy repositori setelah transfer.

Sebelum menempatkan apa pun, pemulihan mencoba membuka image yang sudah dirakit dengan kunci disk dari konfigurasi. Jika gagal, tidak ada yang ditempatkan dan hasil unduhan tetap disimpan untuk percobaan berikutnya. `--allow-unopenable` menempatkan image dari sebelum kunci disk diubah.

Rahasia yang disimpan di Rediacc tidak ikut kembali bersama pemulihan: jangan sertakan `--up`, tetapkan lagi dengan `rdc repo secret set <repo> --key <KEY> --value - --current ""`, lalu jalankan repositori dengan `rdc repo up <repo>`. Lihat [Rahasia repositori](/id/docs/repositories-secrets).

| Flag | Efek |
|------|--------|
| `--from <storeId>` | Membaca satu penyimpanan yang disebut, tanpa beralih ke penyimpanan lain. Lihat [Tujuan Cadangan](/id/docs/backup-destinations) |
| `--any-stream` | Dengan `--at`, menampilkan juga cadangan milik fork dan mesin lain, lalu menanyakan mana yang dipakai. Tanpa terminal, perintah berhenti setelah menampilkan daftar, dan dengan id snapshot flag ini mengonfirmasi bahwa repositori lain memang dimaksud |
| `--path <file-or-dir>` | Hanya memulihkan path tersebut, dengan `--at` |
| `--to <dir>` | Dengan `--path`, tempat untuk meletakkannya |
| `--no-seed` | Mengambil setiap chunk dari penyimpanan, yang membuktikan penyimpanan dapat dibaca |
| `--salvage` | Melanjutkan meski ada chunk yang hilang, dengan `--as`. Lihat [Verifikasi dan Perbaikan Cadangan](/id/docs/backup-restore-verify) |

[Penyimpanan konfigurasi](/id/docs/config-storage) mengembalikan kunci disk di mesin yang baru.

Cadangan hanya terbuka dengan kunci disk repositorinya, dan akun tidak pernah memilikinya dalam bentuk yang dapat dibaca. Kunci disk itu ada di konfigurasi workstation yang membuat repositori.

- **Dengan penyimpanan konfigurasi.** Jalankan `rdc auth login`, lalu `rdc vault enable`, tambahkan mesin baru, dan pulihkan. Kunci pembuka atau kode pemulihan membuka penyimpanan.
- **Tanpa penyimpanan konfigurasi.** Salin file konfigurasi workstation lama, atau cadangan file tersebut, ke direktori konfigurasi dan sebut file itu dengan `--config <name>`. Jika tidak ada salinan file itu yang tersisa, tidak seorang pun dapat membuka cadangan repositori. `rdc vault enable` mencegah hal ini, asalkan dijalankan sebelum file itu hilang.

## Retensi

Server menghapus snapshot lama menurut kebijakan retensi per silsilah repositori. Tetapkan kebijakan dengan `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Aturan, pratinjau, dan penghapusan tertunda ada di [Retensi dan Penyimpanan Cadangan](/id/docs/backup-restore-retention).

## Penyimpanan cadangan yang di-hosting

Halaman Penyimpanan di portal pada `/account/backup-storage` menampilkan pemakaian cadangan yang di-hosting terhadap kuota paket beserta repositori yang memakainya. Mesin dengan lisensi gratis tidak memiliki pencadangan yang di-hosting. Jika melebihi kuota, cadangan yang sudah ada tetap disimpan dan unggahan baru diblokir sampai pemakaian turun atau paket ditingkatkan.

## Di bagian ini

- [Snapshot](/id/docs/backup-restore-snapshots): cara kerja, biaya, dan batasan.
- [Snapshot Dingin](/id/docs/backup-restore-cold): proses yang konsisten terhadap aplikasi.
- [Penyalinan Antarmesin](/id/docs/backup-restore-machine-copy): push, pull, dan migrasi.
- [Retensi dan Penyimpanan Cadangan](/id/docs/backup-restore-retention): kebijakan, penghapusan tertunda, pemakaian.
- [Verifikasi dan Perbaikan Cadangan](/id/docs/backup-restore-verify): tingkatan, pemeriksaan kunci disk, salvage.
- [Cadangan tingkat kritis](/id/docs/backup-restore-critical): target, hook, ukuran sel.
- [Pencadangan Terjadwal](/id/docs/backup-restore-schedules): strategi dan timer.

## Terkait

- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Unduh Cadangan](/id/docs/backup-download)
- [Pruning](/id/docs/pruning)
