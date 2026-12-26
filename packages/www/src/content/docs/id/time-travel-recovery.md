---
title: Pemulihan Time Travel
description: "Pulihkan data yang terhapus berminggu-minggu lalu dari snapshot repositori, bahkan setelah cadangan biasa tidak lagi menyimpannya."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: id
sourceHash: "e627d20115d988d3"
---

> **Saat Orang Lain Kehilangan Data Selamanya, Anda Dapat Kembali ke Masa Lalu.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan cara Rediacc menangani masalah semacam ini. Rediacc adalah startup. Ini skenario realistis yang menjadi tujuan produk ini, bukan studi kasus yang sudah selesai.

**Skenario Krisis:** Seorang karyawan baru **tidak sengaja menghapus** baris-baris penting dari database produksi Anda 3 minggu lalu. Sistem cadangan Anda hanya menyimpan riwayat 2 minggu. Dengan pengaturan biasa, data itu hilang.

## Masalahnya

Mehmet mengelola database untuk sebuah platform e-commerce besar. Suatu pagi, pelanggan mulai mengeluh bahwa catatan pesanan lama **tidak terlihat** lagi. Ia menyelidiki. Seorang engineer yang baru direkrut telah **tidak sengaja menghapus** baris-baris penting dari database produksi 3 minggu lalu, karena **terhubung ke database produksi, bukan ke lingkungan pengujian**. Kesalahan klasik. Setiap DBA pernah melakukannya sendiri atau menyaksikan karyawan baru melakukannya.

**Sistem Cadangan yang Ada:**
* Cadangan penuh dibuat sekali seminggu
* **Cadangan inkremental** dicatat setiap hari

**Dilemanya:** penghapusan terjadi **sebelum cadangan tertua yang masih disimpan**, sehingga data yang hilang tidak ada di file cadangan mana pun. Cadangan harian **hanya berisi perubahan 2 minggu terakhir**, sehingga **baris yang dihapus tidak dapat dipulihkan**.

## Dampak Krisis

Akibat data yang hilang:
* Perusahaan **tidak dapat memproses permintaan pengembalian dana** dari pelanggannya
* Terjadi ketidakkonsistenan di sistem pembayaran
* Keluhan menyebar cepat di media sosial

**Hasilnya:**
* Tim dukungan pelanggan berada di bawah **tekanan berat**
* Reputasi organisasi **cepat rusak**
* Pemulihan data secara manual hanya mengembalikan **sebagian data**

**Tantangan Tambahan:**
* Untuk menekan biaya penyimpanan, organisasi hanya menyimpan **cadangan 2 minggu terakhir**
* Data yang dihapus tidak ada dalam **cadangan terbaru**

## Solusi Rediacc

Berikut cara Mehmet membangun "mesin waktu" dengan Rediacc:

![Pemulihan Time Travel](/img/time-travel-recovery.svg)

### 1. **Snapshot**
* Strategi pencadangan mengambil snapshot repositori setiap jam, dan kebijakan retensi menyimpan snapshot itu lebih dari 3 minggu
* Snapshot ini juga mencakup saat-saat tepat sebelum data dihapus

### 2. **Kembali ke Masa Lalu**
* Mehmet memilih waktu tepat sebelum penghapusan dengan `rdc backup restore --at`
* Snapshot dari 3 minggu lalu dipulihkan dengan nama baru, di samping database produksi. Lamanya bergantung pada ukurannya

### 3. **Pemulihan Lengkap**
* Salinan yang dipulihkan masih berisi baris-baris yang dihapus. Mehmet menyalinnya kembali ke database produksi
* Pemulihan tidak mengembalikan rahasia yang disimpan di Rediacc. Mehmet mengatur ulang rahasia yang dibutuhkan salinan itu dengan `rdc repo secret set`

## Hasil

* Baris-baris yang dihapus **kembali ada di database produksi**
* Database produksi **tetap berjalan** selama pemulihan
* Setiap snapshot per jam hanya menyimpan **data yang berubah**
