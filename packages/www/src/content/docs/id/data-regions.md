---
title: "Wilayah Data"
description: "Di mana data akun disimpan, apa yang dijamin per wilayah, dan bagaimana residensi data regional bekerja."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: id
sourceHash: "5f34880b7a0065fa"
---

# Wilayah Data

Akun dibuat di satu wilayah data, dan datanya disimpan di penyimpanan wilayah tersebut. Pilihan ini permanen: akun tidak dapat pindah ke wilayah lain, dan tidak ada jalur migrasi. Wilayah sebaiknya mengikuti tempat data harus berada secara hukum, bukan tempat server berada saat ini.

## Wilayah

| Wilayah | Domain | Lokasi |
|---|---|---|
| Europe (EU) | `eu.rediacc.cloud` | Uni Eropa |
| United States (US) | `us.rediacc.cloud` | Amerika Utara bagian timur |
| Asia Pacific | `asia.rediacc.cloud` | Asia Pasifik |

Lokasinya adalah wilayah Cloudflare, bukan kota pusat data, dan Cloudflare, sebuah perusahaan AS, tidak menjanjikan kota tertentu.

Produk berjalan di domain `rediacc.cloud`. Dokumentasi dan situs pemasaran berada di `www.rediacc.com`. Saat mendaftar, pemilih wilayah di sana menyarankan wilayah berdasarkan lokasi pengunjung. Saat masuk, pengunjung diteruskan ke wilayah akunnya setelah hitung mundur singkat yang dapat dibatalkan. Perusahaan dengan deployment sendiri memakai opsi "Enterprise customer?" pada pemilih wilayah. Hanya domain email yang dikirim untuk menemukan wilayah, dan alamat emailnya hanya dipakai untuk mengisi halaman masuk terlebih dahulu.

## Yang tetap berada di wilayah

- **Data akun:** email, nama, organisasi, keanggotaan tim, nama mesin, dan log audit. Data ini dapat dibaca di Cloudflare.
- **Catatan penagihan dan langganan:** paket, aktivasi, dan penerbitan lisensi.
- **Blob konfigurasi terenkripsi:** dienkripsi di klien, tidak dapat dibaca server.
- **Cadangan yang di-hosting:** dienkripsi sebelum diunggah dengan kunci yang dipegang pelanggan.
- **Email transaksional:** pengaturan ulang kata sandi, magic link, dan notifikasi, dikirim dari endpoint regional. Asia Pasifik memakai endpoint Uni Eropa.

## Yang bersifat global

- **Artefak rilis CLI:** biner publik di CDN global.
- **Situs pemasaran dan dokumentasi:** disajikan ke seluruh dunia dari lokasi edge.

## Infrastruktur per wilayah

| Komponen | EU | US | Asia Pacific |
|---|---|---|---|
| Database | Petunjuk Eropa Timur | Petunjuk Amerika Utara bagian timur | Petunjuk Asia Pasifik |
| Penyimpanan konfigurasi, cadangan, dan audit | Yurisdiksi Uni Eropa (dijamin) | Tanpa yurisdiksi (diupayakan, tidak dijamin) | Tanpa yurisdiksi (diupayakan, tidak dijamin) |
| Email | Frankfurt | Virginia | Frankfurt |

Di wilayah EU, penyimpanan untuk konfigurasi, cadangan, dan log audit terikat pada yurisdiksi yang dijamin, yang diberlakukan Cloudflare sebagai pembatasan yang ketat. Penempatan database serta penyimpanan di wilayah US dan Asia Pacific memakai petunjuk lokasi, yang hanya diupayakan. Cloudflare tidak menjamin bahwa semuanya berjalan di wilayah yang ditunjuk.

Cloudflare tetap perusahaan AS yang tunduk pada hukum AS. Setiap paket yang memiliki akun juga dapat menjalankan layanan akun di server sendiri: lihat [Instalasi On-Premise](/id/docs/on-premise).

Setiap wilayah memiliki database dan penyimpanan sendiri, dan tidak ada kueri lintas wilayah. Ada tiga aliran data yang melintasi batas wilayah. Email untuk Asia Pasifik dikirim dari endpoint Uni Eropa. Telemetri dari setiap wilayah masuk ke satu endpoint di Uni Eropa. Jika suatu organisasi telah menyetujui teks tentang Rediacc AI, obrolannya dikirim melalui jaringan Cloudflare di seluruh dunia ke Anthropic. Anthropic dapat memprosesnya di Amerika Serikat, Eropa, Asia, dan Australia, dan menyimpan data di Amerika Serikat. [Perjanjian Pemrosesan Data](/id/data-processing-agreement) memuat rinciannya.

## Enkripsi konfigurasi

Blob konfigurasi dienkripsi di klien sebelum diunggah, jadi server hanya menyimpan data yang terenkripsi (ciphertext). Satu kunci organisasi mengenkripsi setiap konfigurasi, dan setiap anggota membukanya dengan passkey atau kode pemulihan. Server tidak pernah memegang kunci itu. Lihat [Penyimpanan Konfigurasi](/id/docs/config-storage).

## Untuk tinjauan kepatuhan

- Sebuah akun pengguna ada di tepat satu wilayah.
- Setiap wilayah memiliki database dan bucket penyimpanan sendiri.
- Rediacc menyimpan kunci organisasi hanya dalam bentuk tersegel dan tidak dapat membukanya. Layanan perintah yang di-hosting menerima kunci untuk bagian konfigurasi yang dibukanya ([bagian mana, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Terkait

- [Kepatuhan GDPR](/id/docs/legal-gdpr)
- [Kedaulatan Data](/id/docs/legal-data-sovereignty)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Pengelolaan Akun](/id/docs/account-management)
