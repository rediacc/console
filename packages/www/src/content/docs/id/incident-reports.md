---
title: "Laporan Insiden: Bertahap, Ditandatangani, dan Dapat Diverifikasi"
description: "Buat peringatan dini, pemberitahuan, dan laporan akhir suatu insiden sebagai JSON, STIX 2.1, atau PDF, ditandatangani dan dapat diverifikasi, dengan field yang dipetakan ke NIS2 dan GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: id
sourceHash: "e5e95424f08100dd"
---

# Laporan insiden

Insiden yang telah dinyatakan ([Respons insiden](/id/docs/incident-response)) menghasilkan tiga laporan bertahap untuk disampaikan kepada regulator. Pada akun yang di-hosting Rediacc, laporan ini direncanakan dan belum tersedia. Rediacc membuat dokumennya dari bukti. Apakah suatu insiden signifikan atau wajib dilaporkan tetap merupakan penilaian pelanggan, dan setiap laporan menyatakannya. Rediacc tidak menyampaikan apa pun atas nama pelanggan.

## Tahapan

Setiap tahap memuat juga bagian-bagian dari tahap sebelumnya.

| Tahap | Tenggat | Tambahan |
|---|---|---|
| Peringatan dini | 24 jam setelah diketahui | Header, lini masa, indikator kompromi, dugaan tindakan jahat dan dampak lintas negara |
| Pemberitahuan | 72 jam setelah diketahui | Penilaian awal, dampak pada data, dan teknik ATT&CK |
| Akhir | Satu bulan kalender setelah pemberitahuan | Akar penyebab dan langkah mitigasi |

Laporan akhir menyusul setelah pemberitahuan, jadi buat pemberitahuan terlebih dahulu. Setiap fakta menyebutkan bagaimana fakta itu diketahui: teramati pada bukti, dimasukkan oleh pelanggan, atau disimpulkan. Fakta yang disimpulkan disertai tingkat keyakinan dan alasan. Penilaian, kategori data, Negara Anggota, dugaan penyebab, tindakan yang diambil, narahubung, dan teknik dimasukkan di halaman insiden sebelum laporan dibuat.

## Membuat laporan

Di tempat laporan tersedia, laporan dibuat seperti ini:

1. Buka halaman insiden dan isi masukan pelanggan untuk tahap tersebut.
2. Unduh tahap tersebut dalam format yang diperlukan, atau jalankan:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` hanya berlaku bersama `--stage` dan default-nya `json`. Nama file diambil dari id laporannya.

| Format | Kegunaan |
|---|---|
| JSON | Bentuk kanonis yang dapat diverifikasi |
| STIX 2.1 | Paket indikator untuk alat intelijen ancaman |
| PDF | Dokumen yang mudah dibaca dengan penafian, kode QR, dan hash laporan di setiap footer |

Laporan PDF tersedia dalam semua bahasa situs web.

## Memverifikasi laporan

Setiap laporan ditandatangani, sehingga setiap perubahan setelah penandatanganan akan terdeteksi. Ada tiga pemeriksaan:

- **Halaman verifikasi.** Kode QR pada PDF membuka `/account/verify/report/<id>`. Pemeriksaan berjalan di browser dan tidak ada yang diunggah. File JSON diperiksa secara lengkap. PDF hanya dapat dicocokkan dengan hash laporannya, jadi verifikasi JSON yang menjadi sumbernya.
- **CLI.** Untuk laporan JSON:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Perintah keluar dengan kode `1` jika isi atau tanda tangannya tidak cocok.
- **Cap bukti.** Di dalam setiap laporan, hasil **Verifikasi bukti** untuk rentang waktu tersebut.

## Pemetaan field

Field laporan dipetakan ke NIS2 Art. 23(4) dan GDPR Art. 33(3), sehingga isinya terbawa tanpa perlu diketik ulang. Templat insiden besar DORA (Implementing Regulation (EU) 2025/302, Annex I) merupakan rangkaian laporan tersendiri dengan field bernomornya sendiri, dan tidak dipetakan dari tahapan NIS2. Misalnya, waktu diketahuinya insiden dipetakan ke NIS2 Art. 23(4)(a) dan GDPR Art. 33(1), dan kronologi ke Art. 23(4)(d) dan Art. 33(3)(a). Field yang tidak memiliki padanan dalam salah satu peraturan menyebutkan alasannya.

## Yang tidak diklaim oleh laporan

- Catatan aliran membuktikan volume dan tujuan, bukan isi.
- Apakah insiden tersebut signifikan atau wajib dilaporkan adalah penilaian pelanggan.

## Terkait

- [Respons insiden](/id/docs/incident-response)
- [Forensik](/id/docs/forensics)
- [Respons insiden keamanan](/id/docs/security-incident-response)
