---
title: "Respons Insiden: Selidiki, Nyatakan, dan Amankan Bukti"
description: "Buka investigasi pada repositori atau mesin, verifikasi bukti, nyatakan insiden untuk membekukannya dan memulai tenggat 24 jam dan 72 jam, lalu ekspor dengan rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: id
sourceHash: "6d60d39c552007d6"
---

# Respons insiden

Alur kerja ini mencakup insiden di dalam repositori milik pelanggan sendiri. Alur ini membaca catatan yang dijelaskan di [Forensik](/id/docs/forensics). Pada akun yang di-hosting Rediacc, catatan ini direncanakan dan belum tersedia. Insiden pada sistem milik Rediacc mengikuti [Respons insiden keamanan](/id/docs/security-incident-response).

## Akses

Investigasi memerlukan paket berbayar dan peran pemilik atau admin. Untuk membuka investigasi, Anda harus baru saja melakukan autentikasi ulang. Setelah itu, investigasi tetap terbuka selama 60 menit. Setiap kali data dilihat, hal itu dicatat di log audit. Tim dukungan Rediacc hanya dapat melihat data berdasarkan izin akses yang diterbitkan pelanggan, yang berlaku paling lama 7 hari dan dapat dicabut kapan saja.

Pembacaan lewat CLI memerlukan cakupan `forensics:read`, sedangkan menyatakan dan menutup insiden memerlukan `incident:manage`. Pemilik dan admin menerima keduanya setelah persetujuan di browser dalam sesi terverifikasi (autentikasi ulang) di portal.

## Baca lini masa

**Investigasi** di portal lebih dulu meminta aplikasi atau server serta waktunya. Daftar menandai setiap aplikasi dan server yang belum mengirim catatan. Halaman aplikasi dan halaman server memiliki tombol **Investigasi** yang langsung membuka lini masanya.

Halaman Investigasi menggabungkan satu repositori atau mesin ke dalam lini masa berisi peristiwa audit, proses, aliran jaringan, pembukaan file, dan anomali, untuk rentang waktu hingga 31 hari. Bagian tanpa bukti muncul sebagai baris celah yang menyebutkan mesin dan alasannya. Data yang sama tersedia dari CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` dan `--until` menerima waktu dalam format ISO 8601 atau rentang mundur dari sekarang seperti `90m`, `24h`, atau `7d`. Rentang default adalah 24 jam terakhir.

## Verifikasi bukti

**Verifikasi bukti** menghitung ulang rantai hash untuk rentang waktu itu di browser dan menampilkan setiap celah dan perubahan. Bukti di atas 2 GiB terlalu besar untuk browser, jadi verifikasi dari sebuah direktori:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Perintah keluar dengan kode `1` jika menemukan celah atau perubahan. `--machine-key` memasok kunci mesin 64 karakter dari luar direktori dan dapat diulang.

## Nyatakan insiden

Pernyataan insiden membekukan bukti: insiden dicatat beserta rentang waktunya, pihak yang menyatakan, dan waktu insiden diketahui. Rentang itu dilindungi dari penghapusan, repositori di-fork sebagai snapshot bertag `incident-<id>`, dan perekaman beralih ke `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tiga tenggat mulai dihitung sejak insiden diketahui. Waktu diketahui boleh ditetapkan lebih awal dari pernyataan insiden, tetapi tidak boleh lebih lambat:

| Tenggat | Batas waktu |
|---|---|
| Peringatan dini | 24 jam setelah diketahui |
| Pemberitahuan | 72 jam setelah diketahui |
| Laporan akhir | Satu bulan kalender setelah pemberitahuan |

`rdc incident status [id]` menampilkan setiap tenggat sebagai tertunda, tenggat dalam 6 jam, lewat tenggat, atau selesai.

Jika sebuah langkah di mesin gagal, catatan insiden tetap disimpan. Perintah keluar dengan kode `1` dan menyebutkan perintah yang hanya mengulang langkah yang gagal:

```bash
rdc incident declare mail --resume <id>
```

`--resume` mempertahankan rentang waktu dan waktu diketahui yang semula, sehingga tidak dapat dipakai bersama `--since`, `--until`, dan `--aware-at`.

## Ekspor bukti

```bash
rdc incident export <id> --out ./incident-evidence
```

Ekspor berisi catatan insiden, lini masa, dan file bukti mentah. Rantai diverifikasi selama proses, dan hasilnya ada di `verification.json`. Perintah keluar dengan kode `1` jika bukti menunjukkan celah atau perubahan. Dengan `--stage`, perintah ini membuat laporan bertanda tangan sebagai gantinya ([Laporan insiden](/id/docs/incident-reports)).

## Tutup insiden

```bash
rdc incident close <id>
```

Perlindungan bukti berakhir 30 hari setelah penutupan.

## Terkait

- [Forensik](/id/docs/forensics)
- [Laporan insiden](/id/docs/incident-reports)
- [Respons insiden keamanan](/id/docs/security-incident-response)
