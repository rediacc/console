---
title: "Forensik: Bukti dari Dalam Repositori yang Disusupi"
description: "Rekam aliran jaringan dan pembukaan file sensitif per repositori pada tingkat perekaman yang dipilih, disimpan sebagai bukti bertanda tangan dan berantai yang tetap ada setelah penyusupan."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: id
sourceHash: "a4fb641949a85020"
---

# Forensik

Forensik menjawab dua pertanyaan setelah perangkat lunak di dalam repositori disusupi: kapan data diambil, dan data yang mana. Rediacc tidak dapat menutup celah keamanan pada perangkat lunak pihak ketiga, sehingga Rediacc merekam bukti yang tetap ada setelah penyusupan. Pengumpul data (collector) di mesin menulis catatan di luar repositori, dan catatan itu dikirim ke penyimpanan yang tidak dapat diubah oleh administrator pelanggan. Pada akun yang di-hosting Rediacc, penyimpanan ini direncanakan dan belum tersedia, sehingga tidak ada catatan yang disimpan di sana.

Catatan membuktikan volume, tujuan, dan waktu, bukan isi. [Alur kerja insiden](/id/docs/incident-response) membacanya, dan [laporan insiden](/id/docs/incident-reports) mengubahnya menjadi dokumen bertanda tangan untuk regulator.

## Apa yang direkam

Perekaman berlaku per repositori.

| Catatan | Isi |
|---|---|
| Aliran jaringan | Waktu, proses, alamat dan port tujuan, protokol, byte keluar dan masuk, nama DNS, ASN dan negara jika diketahui |
| Pembukaan file | Waktu, proses, dan path, untuk path yang ada di daftar sensitif |
| Heartbeat | Penanda bertanda tangan di setiap batch, sehingga pengumpul data yang berhenti terlihat sebagai celah, bukan sebagai tidak adanya aktivitas |

Daftar sensitif default mencakup file `.env`, kunci, sertifikat, database kata sandi, dan dump database. Repositori dapat memperluas atau mengganti daftar itu. Payload dan isi file tidak pernah direkam.

## Menetapkan tingkat perekaman

Setiap repositori memiliki satu tingkat. Tingkat yang lebih tinggi merekam semua yang direkam tingkat di bawahnya.

| Tingkat | Yang direkam |
|---|---|
| `basic` | Ringkasan setiap 5 menit per tujuan, port, dan protokol |
| `standard` | Catatan aliran setiap menit, dengan proses dan nama DNS |
| `full` | Standard, ditambah pembukaan file pada path sensitif |

```bash
rdc forensics level mail standard
```

Tingkat dibatasi oleh yang tercakup dalam paket, dan paket tanpa kuota forensik tidak merekam apa pun. Forensik hanya untuk paket berbayar, dan setelah upgrade belum ada riwayat sama sekali. Kuota forensik sebuah paket adalah seperempat dari kuota penyimpanan cadangannya ([Harga](/id/pricing)).

Repositori yang lalu lintas keluarnya melonjak jauh di atas kebiasaannya sendiri otomatis beralih ke `full` selama 24 jam ([Forensik: deteksi](/id/docs/forensics-detection)).

## Kuota dan retensi

Saat kuota penuh, catatan terlama dihapus lebih dulu. 7 hari terbaru dikunci dan tidak pernah dihapus. Jika catatan yang terkunci saja sudah melebihi kuota, batch baru ditolak, dan tingkat turun ke `basic` jika perkiraan data masuk tidak akan muat. Pemilik dan admin diberi tahu pada 80 persen kuota, saat tingkat turun ke `basic`, dan saat terjadi penolakan.

Catatan di dalam insiden yang sudah dinyatakan ditahan sampai 30 hari setelah insiden ditutup ([Respons insiden](/id/docs/incident-response)).

## Integritas

Catatan dikirim dalam batch setiap 30 detik. Setiap batch ditandatangani oleh mesin dan dirantai ke batch sebelumnya, sehingga batch yang dihapus atau diubah memutus rantai. Mesin dapat menambahkan catatan tetapi tidak dapat menimpa atau menghapusnya. Batch menunggu secara lokal selama koneksi terputus. File audit harian dirantai dengan cara yang sama.

`rdc forensics verify` dan tombol **Verifikasi bukti** di halaman investigasi menghitung ulang rantai dan mencantumkan setiap celah atau perubahan.

## Apa yang dapat dibaca Rediacc

Server akun membaca tujuan, port, nama proses, nama DNS, jumlah byte, dan path file sensitif, karena lini masa dan deteksi memerlukannya. Alamat klien masuk disimpan dalam bentuk terpotong dan dihapus seluruhnya setelah 30 hari, dan rantai tetap dapat diverifikasi. Tujuan keluar disimpan utuh, karena itulah buktinya.

Pelanggan membaca catatan lewat investigasi, yang memerlukan paket berbayar, peran pemilik atau admin, dan autentikasi ulang yang baru dilakukan. Setiap kali catatan dilihat, hal itu dicatat dalam audit. Dukungan Rediacc hanya melihat data forensik berdasarkan izin akses berbatas waktu yang diterbitkan pelanggan. Ketentuan pemrosesan ada di [perjanjian pemrosesan data](/id/data-processing-agreement).

## Terkait

- [Forensik: deteksi](/id/docs/forensics-detection)
- [Respons insiden](/id/docs/incident-response)
- [Laporan insiden](/id/docs/incident-reports)
