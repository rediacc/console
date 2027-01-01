---
title: "Kedaulatan Data"
description: "Cara arsitektur self-hosted Rediacc mendukung persyaratan residensi dan kedaulatan data di berbagai yurisdiksi dunia."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: id
sourceHash: "3326dac0ddf1fdf6"
---

Banyak negara mewajibkan data pribadi disimpan dan diproses di dalam batas negara, atau membatasi pengirimannya ke luar negeri. Data repositori di Rediacc tetap berada di mesin pilihan pelanggan, sehingga menempatkan mesin tersebut di yurisdiksi yang diwajibkan akan menjaga data tetap di sana. Fork dibuat di mesin yang sama, dan cadangan dikirim ke penyimpanan yang di-hosting Rediacc atau ke tujuan yang dikonfigurasi pelanggan.

Halaman ini mencantumkan undang-undang yang terkait. Apakah suatu deployment memenuhi sebuah undang-undang bergantung pada lokasi mesin dan tujuan cadangan, yang ditentukan oleh pelanggan.

## Apa yang Diubah oleh Self-Hosting

| Aspek | SaaS yang di-hosting | Rediacc self-hosted |
|----------|-------------|---------------------|
| Lokasi data repositori | Pusat data penyedia | Mesin milik pelanggan |
| Transfer lintas batas untuk data repositori | Bergantung pada penyedia | Tidak ada untuk data yang sedang berjalan, kecuali apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI. Dengan Rediacc AI, obrolan dikirim ke Anthropic, yang dapat memprosesnya di Amerika Serikat, Eropa, Asia, dan Australia, dan menyimpan data di Amerika Serikat. Cadangan dikirim ke wilayah akun atau ke tujuan yang dipilih pelanggan |
| Kredensial enkripsi | Sering dikelola penyedia | Disimpan di konfigurasi pelanggan |
| Salinan staging | Dapat keluar dari kendali pelanggan | Fork di mesin yang sama |

## Apa yang Tidak Berada di Lokal

Layanan akun Rediacc (portal, lisensi, log audit, penyimpanan konfigurasi opsional) di-hosting oleh Rediacc di wilayah yang dipilih saat mendaftar. Layanan ini menyimpan data akun, blob konfigurasi terenkripsi, dan, jika penyimpanan cadangan yang di-hosting Rediacc dipakai, cadangan terenkripsi. Layanan ini tidak dapat membaca data repositori di dalamnya. [Layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI berbeda: keduanya memproses perintah, keluarannya, dan apa yang dibacanya dalam bentuk yang dapat dibaca selama bekerja. Lihat [Wilayah Data](/id/docs/data-regions) untuk mengetahui lokasi setiap jenis data serta penempatan mana yang dijamin atau sebatas upaya terbaik.

Layanan ini berjalan di Cloudflare, perusahaan Amerika Serikat, kecuali pelanggan menjalankannya di server sendiri. Di wilayah Uni Eropa, konfigurasi, cadangan yang di-hosting, dan file audit disimpan di Uni Eropa. Konfigurasi dan cadangan dienkripsi dengan kunci yang dipegang pelanggan; data akun dapat dibaca di Cloudflare. Sebagai gantinya, pada setiap paket dengan akun, layanan akun dapat dijalankan di server sendiri: lihat [Instalasi On-Premise](/id/docs/on-premise). Server semacam itu memerlukan sertifikat yang ditandatangani Rediacc. Setelah sertifikat kedaluwarsa, mesin tidak menerima lisensi baru atau perpanjangan lisensi dari server ini. Menyalin dan memindahkan repositori juga ditunda sampai sertifikat diperpanjang. Aplikasi yang sedang berjalan tetap berjalan.

## Yurisdiksi

Setiap entri menyebutkan undang-undang dan jenis aturan yang berkaitan dengan self-hosting. Periksa naskah yang berlaku sebelum mengandalkannya.

| Yurisdiksi | Undang-undang | Aturan yang relevan |
|--------------|-----|---------------|
| Uni Eropa | [GDPR](https://gdpr-info.eu/) | Transfer ke luar Uni Eropa/EEA memerlukan mekanisme transfer. Lihat [Kepatuhan GDPR](/id/docs/legal-gdpr). |
| Tiongkok | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Transfer lintas batas dapat mensyaratkan penilaian keamanan. |
| Brasil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Langkah keamanan dan pembatasan transfer internasional. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Pemerintah dapat membatasi transfer ke negara yang disebutkannya. |
| Turki | [KVKK](https://kvkk.gov.tr/en/) | Transfer internasional dibatasi. |
| Korea Selatan | [PIPA](https://www.pipc.go.kr/eng/index.do) | Enkripsi data pribadi saat disimpan dan dikirim. |
| Jepang | [APPI](https://www.ppc.go.jp/en/legal/) | Transfer memerlukan perlindungan yang memadai pada penerima. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 tentang pengungkapan ke luar negeri dan APP 11 tentang keamanan. |
| Uni Emirat Arab | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Langkah keamanan dan pembatasan transfer. |
| Arab Saudi | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Pembatasan transfer dan harapan lokalisasi. |
| Singapura | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Keamanan yang wajar dan batasan transfer. |
| Rusia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Data pribadi warga negara Rusia disimpan di server di Rusia. |

Untuk undang-undang yang mewajibkan enkripsi atau langkah keamanan, enkripsi saat tersimpan per repositori dan isolasi per repositori adalah langkah teknis yang disediakan Rediacc.

## Menjaga Data Tetap di Yurisdiksi

1. Jalankan mesin di negara atau wilayah yang diwajibkan.
2. Arahkan tujuan cadangan ke penyimpanan di yurisdiksi yang sama. Lihat [Tujuan Cadangan](/id/docs/backup-destinations).
3. Pilih wilayah akun yang sesuai dengan persyaratan hukum. Pilihan ini permanen.

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Wilayah Data](/id/docs/data-regions)
- [Kepatuhan GDPR](/id/docs/legal-gdpr)
