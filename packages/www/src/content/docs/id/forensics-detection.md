---
title: "Forensik: Deteksi"
description: "Cara forensik menandai lalu lintas tidak wajar, mengalihkan repositori ke perekaman penuh, dan memberi tahu pemilik serta admin."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: id
sourceHash: "1863590d94209bbb"
---

# Forensik: deteksi

Dengan perekaman saja, apa yang terjadi baru terlihat setelah ada yang memeriksanya. Deteksi memeriksa catatan saat catatan itu tiba, sehingga repositori yang mulai mengirim data keluar ditandai selagi hal itu terjadi. Setiap repositori dibandingkan dengan riwayatnya sendiri, tidak pernah dengan ambang tetap yang sama untuk semua. Pada akun yang di-hosting Rediacc, deteksi direncanakan dan belum tersedia.

## Pemicu lonjakan

Pada setiap tingkat perekaman, sebuah pemicu memantau byte keluar per menit. Jika satu menit melampaui sepuluh kali rata-rata bergerak repositori itu sendiri, dan di atas 50 MiB, repositori beralih ke perekaman `full` selama 24 jam. Pemicu ini memerlukan 24 jam pengamatan terlebih dahulu. Menit yang memicu tidak dimasukkan ke rata-rata, sehingga satu eksfiltrasi tidak dapat menaikkan garis dasar yang seharusnya menangkap eksfiltrasi berikutnya.

Pemicu berjalan di mesin, sehingga bereaksi seketika, bahkan saat offline.

## Detektor di sisi server

Server akun menjalankan detektornya sendiri pada catatan yang masuk, sehingga deteksi tetap berjalan meskipun sebuah mesin disusupi. Tidak ada model bahasa yang membaca catatan satu per satu.

| Detektor | Yang dicari |
|---|---|
| Garis dasar per jam dalam seminggu | Byte, koneksi, tujuan, nama DNS, dan proses di luar irama biasa repositori pada jam tersebut |
| Kebaruan aliran | Aliran yang tidak mirip dengan aliran yang pernah terlihat |
| Pencilan batch | Sekumpulan aliran yang dinilai sebagai pencilan, beserta fitur yang menentukan skornya |
| Pertama kali terlihat | Proses yang membuka file sensitif yang belum pernah dibukanya |

Setiap temuan mencantumkan alasan yang menghasilkannya, dan penjelasannya disusun dari alasan-alasan tersebut.

## Peringatan

Sebuah temuan menjadi notifikasi portal dan email kepada pemilik, admin, dan kontak keamanan. Temuan pada mesin yang offline mengalihkan repositori di mesin itu ke `full`, dan dikirimkan saat koneksi kembali, dengan waktu deteksi aslinya.

## Pembaruan detektor

Parameter detektor dikirim sebagai bundel bertanda tangan, dan bundel yang tidak bertanda tangan atau lebih lama ditolak. Instalasi air-gapped menerima bundel bertanda tangan yang sama dengan `rdc server bundle`, kecuali `--no-models` diberikan.

## Langkah berikutnya

1. Buka investigasi pada repositori untuk melihat aliran yang ditandai di lini masa.
2. Nyatakan insiden untuk membekukan bukti ([Respons insiden](/id/docs/incident-response)).

## Terkait

- [Forensik](/id/docs/forensics)
- [Respons insiden](/id/docs/incident-response)
