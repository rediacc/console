---
title: "Cadangan yang Hanya Menyalin Perubahan"
description: "Cadangkan database besar setiap hari dan simpan hanya data yang berubah sejak proses terakhir."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: id
sourceHash: "c81d9aebd85c1470"
---

> **Cadangkan Setiap Hari, Salin Hanya yang Berubah.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan bagaimana Rediacc mencadangkan database besar. Kami perusahaan rintisan yang belum memiliki pelanggan berbayar, jadi anggaplah ini sebagai skenario yang menjadi sasaran rancangan produk kami, bukan studi kasus yang sudah rampung. Ukuran sebesar itu memerlukan pesanan Enterprise yang mengizinkannya: tanpa itu, satu aplikasi dapat menampung hingga 1 TB.

## Masalahnya

Mehmet menangani DevOps di sebuah perusahaan e-commerce. Tim membuat **salinan penuh** database 10 TB miliknya setiap hari.

**Kelemahan cara lama:**
* Setiap salinan penuh membaca, mengirim, dan menyimpan **seluruh 10 TB dari awal lagi**
* Penyimpanan makin penuh, padahal sedikit yang berubah dari satu hari ke hari berikutnya
* Satu salinan memakan waktu berjam-jam dan masuk ke jam kerja

## Dampak Krisis

* Biaya penyimpanan menjadi **terlalu berat** bagi anggaran TI
* Jendela pencadangan melebihi waktu pemeliharaan yang tersedia
* Kinerja sistem menurun selama pencadangan
* Risiko kehilangan data meningkat akibat cadangan yang tidak lengkap

## Solusi Rediacc

Mehmet menemukan Rediacc. Dengannya:

![Diagram Pencadangan](/img/backup-optimization.svg)

### Teknologi Pencadangan Cerdas
* Setiap cadangan dapat dipulihkan seperti **cadangan penuh**, tetapi hanya **data yang berubah** yang disimpan secara fisik
* Misalnya, jika ada **perubahan rata-rata 100 GB per hari** dalam database 10 TB, sistem **hanya merekam 100 GB itu**
* Setiap snapshot **dipulihkan secara langsung**, tanpa rantai inkremental. Rahasia yang disimpan di Rediacc tidak ikut kembali dan diatur lagi dengan `rdc repo secret set`

### Keunggulan Utama

**1. Penghematan Biaya**
* Dengan perubahan harian **100 GB**, pencadangan harian selama sebulan menambah **sekitar 3 TB** pada 10 TB pertama, bukan **300 TB** salinan penuh harian

**2. Berfungsi dengan Stack Apa Pun**
* Rediacc mencadangkan seluruh disk repositori, sehingga dapat dipakai dengan database apa pun yang berjalan di sana, misalnya **MySQL, PostgreSQL, MongoDB**, atau SQL Server
* Tidak perlu **keahlian terpisah** untuk sistem yang berbeda

**3. Siklus Lebih Cepat, Perangkat Keras Lebih Sedikit**
* Cadangan berikutnya hanya mengunggah yang berubah, sehingga waktunya lebih singkat daripada yang pertama
* Dalam contoh ini, setiap cadangan berikutnya menyalin **data 99% lebih sedikit** daripada salinan penuh (100 GB, bukan 10 TB)

## Hasil

Dengan Rediacc, tim tersebut:
* Menyimpan **sekitar 13 TB** setelah sebulan dalam contoh ini, bukan 300 TB
* Membakukan proses pencadangan dan pemulihan
* Memenuhi semua kebutuhannya dengan **satu solusi** untuk berbagai sistem database
