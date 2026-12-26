---
title: Strategi Pencadangan Silang
description: "Cadangan Anda ikut hilang begitu mesinnya rusak. Rediacc mereplikasi snapshot ke mesin terpisah sehingga satu kerusakan disk tidak menghilangkan semuanya."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: id
sourceHash: "f117f85c835ef55c"
---

> **Saat Bencana Terjadi, Apakah Data Anda Akan Selamat? Simpan Salinan di Mesin Lain.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan bagaimana Rediacc dapat mengatasi masalah ini. Skenario ini adalah penerapan yang mungkin, bukan studi kasus yang sudah selesai.

**Skenario Krisis:** Gangguan baru diketahui dari telepon pelanggan: **kerusakan disk**. Cadangan terakhir di server cadangan jarak jauh sudah berumur **3 minggu**. Data selama berminggu-minggu hilang.

## Masalahnya

Menyimpan satu-satunya cadangan di mesin yang sama dengan data yang dilindunginya bukanlah sebuah strategi. Satu kejadian dapat menghancurkan keduanya:
* Kerusakan perangkat keras
* Serangan siber
* Bencana fisik seperti perang, gempa bumi, kebakaran, banjir
* Kesalahan yang menghapus seluruh isi mesin

**Mencari Solusi:**
* Diputuskan untuk mencadangkan data 20 TB ke **server jarak jauh**
* Namun, salinan penuh dengan metode tradisional memakan waktu **2 minggu** dan memenuhi kapasitas koneksi

## Dampak Krisis

Setelah telepon dari pelanggan:
* Diketahui bahwa **layanan tidak berfungsi**
* **Kerusakan disk** terdeteksi
* Saat server cadangan jarak jauh diperiksa, ternyata **cadangan terakhir diambil 3 minggu yang lalu**

**Akibat:**
* Upaya pemulihan disk secara manual **gagal**
* Karena kehilangan data selama 3 minggu, **pelanggan mengakhiri perjanjian mereka**
* **Reputasi** organisasi **rusak parah**

## Solusi Rediacc

![Strategi Pencadangan Silang](/img/cross-backup.svg)

### 1. **Cadangan Pertama**
* Saat pertama kali, transfer data 20 TB ke server jarak jauh memakan waktu 2 minggu

### 2. **Pencadangan Silang Setiap Jam**
* Setiap jam, salinan di mesin lain dibuat **mutakhir**, tetapi **hanya data yang berubah** yang ditransfer

### 3. **Persiapan untuk Skenario Bencana**
* Data bahkan dapat dicadangkan ke server **antarbenua**
* Jika mesin utama mati, salinan dari proses per jam terakhir dapat dijalankan di mesin lain

## Hasil

**Penghematan Waktu:**
* Setelah transfer pertama, setiap proses hanya mengirim **data yang berubah**, bukan 20 TB itu lagi
* Kegagalan dapat menghilangkan perubahan sejak proses terakhir, **hingga 1 jam** jika proses selesai tepat waktu

**Pengurangan Biaya:**
* Setiap proses per jam hanya memakai bandwidth sebesar yang dibutuhkan perubahannya

**Kelangsungan Bisnis:**
* Jika server utama mati, salinan dijalankan di server kedua. Lamanya bergantung pada aplikasi
