---
title: "Apa yang Sebenarnya Dituntut Kepatuhan"
description: "Bagaimana arsitektur self-hosted Rediacc dipetakan ke kerangka kepatuhan utama, dan di mana tanggung jawab tetap berada pada pelanggan."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: id
sourceHash: "3ac5b816ec5cb564"
---

Rediacc berjalan di mesin milik pelanggan sendiri. Data repositori tetap berada di mesin tersebut selama fork dan deployment, dan pelanggan adalah pengendali sekaligus prosesor data itu. Rediacc adalah prosesor untuk apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI, ketika pelanggan menggunakannya. Cadangan yang di-hosting disimpan dalam keadaan terenkripsi, dan pelanggan memegang kuncinya. Halaman-halaman di bagian ini memetakan kemampuan teknis Rediacc ke regulasi tertentu, disertai tautan ke teks resminya.

Halaman-halaman ini menjelaskan bagaimana arsitektur tersebut mendukung suatu persyaratan. Tidak satu pun merupakan nasihat hukum atau sertifikasi. Kebijakan, prosedur, pelatihan, dan audit pihak ketiga tetap menjadi pekerjaan pelanggan.

## Kerangka kepatuhan

| Kerangka | Cakupan | Halaman |
|-----------|-------|------|
| GDPR | Perlindungan data Uni Eropa | [GDPR](/id/docs/legal-gdpr) |
| SOC 2 | Kriteria layanan kepercayaan (Trust Services Criteria) | [SOC 2](/id/docs/legal-soc2) |
| HIPAA | Informasi kesehatan di AS | [HIPAA](/id/docs/legal-hipaa) |
| CCPA | Hak privasi California | [CCPA](/id/docs/legal-ccpa) |
| ISO 27001 | Kontrol keamanan informasi | [ISO 27001](/id/docs/legal-iso27001) |
| PCI DSS | Data kartu pembayaran | [PCI DSS](/id/docs/legal-pci-dss) |
| NIS2 dan DORA | Keamanan siber dan ketahanan sektor keuangan Uni Eropa | [NIS2 dan DORA](/id/docs/legal-nis2-dora) |
| Undang-undang residensi data | PIPL, LGPD, KVKK, PIPA, dan lainnya | [Kedaulatan Data](/id/docs/legal-data-sovereignty) |

## Fondasi Bersama

Setiap halaman kerangka kepatuhan merujuk pada kemampuan yang sama.

- **Enkripsi saat disimpan.** Setiap repositori dienkripsi saat disimpan dengan kuncinya sendiri. Kredensial repositori disimpan di konfigurasi pelanggan.
- **Isolasi.** Setiap repositori berjalan di daemon Docker sendiri dengan jaringan sendiri, sehingga kontainer dari repositori yang berbeda tidak saling berkomunikasi.
- **Fork lokal.** `rdc repo fork` membuat salinan di mesin yang sama dalam hitungan detik, tanpa transfer jaringan.
- **Cadangan terenkripsi.** `rdc repo push` dan `rdc repo pull` memindahkan volume terenkripsi lewat SSH. Lihat [Tujuan Cadangan](/id/docs/backup-destinations).
- **Log audit.** Autentikasi, token API, operasi penyimpanan konfigurasi, lisensi, dan operasi mesin lewat CLI direkam. Admin organisasi membacanya di halaman Aktivitas di portal; ekspor diberikan atas permintaan melalui dukungan.
- **Penyimpanan konfigurasi opsional.** Konfigurasi dienkripsi di klien sebelum diunggah, dan server hanya menyimpan ciphertext. Lihat [Penyimpanan Konfigurasi](/id/docs/config-storage).
- **Bukti insiden.** Paket berbayar menambahkan penghitung waktu insiden. Catatan aliran jaringan per repositori direncanakan dan belum tersedia pada akun yang di-hosting Rediacc. Lihat [Respons Insiden](/id/docs/incident-response).

## Yang Tidak Dicakup

Layanan akun (portal, lisensi, log audit, penyimpanan konfigurasi) dioperasikan oleh Rediacc di Cloudflare, sebuah perusahaan AS, dan memproses data akun seperti email anggota dan peristiwa audit. Wilayah yang dipilih menentukan di mana data itu berada: lihat [Wilayah Data](/id/docs/data-regions).

## Persetujuan Ketentuan

Halaman Ketentuan Layanan di **/account/terms** mencatat bahwa seorang anggota telah menyetujui Ketentuan Layanan yang berlaku. Halaman ini muncul saat versi baru mulai berlaku. Akun yang sudah menyetujui akan melihat versi yang disetujui dengan tombol **Lanjutkan**.

- **Setujui dan lanjutkan** menyimpan persetujuan atas versi yang berlaku dan kembali ke halaman yang diminta.
- **Tinjau** membuka Ketentuan Layanan dan Kebijakan Privasi yang dipublikasikan, dari pemberitahuan pembaruan dan dari kartu Legal di pengaturan akun. Kartu tersebut juga mencantumkan setiap versi yang pernah dipublikasikan dan tanggal persetujuan anggota.

## Terkait

- [Arsitektur](/id/docs/architecture)
- [Repositori](/id/docs/repositories)
- [Keamanan Akun & API](/id/docs/account-security)
