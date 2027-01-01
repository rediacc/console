---
title: "Sertifikat Delegasi"
description: "Aturan masa berlaku, batas satu sertifikat aktif, dan alur kerja portal untuk sertifikat delegasi pada instalasi on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: id
sourceHash: "a3d1a527c6db0f6e"
---

# Sertifikat Delegasi

Sertifikat delegasi mengizinkan instalasi on-premise menandatangani lisensi dengan kuncinya sendiri, dalam batas langganan. Organisasi yang mesinnya dapat menjangkau server akun Rediacc tidak memerlukannya. Halaman portal di **/account/delegation-certs** terlihat oleh setiap pelanggan, dan hanya batas masa berlaku yang berbeda menurut paket.

## Isi sertifikat

Sertifikat menyebutkan langganan dan memuat batas paketnya: mesin, ukuran repositori, dan penerbitan bulanan. Sertifikat juga menetapkan batas total penerbitan, kunci publik server on-premise, titik awal rantai, dan rentang masa berlaku. Rediacc menandatanganinya, sehingga sertifikat tidak dapat diedit.

## Masa berlaku

| Paket | Masa berlaku default | Batas atas |
|---|---|---|
| Free | 15 hari | 30 hari |
| Professional | 60 hari | 120 hari |
| Business | 90 hari | 180 hari |
| Enterprise | 120 hari | 365 hari |

Default berlaku jika tidak ada durasi yang diminta, dan batas atas adalah durasi terlama yang dapat diminta. Tim dukungan dapat menetapkan nilai khusus pada sebuah langganan, yang menggantikan default dan batas atas, dalam rentang 1 sampai 365 hari. Setiap sertifikat juga dibatasi pada tanggal berakhir langganan ditambah masa tenggang 3 hari, sehingga langganan bulanan mendapat sertifikat yang selaras dengan siklus penagihan.

Dialog pembuatan menampilkan pratinjau durasi yang berlaku dan menyebutkan mengapa durasi itu dipersingkat: batas atas paket, nilai khusus pada langganan, atau berakhirnya langganan.

Instalasi dengan perpanjangan otomatis memperpanjang saat sekitar sepertiga masa berlaku tersisa, tetapi tidak pernah lebih awal dari jumlah hari sebelum kedaluwarsa yang dikonfigurasi (default 14).

## Satu sertifikat aktif

Sebuah langganan memiliki paling banyak satu sertifikat aktif. Setiap instalasi menerapkan kuotanya berdasarkan catatan lokalnya sendiri, sehingga beberapa sertifikat akan melipatgandakan kuota tanpa cara untuk mencocokkannya. Lingkungan seperti produksi, staging, dan pemulihan bencana masing-masing memerlukan satu langganan.

Membuat sertifikat kedua menampilkan dialog dengan dua pilihan:

- **Renew (recommended)** (perpanjang, disarankan). Memperpanjang rantai yang ada. Lisensi yang sudah diterbitkan tetap berfungsi.
- **Revoke and Create New** (cabut dan buat baru). Memulai rantai baru. Lisensi yang diterbitkan di bawah sertifikat lama tidak lagi lolos verifikasi setelah masa berlaku sertifikat itu berakhir. Gunakan hanya setelah pindah ke instalasi baru dengan kunci berbeda, atau setelah kunci bocor.

Pembuatan dibatasi 10 percobaan per 24 jam bergulir untuk setiap langganan, termasuk percobaan yang gagal. Portal menampilkan kapan harus mencoba lagi.

## Siapa dapat melakukan apa

| Tindakan | Pemilik | Admin | Anggota |
|---|---|---|---|
| Daftar, lihat, unduh | Ya | Ya | Ya |
| Buat, cabut, terbitkan token perpanjangan otomatis, proses perpanjangan air-gapped | Ya | Ya | Tidak |

## Aktifkan perpanjangan otomatis

`rdc server install` mengaktifkannya jika akun yang sedang masuk menerbitkan sertifikat tersebut. Perintah ini membuat token serta menulis nilai `UPSTREAM_URL` dan `UPSTREAM_API_KEY` ke pengaturan server. Portal tidak memiliki tombol untuk token ini.

Token tidak pernah kedaluwarsa dan tidak memberi akses ke akun: token ini dapat memperpanjang sertifikat dan, jika relay untuk pesan push diaktifkan, mengirim pesan tersebut. Pengaturan lingkungan ada di [Instalasi On-Premise](/id/docs/on-premise).

## Terkait

- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Perpanjangan dan audit air-gapped](/id/docs/license-chain-air-gapped)
- [Instalasi On-Premise](/id/docs/on-premise)
