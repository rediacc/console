---
title: "Lembar Informasi Penyedia DORA"
description: "Rincian penyedia yang disalin entitas keuangan ke register informasi DORA miliknya: identitas hukum, layanan, lokasi data, subkontraktor, jangka waktu pemberitahuan, dan hukum yang berlaku."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: id
sourceHash: "2e99d5a345f79c07"
---

Lembar ini memuat hal-hal yang biasanya disalin entitas keuangan berdasarkan [Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) ke register informasinya mengenai penyedia layanan TIK pihak ketiga (Implementing Regulation (EU) 2024/2956, templat B_02.02, B_05.01, dan B_05.02). Lembar ini menyatakan apa yang disediakan Rediacc saat ini. Hal yang direncanakan tetapi belum tersedia ditandai sebagai direncanakan. Klasifikasi layanan, penilaian tingkat kekritisan, dan register itu sendiri tetap menjadi tanggung jawab entitas keuangan. Untuk pemetaan peraturan, lihat [NIS2 dan DORA](/id/docs/legal-nis2-dora).

## Identitas penyedia

| Kolom | Nilai |
|---|---|
| Nama resmi | {{legalName}} |
| Negara pendaftaran | Estonia |
| Register | {{registerName}} |
| Kode registri | {{registryCode}} |
| EUID | Akan dikonfirmasi terhadap kutipan register usaha Estonia; diberikan atas permintaan |
| Nomor PPN | {{vatNumber}} |
| Alamat terdaftar | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | Tidak ada |

## Layanan dan lokasi data

### Layanan dan jenis register

| Layanan | Penjelasan | Jenis layanan register |
|---|---|---|
| Layanan akun yang di-hosting | Portal akun dan API di `<region>.rediacc.cloud`: proses masuk, organisasi, langganan, penerbitan lisensi, penyimpanan konfigurasi terenkripsi, penyimpanan cadangan yang di-hosting, catatan insiden, layanan perintah yang di-hosting, dan Asisten AI. | S19, layanan di-hosting |
| Perangkat lunak on-premise | CLI `rdc` dan agen Rediacc di server, dijalankan oleh entitas keuangan di mesinnya sendiri. Data repositori tetap berada di mesin tersebut. | S13 (lisensi perangkat lunak) dengan S03 (manajemen proyek TIK dan dukungan) jika dukungan dibeli |

Baris mana yang berlaku bergantung pada apa yang dipakai entitas keuangan. Jenis register tersebut merupakan usulan pemetaan. Entitas menentukan pilihan akhir menurut aturan registernya sendiri.

### Opsi on-premise

Repositori, daemon Docker-nya, dan datanya berjalan di mesin yang dioperasikan entitas keuangan, dan `rdc` menjangkaunya melalui SSH. Rediacc memproses data repositori yang sedang berjalan hanya ketika entitas menggunakan [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) atau Asisten AI. Cadangan yang di-hosting, jika dipakai, disimpan Rediacc dalam keadaan terenkripsi dengan kunci yang dipegang pelanggan. Penggunaan layanan akun yang di-hosting tetap opsional untuk fitur lisensi, konfigurasi, dan pencadangan. Lihat [Arsitektur](/id/docs/architecture) dan [Kedaulatan Data](/id/docs/legal-data-sovereignty).

### Lokasi data

Sebuah akun berada di satu wilayah dan tetap di sana. Wilayah dipilih saat mendaftar dan tidak dapat diubah sesudahnya.

| Wilayah | Domain | Lokasi | Jaminan penempatan |
|---|---|---|---|
| Eropa | `eu.rediacc.cloud` | Uni Eropa | Penyimpanan konfigurasi, cadangan yang di-hosting, dan file audit di bawah yurisdiksi Uni Eropa, ditegakkan oleh Cloudflare. Penempatan database berupa petunjuk lokasi. |
| Amerika Serikat | `us.rediacc.cloud` | Amerika Utara bagian timur | Petunjuk lokasi, diupayakan sebaik mungkin |
| Asia Pasifik | `asia.rediacc.cloud` | Asia Pasifik | Petunjuk lokasi, diupayakan sebaik mungkin |

Lokasi tersebut adalah wilayah Cloudflare, bukan pusat data yang disebut namanya. Email transaksional untuk wilayah Asia Pasifik dikirim dari endpoint Uni Eropa. Rinciannya ada di [Wilayah Data](/id/docs/data-regions).

## Subkontraktor dan jangka waktu pemberitahuan

### Subkontraktor

Daftar ini sesuai dengan bagian 7 [Perjanjian Pemrosesan Data](/id/data-processing-agreement). Semua entri adalah subkontraktor langsung Rediacc (peringkat 1 dalam rantai). Perjanjian Pemrosesan Data tidak menyebutkan peringkat yang lebih dalam.

| Subkontraktor | Negara | Peringkat | Fungsi |
|---|---|---|---|
| Cloudflare, Inc. | Amerika Serikat; jaringan global | 1 | Hosting portal akun dan API (Workers), database akun (D1), penyimpanan cadangan yang di-hosting Rediacc dan penyimpanan objek (R2), pengiriman konten, DNS, perlindungan bot pada formulir (Turnstile), kontainer layanan perintah yang di-hosting dan Asisten AI, serta penyimpanan laporan aktivitas (Analytics Engine). Hanya jika pelanggan telah menyetujui teks tentang Rediacc AI: meneruskan obrolan ke Anthropic (AI Gateway), dan log pemanggilan ini, tanpa pertanyaan dan jawaban |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Region AWS yang melayani wilayah akun | 1 | Pengiriman email transaksional seperti tautan masuk, pemberitahuan, dan faktur |
| Hostinger | Uni Eropa (server virtual) | 1 | Endpoint telemetri dan observabilitas yang menerima data telemetri dan log layanan |
| Anthropic Ireland, Limited | Irlandia; pemrosesan di Amerika Serikat, Eropa, Asia, dan Australia, penyimpanan di Amerika Serikat; untuk pemeriksaan keselamatan, dukungan, dan insiden keamanan juga di negara lain tempat Anthropic atau grupnya bekerja | 1 | Hanya jika pelanggan telah menyetujui teks tentang Rediacc AI: menjawab obrolan dengan model AI |

Penyedia model yang dihubungkan pelanggan ke Asisten AI atau ke agen AI miliknya sendiri bukan subkontraktor, karena pelanggan yang memilihnya dan memiliki perjanjian dengannya. Penyedia Rediacc AI adalah subkontraktor, karena Rediacc yang memilih mereka dan memiliki perjanjian dengan mereka.

### Jangka waktu pemberitahuan

| Peristiwa | Jangka waktu |
|---|---|
| Menambah atau mengganti subkontraktor | Paling lambat 30 hari sebelum perubahan, dengan memperbarui Perjanjian Pemrosesan Data dan memberi tahu email akun. Keberatan yang beralasan dalam jangka waktu itu dapat berujung pada pengakhiran layanan yang terdampak disertai pengembalian dana atas biaya yang dibayar di muka. Untuk Rediacc AI, pemilik atau administrator memberi wewenang kepada kedua perusahaan yang disebut dalam teks tentang layanan ini dengan menyetujui teks itu, dan keduanya dapat bekerja sejak saat itu. |
| Perubahan material pada Ketentuan Layanan | Paling lambat 30 hari sebelum berlaku |
| Perubahan harga | Paling lambat 30 hari (bulanan) atau 60 hari (tahunan) sebelum periode penagihan tempat perubahan itu berlaku |
| Perbaikan pelanggaran material sebelum pengakhiran | 30 hari setelah pemberitahuan dalam bentuk teks |
| Ekspor data akun setelah pengakhiran | Dalam 30 hari, lalu dihapus dari sistem aktif |
| Insiden keamanan di Rediacc | Peringatan dini dalam 24 jam dan pemberitahuan dalam 72 jam, keduanya dihitung sejak Rediacc mengetahuinya, dan laporan akhir dalam satu bulan setelah pemberitahuan. Lihat [Respons Insiden Keamanan](/id/docs/security-incident-response). |

Pemberitahuan pertama yang diupayakan sebaik mungkin dalam 4 jam sejak Rediacc mengetahui insiden, untuk organisasi dengan profil DORA, direncanakan dan belum tersedia. Pemberitahuan ini tetap bersifat upaya terbaik, bukan jaminan, sampai ada petugas cadangan yang ditunjuk dan jalur panggilan kedua. Sampai tersedia, peringatan dini 24 jam berlaku untuk setiap organisasi.

## Hukum yang berlaku

Ketentuan Layanan diatur oleh hukum Republik Estonia. Dengan tunduk pada ketentuan penyelesaian sengketa dalam Ketentuan Layanan, Pengadilan Negeri Harju (Harju Maakohus) di Tallinn memiliki yurisdiksi eksklusif. Bagian arbitrase hanya berlaku bagi pelanggan yang tempat usaha utamanya berada di Amerika Serikat.

## Pemberitahuan insiden dan kontak

### Kontak insiden

| Keperluan | Kontak |
|---|---|
| Insiden keamanan dan laporan kerentanan | [security@rediacc.com](mailto:security@rediacc.com) |
| Pertanyaan tentang perjanjian, perlindungan data, dan subkontraktor | [contact@rediacc.com](mailto:contact@rediacc.com) |

Pemberitahuan insiden dari Rediacc sampai kepada pemilik, admin, dan kontak keamanan organisasi yang terdampak di portal dan melalui email. Alamat kontak DORA terpisah per organisasi direncanakan dan belum tersedia.

### Direncanakan dan belum tersedia

- Pemberitahuan pertama yang diupayakan sebaik mungkin dalam 4 jam sejak diketahui, untuk organisasi dengan profil DORA.
- Alamat kontak DORA per organisasi sebagai penerima pemberitahuan insiden.
- Draf laporan insiden DORA dalam templat Komisi, untuk pelaporan entitas keuangan sendiri.
- Blok identitas Rediacc (nama resmi, kode registri, EUID, LEI jika ada) dicetak pada setiap pemberitahuan insiden.

### Yang tetap menjadi tanggung jawab entitas keuangan

- Register informasi dan penilaian tingkat kekritisannya.
- Klasifikasi insiden dan pilihan mengenai apa yang dilaporkan kepada otoritas yang berwenang.
- Ketentuan perjanjian di luar lembar ini, program pengujian, dan informasi untuk badan manajemen.
