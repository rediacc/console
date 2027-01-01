---
title: "Kepatuhan CCPA"
description: "Bagaimana model Rediacc yang dijalankan di server sendiri menjawab persyaratan California Consumer Privacy Act untuk perlindungan data konsumen."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: id
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) adalah undang-undang negara bagian yang memberi konsumen California hak atas informasi pribadinya, termasuk hak untuk mengetahui data apa yang dikumpulkan, hak untuk menghapusnya, dan hak untuk menolak penjualannya.

Referensi: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Pemetaan Hak Konsumen

CCPA berfokus pada hak konsumen atas informasi pribadi. Rediacc adalah alat yang dijalankan di infrastruktur Anda sendiri, bukan layanan pihak ketiga yang mengumpulkan atau menjual data konsumen. Tabel di bawah memetakan hak CCPA ke cara Rediacc mendukung kepatuhan organisasi Anda.

| Hak CCPA | Persyaratan | Kemampuan Rediacc |
|-----------|-------------|-------------------|
| Hak untuk mengetahui (1798.100) | Mengungkapkan kategori dan tujuan data yang dikumpulkan | Log audit mencatat semua operasi data. Dijalankan di server sendiri: organisasi Anda tetap melihat sepenuhnya data apa yang ada di setiap repositori. |
| Hak untuk menghapus (1798.105) | Menghapus informasi pribadi konsumen atas permintaan | `rdc repo delete` menghentikan aplikasi dan menghilangkan volume terenkripsinya setelah setidaknya 7 hari. Untuk menghapusnya tanpa masa tunggu ini, seseorang menambahkan `--now` di terminal. Fork yang dihapus langsung dihilangkan. [Penghapusan](/id/docs/legal-gdpr#erasure) menyebut salinan yang tetap ada sampai ditangani. |
| Hak untuk menolak penjualan (1798.120) | Tidak menjual atau membagikan informasi pribadi | Data repositori tetap di server pelanggan. Rediacc hanya menerimanya sebagai cadangan terenkripsi, jika pelanggan memakai penyimpanan cadangan yang di-hosting Rediacc, dan sebagai apa yang dibaca layanan perintah yang di-hosting dan obrolan AI, jika pelanggan menggunakannya. Rediacc tidak menjual informasi pribadi. Penyimpanan konfigurasi dienkripsi di sisi klien, sehingga servernya tidak dapat membacanya. |
| Keamanan data (1798.150) | Menerapkan langkah keamanan yang wajar | Enkripsi AES-256 per repositori saat disimpan, isolasi jaringan, akses hanya lewat SSH, daemon Docker yang terisolasi, pencatatan audit. Penyimpanan konfigurasi dienkripsi di sisi klien. |

## Status Penyedia Layanan

Rediacc tidak memiliki akses ke data konsumen di repositori pelanggan, kecuali apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI ketika pelanggan menggunakannya. Tim TI pelanggan mengoperasikan Rediacc di infrastruktur milik pelanggan sendiri. Rediacc sebagai perusahaan memang menerima data akun, data lisensi, dan telemetri, sebagaimana dinyatakan dalam [Kebijakan Privasi](/id/privacy-policy), serta konfigurasi dan cadangan terenkripsi jika pelanggan memakai penyimpanan yang di-hosting Rediacc. Implikasinya:

- Tanpa layanan perintah yang di-hosting dan obrolan AI, Rediacc tidak memproses data repositori di mesin pelanggan
- Untuk layanan yang di-hosting, seperti penyimpanan konfigurasi dan cadangan, layanan perintah yang di-hosting, dan obrolan AI, berlaku [Perjanjian Pemrosesan Data](/id/data-processing-agreement)
- Kewajiban CCPA Anda berlaku antara organisasi Anda dan konsumen Anda

## Inventaris Data

Setiap repositori Rediacc adalah unit data tersendiri yang terenkripsi dengan GUID unik. Anda dapat menginventarisasi secara tepat data apa yang ada di mana:

- `rdc machine status <machine> --repositories` menampilkan semua repositori di sebuah mesin beserta ukuran dan status pemasangannya (mount)
- Setiap repositori diisolasi pada tingkat sistem file, jaringan, dan kontainer
- Hubungan fork dilacak, sehingga Anda dapat mengenali semua salinan suatu kumpulan data

CCPA mewajibkan pemetaan data. Model repositori Rediacc menyediakannya: satu GUID per kumpulan data, dapat dienumerasi per mesin, dengan silsilah fork yang dilacak.
