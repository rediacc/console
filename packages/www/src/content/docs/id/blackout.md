---
title: Kelangsungan Perbankan Saat Pemadaman Listrik
description: Pertahankan operasional perbankan selama pemadaman listrik dengan pencerminan data antarbenua.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: id
sourceHash: "deb68d9e91d5ad5a"
---

> **Saat Lampu Padam, Bisnis Anda Tetap Menyala.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan bagaimana Rediacc dapat menyelesaikan masalah ini. Rediacc adalah startup, dan skenario ini adalah kemungkinan penerapan, bukan studi kasus yang sudah selesai.

**Skenario krisis:** Pemadaman besar melanda Spanyol dan Portugal pada 28 April 2025, setelah tegangan di jaringan listrik Spanyol naik dengan cepat. Pemadaman listrik melumpuhkan infrastruktur TI penting, sehingga bank dan perusahaan teknologi besar kehilangan akses ke sistem mereka.

## Masalahnya

Jaringan listrik Iberia mengalami kegagalan beruntun yang parah:

* **Tegangan di jaringan listrik naik** dengan cepat dan tidak terkendali
* Pembangkit listrik, sebagian besar di Spanyol, **terputus satu demi satu**
* Spanyol dan Portugal menjadi **terisolasi secara kelistrikan** dari jaringan Eropa

**Dampak pada bisnis:**
* Pusat data di seluruh Spanyol **langsung kehilangan daya**
* Genset cadangan gagal menyala di beberapa lokasi karena sistem kendalinya rusak
* Sistem perbankan offline, sehingga transaksi di seluruh negeri terhenti

**Tantangan infrastruktur TI:**
* **Sistem cadangan lokal** tidak berguna karena berada di wilayah terdampak yang sama
* **Prosedur pemulihan darurat** bergantung pada akses lokal ke server fisik
* **Rencana kelangsungan bisnis** tidak memperhitungkan pemadaman nasional yang berlangsung lebih dari 4 jam

## Dampak Krisis

Gangguan layanan TI menyebabkan:
* **Transaksi keuangan tertunda** di seluruh negeri
* Data bisnis penting tidak dapat dijangkau selama berjam-jam
* Platform e-commerce besar berhenti total
* Sistem layanan pelanggan gagal di berbagai industri

## Solusi Rediacc

Beginilah bank dapat bersiap dengan lokasi kedua di benua lain:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Pencerminan data antarbenua**
* Salinan database perbankan inti dikirim ke pusat data di Amerika Serikat **sesuai jadwal**
* Usia setiap salinan sama dengan waktu sejak proses terakhirnya. Perubahan setelah itu tidak ada di dalamnya

### 2. **Peralihan operasional yang lancar**
* Saat server di Spanyol kehilangan daya, tim **menjalankan salinan** di server AS dan mengarahkan domain ke sana
* Pelanggan mengalami gangguan sampai salinan berjalan dan domain sudah beralih

### 3. **Kelanjutan layanan jarak jauh**
* Pusat panggilan di negara yang tidak terdampak dapat menjangkau sistem replika dan terus melayani pelanggan
* Aplikasi mobile banking tetap berfungsi dengan terhubung ke pusat data alternatif

## Kemungkinan hasil

**Kelangsungan bisnis:**
* Bank yang memiliki salinan di wilayah lain dapat kembali melayani pelanggan saat listrik setempat masih padam

**Kelangsungan layanan:**
* Bank tersebut dapat terus memproses transaksi, sementara lembaga tanpa wilayah kedua tidak bisa

**Perlindungan keuangan:**
* Bank terhindar dari kerugian akibat transaksi gagal yang bertambah setiap jam sistem pembayaran mati
* Perubahan yang dibuat setelah salinan terakhir tetap berada di server Spanyol sampai listrik kembali
