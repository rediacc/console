---
title: "Kebijakan Pengungkapan Kerentanan"
description: "Cara melaporkan kerentanan keamanan di Rediacc: cakupan, safe harbour, cara melapor, dan waktu respons yang dapat diharapkan."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: id
sourceHash: "4ffe6edec047bdfd"
---

Rediacc menyambut laporan kerentanan keamanan dalam produk dan layanannya. Kebijakan ini menyatakan apa yang termasuk cakupan, cara melapor, dan apa yang dapat diharapkan pelapor. File kontak yang dapat dibaca mesin ada di `/.well-known/security.txt` (RFC 9116).

## Cakupan

Termasuk cakupan:

- CLI `rdc` dan agen Rediacc di server.
- Server akun, portal webnya, dan API-nya.
- Situs web Rediacc di bawah `rediacc.com` dan `rediacc.cloud`.
- Artefak rilis: biner, image kontainer, dan installer.

Di luar cakupan:

- Temuan yang memerlukan akses fisik ke mesin, atau ke endpoint yang sudah dikendalikan pelapor.
- Denial of service berbasis volume, spam, dan rekayasa sosial terhadap staf.
- Laporan pemindai otomatis tanpa dampak yang dapat dibuktikan.
- Kerentanan pada perangkat lunak pihak ketiga yang didistribusikan ulang Rediacc tanpa perubahan. Laporan itu ditujukan ke proyek upstream, dan salinannya diterima dengan baik di sini.

## Cara melapor

Kirim laporan ke [security@rediacc.com](mailto:security@rediacc.com), dalam bahasa Inggris jika memungkinkan, dengan:

1. Produk dan versi yang terdampak, atau URL-nya.
2. Langkah-langkah untuk mereproduksi, atau proof of concept.
3. Perkiraan dampaknya.
4. Apakah masalahnya sudah diketahui publik atau dieksploitasi.
5. Alamat kontak, dan apakah Anda ingin nama Anda dicantumkan.

Jangan sertakan data pelanggan asli dalam laporan: bukti akses yang minimal sudah cukup.

## Safe harbour

Rediacc tidak akan menempuh atau mendukung tindakan hukum terhadap pelapor yang bertindak dengan itikad baik, yaitu pelapor yang:

- Hanya menguji akun, mesin, dan data milik sendiri, atau aset milik Rediacc.
- Berhenti setelah membuktikan masalahnya, tanpa membaca, mengubah, menyalin, atau menghapus data orang lain.
- Tidak menurunkan kualitas layanan bagi pengguna lain.
- Segera melapor dan merahasiakan detailnya sampai tanggal pengungkapan.

Pekerjaan dalam batas-batas ini dianggap telah diizinkan, dan Rediacc akan menyatakannya kepada pihak ketiga yang bertanya.

## Waktu respons

| Langkah | Target |
|---|---|
| Konfirmasi penerimaan | 2 hari kerja |
| Penilaian awal, dengan tingkat keparahan | 5 hari kerja |
| Pembaruan status selama masih terbuka | Sekurang-kurangnya setiap 14 hari |
| Perbaikan atau mitigasi, masalah kritis | 14 hari sejak penilaian |
| Perbaikan atau mitigasi, masalah terkonfirmasi lainnya | 90 hari sejak penilaian |

Laporan yang memerlukan waktu lebih lama mendapat penjelasan dan tanggal baru.

## Pengungkapan terkoordinasi

Detail dipublikasikan bersama perbaikannya, biasanya dalam 90 hari sejak penilaian awal. Pelapor yang menginginkan publikasi lebih awal atau lebih lambat menyebutkan tanggalnya, dan kedua pihak menyepakati satu tanggal. Kerentanan yang sudah dieksploitasi secara nyata ditangani sebagai insiden ([Respons insiden keamanan](/id/docs/security-incident-response)).

## Penghargaan

Pelapor dari laporan yang terkonfirmasi dicantumkan dalam catatan rilis atau advisory dengan nama atau handle pilihan pelapor. Rediacc tidak menjalankan program bounty berbayar.

## Terkait

- [Respons insiden keamanan](/id/docs/security-incident-response)
- [Keamanan akun dan API](/id/docs/account-security)
