---
title: "NIS2 dan DORA"
description: "Bagaimana Rediacc menjawab persyaratan direktif keamanan siber NIS2 Uni Eropa dan ketahanan operasional digital DORA."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: id
sourceHash: "a0e6498565264559"
---

NIS2 dan DORA menetapkan persyaratan keamanan siber dan ketahanan operasional untuk sektor kritis dan sektor keuangan Uni Eropa. Rediacc menyediakan kontrol teknis dan bukti insiden. Klasifikasi sebagai entitas esensial, penilaian risiko, dan pelaporan tetap menjadi urusan organisasi.

## NIS2

[Directive (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) mencakup entitas "esensial" dan "penting".

| Persyaratan | Kemampuan Rediacc |
|-------------|--------------------|
| Manajemen risiko (Art. 21) | Enkripsi saat disimpan per repositori, isolasi per repositori, akses mesin hanya lewat SSH, log audit. |
| Penanganan insiden (Art. 21(2)(b)) | Pada paket berbayar, catatan aliran jaringan per repositori pada tingkat yang dipilih per repositori, dan lini masa investigasi. Catatan aliran menunjukkan volume dan tujuan, bukan isi. |
| Kelangsungan bisnis (Art. 21(2)(c)) | `rdc repo push` dan `rdc repo pull` ke tujuan cadangan terenkripsi, serta fork untuk rollback. |
| Rantai pasok (Art. 21(2)(d)) | Data repositori tetap di mesin pelanggan, kecuali cadangan yang di-hosting serta apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI. Cadangan yang di-hosting disimpan terenkripsi di Cloudflare, sebuah perusahaan AS. Layanan akun Rediacc tetap merupakan pemasok, kecuali pelanggan menjalankannya sendiri. Dengan Rediacc AI, Anthropic adalah pemasok tambahan dalam rantai tersebut. |
| Keamanan jaringan (Art. 21(2)(e)) | Satu daemon Docker dan satu jaringan per repositori. |
| Enkripsi (Art. 21(2)(h)) | Setiap repositori dienkripsi saat disimpan dengan kuncinya sendiri. Penyimpanan konfigurasi dienkripsi di klien. |
| Kontrol akses (Art. 21(2)(i)) | Kunci SSH, token API bercakupan terbatas dengan pengikatan IP, autentikasi dua faktor opsional. |
| Pelaporan insiden (Art. 23) | Pernyataan insiden memulai penghitung waktu 24 jam dan 72 jam. Jangka satu bulan untuk laporan akhir dihitung sejak pemberitahuan. |

### Pelaporan insiden

Saat insiden dinyatakan, waktu insiden diketahui dicatat dan dijalankan tiga penghitung waktu sejak saat itu: 24 jam untuk peringatan dini, 72 jam untuk pemberitahuan, dan satu bulan kalender setelah pemberitahuan untuk laporan akhir. Setiap tahap disiapkan sebagai laporan bertanda tangan dalam PDF, JSON, dan STIX 2.1, dengan peta kolom ke Direktif.

Apakah suatu insiden signifikan, dan apa yang dikirim ke CSIRT atau otoritas berwenang, tetap menjadi penilaian dan pelaporan pelanggan. Lihat [Respons Insiden](/id/docs/incident-response) dan [Laporan Insiden](/id/docs/incident-reports).

## DORA

[Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) mencakup bank, perusahaan asuransi, perusahaan investasi, dan penyedia aset kripto.

| Persyaratan | Kemampuan Rediacc |
|-------------|--------------------|
| Manajemen risiko TIK (Art. 6) | Enkripsi, isolasi, log audit, dan cadangan sebagai lapisan kontrol teknis. |
| Perlindungan (Art. 9) | Enkripsi saat disimpan per repositori, isolasi per repositori, akses hanya lewat SSH. |
| Deteksi (Art. 10) | Detektor anomali memunculkan pemberitahuan keamanan untuk lalu lintas yang tidak biasa dibandingkan dengan pola normal tiap repositori yang telah dipelajari. Detektor tidak membuktikan adanya pembobolan dan hanya mencakup repositori dengan perekaman aliran pada paket berbayar. Log audit mendukung peninjauan per pengguna dan per tim. |
| Respons dan pemulihan (Art. 11) | Fork untuk rollback dan pengujian pemulihan, ditambah cadangan ke beberapa tujuan. |
| Risiko TIK pihak ketiga (Art. 28-30) | Data repositori tetap di infrastruktur lembaga, kecuali cadangan yang di-hosting serta apa yang dibaca layanan perintah yang di-hosting dan obrolan AI. Cadangan yang di-hosting disimpan terenkripsi di Cloudflare, sebuah perusahaan AS. Penggunaan layanan akun Rediacc mungkin tetap perlu didaftarkan sebagai layanan TIK. |
| Pengujian ketahanan (Art. 24-27) | Uji terhadap fork, bukan terhadap produksi. |

### Pengujian terhadap fork

1. Buat fork repositori produksi dengan `rdc repo fork`.
2. Jalankan pengujian terhadap fork.
3. Hapus fork dengan `rdc repo delete name:tag`.

Fork adalah salinan di mesin yang sama yang memuat data produksi, sehingga kontrol akses dan sanitasi apa pun berlaku padanya seperti pada produksi.

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Respons Insiden Keamanan](/id/docs/security-incident-response)
