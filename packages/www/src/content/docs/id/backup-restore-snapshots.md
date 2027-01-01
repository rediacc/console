---
title: "Snapshot Cadangan"
description: "Cara kerja snapshot penyimpanan chunk, biayanya terhadap kuota, dan apa yang tidak dijanjikannya."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: id
sourceHash: "0d7c86a79b40bf93"
---

# Snapshot Cadangan

Snapshot adalah salinan repositori yang lengkap dan terenkripsi pada satu titik waktu. Data yang sudah ada di penyimpanan cadangan tidak pernah diunggah dua kali. Sifat-sifat di bawah ini berasal dari prinsip itu.

## Sifat

- **Hanya perubahan yang memakan biaya.** Proses pertama mengunggah semua data yang sudah ditulis. Proses berikutnya hanya mengunggah data yang berubah dan belum ada di penyimpanan.
- **Data yang identik disimpan sekali.** Snapshot berbagi data yang tidak berubah, begitu pula repositori dan [fork](/id/docs/tutorial-forking)-nya.
- **Pemulihan tidak melambat seiring bertambahnya usia cadangan.** Setiap snapshot dipulihkan langsung, tanpa menerapkan ulang rantai inkremen. Ruang yang tidak pernah ditulis tetap kosong, sehingga pemulihan hanya memakai disk sebesar yang dibutuhkan data.
- **Setiap snapshot berdiri sendiri.** Tidak ada cadangan penuh yang harus disimpan, dan tidak ada inkremen rusak yang membuat snapshot berikutnya tidak berlaku.
- **Verifikasi memeriksa setiap bagian yang tersimpan terhadap checksum-nya.** Lihat [Verifikasi dan Perbaikan Cadangan](/id/docs/backup-restore-verify).
- **Proses yang terputus dapat dilanjutkan.** Data yang sudah sampai tidak dikirim lagi.

## Perintah

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opsi | Efek |
|--------|--------|
| `--dry-run` | Hanya merencanakan. Tetap memerlukan lisensi dan server akun |
| `--cold` | Menghentikan kontainer selama pembekuan. Lihat [Snapshot Dingin](/id/docs/backup-restore-cold). Tidak dapat digabungkan dengan `--dry-run` |
| `--reseed` | Mengabaikan anchor lokal dan mengunggah inventaris penuh. Kuota dibebankan ulang |
| `--accept-identity-change` | Menjadikan image sebagai baseline baru setelah identitas enkripsi repositori berubah atau repositori mengecil. Proses terjadwal tidak pernah memakai opsi ini |
| `--bwlimit <rate>` | Batas kecepatan unggah, tanpa batas secara default |
| `--read-bwlimit <rate>` | Batas kecepatan membaca image dari disk (default `50M`, `0` = tanpa batas) |
| `--parallelism <n>` | Jumlah chunk yang diunggah sekaligus (default 4) |
| `--hash-parallelism <n>` | Jumlah worker hashing (default 1, `0` = satu per CPU, hingga 16) |
| `--cpu-limit <percent>` | Batas atas CPU, 1-100 (default 50) |

## Biaya

Kuota menghitung byte fisik unik yang tersimpan setelah deduplikasi, sehingga tiga puluh snapshot dari repositori yang jarang berubah memakan biaya mendekati satu snapshot. `rdc backup usage` menampilkan byte yang tersimpan terhadap kuota. Kuota tiap paket ada di [halaman harga](/id/pricing). Mesin dengan lisensi gratis tidak memiliki pencadangan yang di-hosting, dan perintah pencadangan menolaknya dengan pesan upgrade.

## Apa yang tidak dijanjikan snapshot

- **Satu repositori setiap kali.** Dua repositori yang saling bergantung tidak diambil sebagai pasangan yang terkoordinasi.
- **Bukan replikasi berkelanjutan.** Penulisan sejak snapshot terakhir dapat hilang.
- **Bukan WORM bersertifikat.** Sel hanya dapat dibuat, tidak ditimpa, izin akses milik mesin tidak dapat menghapus, dan penghapusan terjadi di sisi server menurut retensi. Hal itu mencegah mesin yang disusupi menghancurkan cadangannya, tetapi bukan sertifikasi kepatuhan.

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Retensi dan Penyimpanan Cadangan](/id/docs/backup-restore-retention)
