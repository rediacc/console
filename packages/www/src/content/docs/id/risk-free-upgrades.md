---
title: Upgrade Tanpa Risiko
description: Uji upgrade database tanpa risiko dengan fork instan, pencadangan terjadwal, dan promote.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: id
sourceHash: "723b6fe2c2aba9e6"
---

> **Uji Semuanya. Tanpa Risiko. Upgrade dengan Percaya Diri.**

Catatan singkat: Rediacc belum memiliki pelanggan produksi. Ini adalah contoh kasus penggunaan yang menunjukkan bagaimana arsitekturnya menangani skenario ini dalam praktik, bukan studi kasus dari penerapan nyata. Ukuran sebesar itu memerlukan pesanan Enterprise yang mengizinkannya: tanpa itu, satu aplikasi dapat menampung hingga 1 TB.

**Skenario krisis:** Saat upgrade database, terjadi **kesalahan tak terduga** sehingga tidak bisa kembali ke versi lama maupun lanjut ke versi baru. Pelanggan tidak dapat mengakses sistem, dan 5.000+ karyawan tidak dapat bekerja. Satu-satunya jalan keluar adalah pemulihan seluruh sistem, yang menghabiskan berjam-jam waktu engineer selagi bisnis offline.

## Masalahnya

Mehmet mengelola database produksi yang, bagi timnya, tidak boleh sampai offline. Hari ini ia meng-upgrade **database PostgreSQL 100 TB dari versi 13 ke 14**. Rencananya:

1. **Membuat cadangan** → Namun, pencadangan memakan waktu **beberapa hari** karena ukuran datanya
2. **Melakukan upgrade di akhir pekan** → Departemen diberi tahu akan ada gangguan pada **Sabtu 01.00-05.00**

## Dampak Krisis

* Terjadi **kesalahan tak terduga** saat upgrade
* Database **tidak bisa kembali ke versi lama dan tidak bisa lanjut ke versi baru**
* Tim dukungan eksternal pun tidak dapat menyelesaikan masalahnya

**Dampak:**
* Pelanggan **tidak dapat mengakses sistem pembayaran dan pesanan**
* Karyawan organisasi (**5.000+ orang**) tidak dapat bekerja
* **Kehilangan reputasi** dan keluhan yang terus meningkat mulai terjadi

**Solusi Sementara:**
* Cadangan terakhir dimuat ke **server baru** → **Biaya perangkat keras menjadi dua kali lipat**
* Data hari Kamis dan Jumat **hanya ada di lingkungan produksi**, sehingga terjadi kehilangan data
* Terbentuk **dua database dengan versi berbeda** → Inkonsistensi bertambah

## Solusi Rediacc

Berikut yang berubah dengan Rediacc:

![Upgrade Tanpa Risiko](/img/risk-free-upgrades.svg)

### 1. **Kloning Instan**
* **Klon database 100 TB dibuat dalam hitungan detik**
* Uji upgrade dilakukan **tanpa memengaruhi sistem aktif**

### 2. **Pencadangan Terjadwal**
* [Strategi pencadangan](/id/docs/backup-restore-schedules) per jam menyimpan titik pemulihan untuk setiap jam, dan setiap proses hanya mengunggah sel yang berubah
* Langkah yang gagal saat latihan diulang dari fork baru; cadangan adalah titik pemulihan untuk sistem aktif, bukan catatan langkah mana yang gagal

### 3. **Promote**
* Jika upgrade gagal pada fork, **lingkungan produksi tidak terpengaruh**
* Jika berhasil, `rdc repo promote` menempatkan data fork di repositori aktif dengan identitas yang sama dan menyimpan data lama sebagai fork cadangan, sehingga promote atas fork itu mengembalikan keadaan semula
* Promote menghentikan kedua repositori untuk pertukaran, dan penulisan yang diterima sistem aktif setelah fork dibuat tidak ada dalam data yang di-promote, kecuali upgrade diulang pada repositori aktif atau penulisan dibekukan lebih dulu (`rdc repo freeze`)

## Hasil

**Penghematan Waktu dan Biaya:**
* Salinan penuh untuk latihan hanya memakan waktu **beberapa detik, bukan pencadangan berhari-hari**; cadangan pertama 100 TB tetap memakan waktu selama proses unggahnya

**Upgrade Tanpa Risiko:**
* Kesalahan ditemukan lebih dulu pada fork, **sebelum sistem aktif disentuh**

**Waktu Henti Singkat dan Terencana:**
* Satu-satunya gangguan adalah penghentian dan pertukaran saat promote, bukan jendela waktu selama akhir pekan
