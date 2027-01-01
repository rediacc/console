---
title: Penskalaan Sumber Daya Dinamis
description: Bangun arsitektur cloud dengan fleksibilitas tanpa batas untuk pelatihan AI dan beban kerja dinamis.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: id
sourceHash: "ba3896538af7b133"
---

> **Apakah Arsitektur Cloud Anda Kaku? Bangun dengan Fleksibilitas Tanpa Batas.**

**Catatan:** Ini adalah **contoh kasus penggunaan** yang menunjukkan bagaimana Rediacc dapat menyelesaikan masalah ini. Rediacc adalah startup, dan skenario ini adalah kemungkinan penerapan, bukan studi kasus yang sudah selesai.

**Skenario Krisis:** Waktu pelatihan AI **memanjang 2-3 kali**, sehingga proyek tertunda. Para engineer kehilangan banyak produktivitas saat menunggu sumber daya, yang mengancam keunggulan kompetitif organisasi.

## Masalahnya

Engineer perangkat lunak di organisasi mengalami masalah performa pada server **on-premise** yang dipakai untuk **pelatihan model AI**:
* Selama **jam kantor** (08.00-17.00), permintaan server mencapai 99% kapasitas
* Pelatihan membutuhkan daya komputasi yang besar, dan perangkat keras **tidak mencukupi** untuk itu

**Mencari Solusi:**
* Biaya upgrade server **dinilai tidak sesuai** karena **hanya dipakai 6-7 jam sehari**
* Migrasi ke cloud dipertimbangkan, tetapi **biaya transfer data** dan **kesulitan sinkronisasi** menjadi kendala

## Dampak Krisis

* Waktu pelatihan AI **memanjang 2-3 kali**, proyek tertunda
* Para engineer mengalami **kehilangan produktivitas** saat menunggu sumber daya
* Organisasi menghadapi risiko **perlahan kehilangan keunggulan kompetitifnya**

## Solusi Rediacc

Engineer sistem Yüksel mengembangkan **model hibrida** dengan Rediacc:

![Penskalaan Cloud Hibrida](/img/hybrid-cloud-scaling.svg)

### 1. **Migrasi Cloud Instan**
* Selama jam kantor, layanan on-premise dikloning ke cloud **beserta seluruh data dan konfigurasinya**

### 2. **Penskalaan Dinamis**
* Server di lingkungan cloud disewa **sebanyak yang dibutuhkan untuk pelatihan AI**
* Daya komputasi bertambah seiring jumlah server yang disewa

### 3. **Sinkronisasi Malam**
* Pada akhir hari kerja, tim **menarik kembali salinan cloud** ke lingkungan on-premise
* Engineer yang bekerja malam melanjutkan pekerjaannya dengan **data terbaru**

## Hasil

**Keunggulan Biaya:**
* Server cloud disewa **per jam**, hanya saat dibutuhkan
* Kebutuhan untuk meng-upgrade server on-premise **hilang**

**Peningkatan Performa:**
* Pelatihan berjalan di server sewaan dan tidak lagi menunggu server on-premise
* Para engineer tidak lagi menunggu server kosong selama jam kantor

**Kerja Fleksibel:**
* Salinan yang ditarik menggantikan yang on-premise, sehingga pekerjaan berlangsung di **satu sisi pada satu waktu**
* Tim malam bekerja dengan **keadaan dari penarikan terakhir**
