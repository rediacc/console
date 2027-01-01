---
title: "Retensi dan Penyimpanan Cadangan"
description: "Tentukan berapa banyak riwayat snapshot yang disimpan, tunda permintaan yang menghapus data, dan baca penyimpanan aktif serta yang menunggu."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: id
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Retensi dan Penyimpanan Cadangan

Server menerapkan retensi pada penyimpanan chunk, sehingga tidak perlu prune di sisi klien. Sebuah kebijakan berlaku untuk satu garis keturunan repositori: repositori dan fork-nya berbagi satu riwayat, dan kebijakan yang ditetapkan pada nama tersebut berlaku untuk seluruh keluarga. Setiap aliran cadangan (satu repositori di satu mesin) juga dilindungi sendiri, sehingga retensi tidak pernah menghapus snapshot terbaru atau jangkar (anchor) saat ini milik sebuah aliran, dan fork yang memangkas riwayatnya tidak dapat menghabiskan batas minimum aliran lain.

Jika tidak ada kebijakan yang ditetapkan, berlaku default server atau paket.

## Menetapkan kebijakan

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Baca kebijakan yang berlaku dan asalnya dengan `rdc backup retention my-app`. Tanpa nama, perintah ini hanya menampilkan kebijakan yang pernah ditetapkan, dengan sebuah aplikasi dan fork-nya dalam satu baris.
2. Jalankan `preview` untuk melihat apa yang akan dihapus pada penyapuan berikutnya dan ruang yang dibebaskan. Tidak ada yang dihapus.
3. Jalankan `set` dengan sedikitnya satu aturan. `set` mengganti semua aturan, jadi berikan seluruh kebijakan setiap kali, dan `set` tanpa aturan ditolak.
4. Jalankan `clear` untuk kembali ke default. Setelah itu default berlaku, dan default juga menghapus cadangan yang lebih lama. Jika ada masa tunggu penghapusan tertunda, perubahan dapat berlaku belakangan.

| Aturan | Menyimpan |
|------|-------|
| `--keep-last <n>` | Snapshot paling baru |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | Snapshot terbaru dari masing-masing periode sebanyak jumlah itu |
| `--keep-within <duration>` | Setiap snapshot dalam rentang tersebut dari snapshot terbaru aliran, misalnya `24h` |
| `--stream <id>` | Menerapkan kebijakan pada satu aliran |

Sebuah strategi dapat membawa kebijakan untuk repositorinya: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, dan `--retention none` menghapusnya. Kebijakan itu berlaku untuk aplikasi yang dicakup oleh strategi itu sendiri. Strategi yang hanya mencakup sebuah fork tidak menetapkan kebijakan apa pun, karena fork berbagi riwayat dengan aplikasinya. Karena alasan yang sama, kebijakan pada sebuah aplikasi juga menghapus cadangan lama milik fork-nya.

Jika dua strategi dengan kebijakan berbeda mencakup aplikasi yang sama, tidak satu pun dari kedua kebijakan itu dikirim, dan `rdc backup schedule` menyebut kedua strategi tersebut. Beri keduanya `--retention` yang sama, keluarkan aplikasi itu dari salah satunya, atau tetapkan kebijakan untuk aplikasi itu sendiri dengan `retention set`. Kebijakan yang sudah berlaku tetap berlaku sampai saat itu, dan `rdc backup retention clear my-app` mengembalikan ke default.

Snapshot terbaru yang lolos pemeriksaan juga dilindungi, lihat [Verifikasi dan perbaikan](/id/docs/backup-restore-verify).

Satu snapshot dapat dihapus dengan `rdc backup snapshots delete my-app <snapshot-id>`. Data yang hanya dipakai snapshot itu dihapus 7 hari setelah [masa tunggu penghapusan](#delayed-destruction). Penghapusan snapshot milik fork ditolak jika memakai nama aplikasinya, jadi sebut fork-nya, misalnya `my-app:test`. Jika repositori sebuah snapshot sudah tidak ada di konfigurasi, snapshot itu harus dihapus oleh orang di terminal, yang mengetik id snapshot tersebut.

## Setelah repositori dihapus

| Yang dihapus | Cadangan cloud-nya |
|---------|-------------------|
| Aplikasi, oleh orang yang menyetujuinya dengan passkey | Cadangan tetap seperti adanya sampai 7 hari setelah mesin melepaskan disk, atau sampai [masa tunggu penghapusan](#delayed-destruction) berakhir jika itu lebih lambat. Setelah itu, 3 snapshot terbaru dari setiap aliran disimpan selama 90 hari, lalu kedaluwarsa |
| Aplikasi, oleh skrip atau AI, atau tanpa persetujuan tersebut | Cadangan tetap ada dan dihitung terhadap kuota paket, sampai orang menghapusnya |
| Aplikasi, dengan `rdc repo delete my-app --now --purge-backups` | Semuanya dihapus saat masa tunggu berakhir, termasuk milik fork-nya. Hanya orang yang dapat melakukan ini. Di dalam skrip, aplikasi dihapus, cadangannya tetap ada, dan perintah berakhir dengan kesalahan yang menyebutkan perintah untuk menghapus cadangan tersebut |
| Fork | Cadangan tetap ada dan dihitung terhadap kuota paket, sampai orang menghapusnya atau kebijakan retensi aplikasinya membuangnya |

Mesin menyimpan disk aplikasi setidaknya 7 hari, atau tidak sama sekali dengan `--now`.

Snapshot milik fork yang sudah dihapus disimpan bersama snapshot aplikasinya. Snapshot itu harus dihapus oleh orang, satu per satu, seperti dijelaskan di atas. `rdc backup purge my-app` menghapus semuanya sekaligus, bersama setiap cadangan aplikasi tersebut, saat masa tunggu penghapusan berakhir.

### Aplikasi sudah dihapus

Setelah penghapusan dengan `--now`, `rdc backup purge my-app` masih berfungsi. Setelah penghapusan dengan cara lain, nama aplikasi sudah tidak ada di konfigurasi, jadi cadangannya dihapus berdasarkan id-nya:

```bash
rdc backup purge --lineage <id>
```

1. Ambil perintah berisi id dari keluaran penghapusan, atau jalankan `rdc backup purge my-app`, yang menyebutkannya. `rdc backup usage` juga menampilkan daftar id.
2. Ketik id itu sekali lagi saat perintah memintanya.
3. Untuk membatalkannya sebelum masa tunggu berakhir, jalankan perintah yang sama dengan `--cancel`.

Jika fork dari aplikasi itu masih ada di konfigurasi, cadangan fork tersebut ikut dihapus, dan hanya orang di terminal yang dapat melakukannya. Tanpa cadangannya, aplikasi masih dapat dikembalikan dengan `rdc repo undelete` selama mesinnya menyimpan disk.

## Penghapusan tertunda

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Dengan masa tunggu `D` hari (0 sampai 30, default 7), penghapusan snapshot, purge repositori (`rdc backup purge`), dan perubahan retensi yang menyimpan lebih sedikit semuanya menunggu `D` hari, dan sampai saat itu dapat dibatalkan dengan `undelete` atau `purge --cancel`. Snapshot yang dihapus tetap dapat dipulihkan selama menunggu, dan pemilik serta admin langsung diberi tahu. Perubahan yang menyimpan lebih banyak berlaku seketika. Purge menghapus datanya saat masa tunggu berakhir. Setelah penghapusan snapshot atau perubahan yang menyimpan lebih sedikit, datanya dihapus `D + 7` hari setelah permintaan.

Batasan: yang menerapkan masa tunggu adalah server akun, bukan penyimpanan objek, jadi ini bukan penyimpanan WORM. Masa tunggu tidak melindungi dari pemilik atau admin yang menunggu sampai masa itu habis, atau dari hilangnya penyimpanan itu sendiri jika hanya ada satu tujuan.

## Penyimpanan aktif dan menunggu

`rdc backup usage` melaporkan dua angka. Live adalah data yang dapat dipulihkan dari snapshot yang disimpan, dan hanya angka ini yang dihitung terhadap kuota paket. Waiting adalah penyimpanan yang tidak lagi disebut oleh snapshot mana pun yang disimpan, ditahan selama masa tenggang 7 hari sebelum dihapus, dan tidak ditagih.

Penyimpanan yang menunggu dibatasi dua kali kuota paket. Jika melampaui batas itu, aliran yang melakukan commit kurang dari 60 menit yang lalu ditolak untuk mengunggah lagi sampai jumlahnya berkurang, dan proses tersebut tidak memenuhi [target perlindungannya](/id/docs/backup-restore-critical). Aliran yang berjalan setiap jam atau lebih jarang tidak pernah ditolak. `rdc backup reconcile --check` membandingkan catatan byte tersimpan dengan penyimpanan dan keluar dengan kode 1 jika ada perbedaan.

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Pruning](/id/docs/pruning)
- [Tujuan Cadangan](/id/docs/backup-destinations)
