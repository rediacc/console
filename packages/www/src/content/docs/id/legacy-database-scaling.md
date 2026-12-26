---
title: Menskalakan Database Lama
description: "Skalakan database lama tanpa migrasi dengan menyalin data secara berkala ke server lain dan membagi kueri baca."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: id
sourceHash: "2655892f756dd63a"
---

> **Database Lama Anda Menghambat Anda. Bebaskan Diri Tanpa Merusaknya.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan bagaimana Rediacc dapat menyelesaikan masalah ini. Rediacc adalah startup, dan skenario ini adalah kemungkinan penerapan, bukan studi kasus yang sudah selesai.

**Skenario krisis:** Meski server sudah diskalakan 10 kali dengan Kubernetes, performa hanya naik 2 kali. Pelanggan mengeluhkan kueri yang lambat, biaya naik tanpa hasil yang memuaskan, dan reputasi terancam.

## Masalahnya

Layanan organisasi di lingkungan cloud **kesulitan merespons**. Sebagai solusi, tim perangkat lunak:
* Melakukan **penskalaan horizontal dengan Kubernetes** dan **menambah jumlah server 10 kali lipat**
* Performanya **hanya naik 2 kali lipat**

**Pencarian titik hambatan:**
* Diketahui bahwa sumber masalahnya adalah **database lama yang tidak dapat diskalakan**
* Database tersebut tidak dapat bekerja secara terdistribusi seperti pada arsitektur modern

**Dilema:**
* Migrasi ke database modern **bisa memakan waktu bertahun-tahun** → perlu penulisan ulang kode, migrasi data, dan pengujian
* Kerugian biaya dan waktu tidak dapat diterima

## Dampak Krisis

* Pelanggan mengeluh karena **kueri yang lambat**
* Biaya server naik, tetapi **performanya tidak memuaskan**
* Risiko **kehilangan reputasi** meningkat di pasar yang kompetitif

## Solusi Rediacc

Engineer sistem Yüksel memakai fitur pencadangan silang Rediacc:

![Legacy DB Scaling](/img/legacy-scaling.svg)

### 1. **Salinan data berkala**
* Perubahan di database lama dipindahkan ke server lain **setiap 10-15 menit**
* **Hanya data yang berubah** yang ditransfer, bukan seluruh database

### 2. **Pembagian kueri**
* Kueri baca **dibagi ke beberapa mesin**. Di klaster, Rediacc yang menyebarkannya. Pada server tunggal, aplikasi harus mengirimnya ke sana sendiri
* Operasi tulis tetap dilakukan **di database utama** untuk menjaga konsistensi

### 3. **Penskalaan berbiaya rendah**
* Database lama didukung server tambahan **tanpa diubah**
* Tidak perlu membeli perangkat keras baru → **server cloud disewa per jam** untuk menghemat biaya

## Hasil

**Peningkatan performa:**
* Kueri baca tersebar di beberapa server, sehingga database utama menjawab lebih sedikit kueri
* Server untuk kueri baca dapat ditambah saat diperlukan

**Pengendalian biaya:**
* Sistem lama tidak perlu ditulis ulang → **sumber daya keuangan terjaga**

**Penghematan waktu:**
* Tidak perlu menulis ulang atau pindah ke database lain
* Usia salinan bisa mencapai 15 menit. Ini cocok untuk laporan dan pencarian, bukan untuk kueri yang memerlukan data terbaru
