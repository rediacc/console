---
title: "Respons Insiden Keamanan"
description: "Cara Rediacc menangani insiden keamanannya sendiri: pemberitahuan pelanggan secara bertahap, field GDPR Art. 33(3), jalur pelaporan CRA, dan apa yang diterima pelanggan."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: id
sourceHash: "5872c4e2491707fc"
---

Halaman ini menjelaskan apa yang terjadi saat Rediacc sendiri mengalami insiden keamanan, seperti penyusupan pada sistemnya sendiri atau kerentanan produknya yang sedang dieksploitasi secara aktif. Insiden di dalam repositori milik pelanggan diselidiki dan dilaporkan oleh pelanggan, dan Rediacc menyediakan alat pengumpulan bukti ([Respons insiden](/id/docs/incident-response)). Laporan kerentanan dari luar mengikuti [kebijakan pengungkapan](/id/docs/security-disclosure-policy).

## Tahapan

Setiap insiden memiliki hitungan waktu yang dimulai saat Rediacc mengetahuinya. Informasi dirilis bertahap, karena gambaran lengkap jarang diketahui pada hari pertama dan GDPR Art. 33(4) memperbolehkan informasi diberikan bertahap.

| Tahap | Tenggat | Isi |
|---|---|---|
| Peringatan dini | Dalam 24 jam | Apa yang diketahui sejauh ini, dan apakah ada dugaan tindakan berniat jahat |
| Pemberitahuan | Dalam 72 jam | Sifat insiden, penilaian awal, dan langkah yang diambil |
| Laporan akhir | Dalam satu bulan sejak pemberitahuan; 14 hari setelah tindakan korektif atau mitigasi tersedia untuk kerentanan yang dieksploitasi secara aktif | Uraian terperinci, akar penyebab, serta langkah yang sudah dan sedang diterapkan |

## Field Art. 33(3)

Setiap tahap memuat empat butir GDPR Art. 33(3):

1. Sifat pelanggaran, dengan kategori serta perkiraan jumlah subjek data dan catatan.
2. Nama dan detail kontak narahubung.
3. Konsekuensi yang mungkin terjadi.
4. Langkah yang diambil atau diusulkan, termasuk langkah untuk mengurangi dampak merugikan.

Nilai yang belum diketahui ditandai demikian, beserta tanggal kapan nilai itu akan tersedia.

## Apa yang diterima pelanggan

Jika sebuah insiden berdampak pada suatu organisasi:

- Setiap tahap datang sebagai pemberitahuan portal dan email kepada pemilik, admin, dan kontak keamanan. Preferensi notifikasi tidak berlaku, karena ini adalah komunikasi keamanan.
- Banner di portal menautkan ke halaman insiden, yang menampilkan setiap tahap yang sudah dipublikasikan.
- Setiap tahap menawarkan bundel STIX 2.1 berisi indikator penyusupan untuk alat keamanan.

Organisasi yang tidak terdampak tidak menerima apa pun. Pemilik dan admin menetapkan kontak keamanan di portal.

## Pelaporan kepada regulator

- **GDPR.** Jika Rediacc adalah prosesor, pemberitahuan bertahap menginformasikan pengendali tanpa penundaan yang tidak perlu (Art. 33(2)), dan pengendali memutuskan apakah akan memberi tahu otoritasnya. Jika Rediacc adalah pengendali, Rediacc memberi tahu otoritas pengawas yang berwenang dalam 72 jam jika memungkinkan (Art. 33(1)).
- **Cyber Resilience Act.** Mulai 11 September 2026, Art. 14 Peraturan (EU) 2024/2847 mewajibkan produsen melaporkan kerentanan yang dieksploitasi secara aktif atau insiden berat kepada CSIRT yang ditunjuk dan ENISA melalui platform pelaporan tunggal, dalam tahap yang sama: 24 jam, 72 jam, dan laporan akhir. Satu catatan insiden menjadi sumber bagi pemberitahuan pelanggan maupun pelaporan tersebut.

## Melaporkan dugaan insiden

Siapa pun yang menduga ada insiden yang berdampak pada Rediacc, termasuk pelanggan yang melihat perilaku tak terduga pada komponen Rediacc, dapat menulis ke [security@rediacc.com](mailto:security@rediacc.com).

## Terkait

- [Kebijakan pengungkapan kerentanan](/id/docs/security-disclosure-policy)
- [Respons insiden](/id/docs/incident-response)
- [Laporan insiden](/id/docs/incident-reports)
