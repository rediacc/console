---
title: Keamanan Penyimpanan Konfigurasi
description: "Bisakah Rediacc membaca kata sandi dan kunci yang tersimpan? Apa yang dilindungi penyimpanan konfigurasi, apa yang tidak, dan cara mengatasi kesalahan umum."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: id
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Keamanan penyimpanan konfigurasi

Rediacc tidak dapat membaca kata sandi, kunci, atau nilai lain dari konfigurasi yang tersimpan, karena servernya tidak memegang kunci yang dapat membukanya. Perintah atau obrolan yang berjalan di layanan perintah yang di-hosting adalah hal yang berbeda: layanan itu membuka bagian yang dibutuhkannya di memori kerjanya untuk waktu terbatas ([apa yang dibuka, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Penyimpanan konfigurasi dibangun agar penyusupan pada data yang tersimpan di server tidak membuka isi konfigurasi. Server yang menyajikan aplikasi web yang sudah diubah adalah kasus lain. Halaman ini menyatakan apa yang dilindungi, apa yang tidak dapat dicegah oleh desain apa pun, dan cara mengatasi kesalahan umum.

## Apa yang dilindungi

Konfigurasi yang disimpan tetap rahasia meskipun server disusupi: server tidak menyimpan kunci organisasi, rahasia pembuka, maupun kunci privat. Setiap konfigurasi terikat pada penyimpanan, tim, dan versinya, sehingga server tidak dapat menukar atau mengubahnya tanpa terdeteksi.

Secara default, tim dipisahkan oleh **kontrol akses di sisi server, bukan isolasi kriptografis**: satu kunci organisasi mengenkripsi konfigurasi semua tim, dan server menentukan tim mana yang konfigurasinya boleh dibaca seorang anggota. Dengan [isolasi tim](/id/docs/config-storage#team-isolation), setiap tim memiliki kuncinya sendiri; peralihan organisasi ke isolasi tim tidak tersedia di versi ini.

## Apa yang tidak dapat dicegah desain apa pun

Alat developer di browser milik seseorang yang sedang terbuka kuncinya, skrip yang berjalan di halaman saat kuncinya terbuka, aplikasi web berbahaya yang disajikan server tidak tepercaya, dan ekstensi browser yang memiliki akses ke halaman.

## Apa yang dapat dan tidak dapat dilakukan server

| Server dapat | Server tidak dapat |
|---|---|
| Melihat id konfigurasi, tim, nomor versi, stempel waktu, ukuran blob, jumlah dan tipe field, serta alamat IP klien | Melihat nama mesin, repositori, atau penyimpanan (nama-nama itu disamarkan) atau nilai konfigurasi apa pun |
| Melihat jumlah bagian tersegel dari sebuah konfigurasi (setiap mesin, repositori, dan penyedia AI adalah bagian tersendiri, begitu juga pengaturan dan kunci), sehingga melihat bahwa sebuah bagian ditambahkan atau dihapus | Melihat nama sebuah bagian |
| Menolak, menunda, atau menghapus konfigurasi dan riwayatnya | Menyajikan isi satu konfigurasi sebagai konfigurasi lain, atau mengeditnya, tanpa terdeteksi perangkat |
| Menyajikan versi lama kepada perangkat yang belum pernah melihat versi lebih baru | Menyajikan kepada CLI versi yang lebih lama daripada yang sudah pernah dilihatnya |
| Menyembunyikan sebuah versi dari Anda, atau menyimpan salinan versi yang telah Anda hapus | Menyajikan satu versi seolah-olah versi lain |

## Di browser

- Kunci organisasi tetap berada di dalam satu background worker browser dan tidak dapat diekspor. Satu kali membuka kunci berlaku untuk semua tab yang terbuka.
- Rahasia tampil tersamar, dan hanya satu nilai pada satu waktu yang ditampilkan selama 2 menit.
- Konfigurasi terkunci saat Anda menguncinya, saat Anda keluar, atau setelah tidak aktif selama waktu yang dipilih anggota (5 menit hingga 4 jam, default 30 menit), dengan batas maksimum dari organisasi. Penguncian juga mengakhiri sesi perintah dan Izin Berbahaya.

## Pengaman lain

- **Hanya nilai yang diketahui dapat dihapus.** Menghapus nilai yang sudah di-commit mensyaratkan bukti bahwa nilai itu diketahui, sehingga agen dengan akses sebagian tidak dapat membuang field secara diam-diam.
- **Token yang berganti.** Token konfigurasi berganti pada setiap permintaan, terikat pada alamat IP pemakaian pertama, dan kedaluwarsa setelah 7 hari tidak dipakai.
- **Tersegel di penyimpanan lokal.** File cache dan token lokal menyimpan rahasia hanya sebagai ciphertext dengan kunci di keyring OS, sehingga file konfigurasi atau cadangan yang disalin tidak membukanya selama penyegelan aktif (`rdc config seal off` dan `REDIACC_SECRET_STORE=file` mematikannya; lihat [Sinkronisasi penyimpanan konfigurasi](/id/docs/config-storage-sync)).
- **Pencabutan.** Menghapus anggota langsung menghapus kunci dan tokennya. Apa yang sudah ditariknya tetap ada di perangkatnya, dan pergantian kunci berikutnya mencegah kunci lamanya membuka versi yang lebih baru.

## Pemecahan masalah

| Kesalahan | Penyebab | Solusi |
|---|---|---|
| PRF not supported | Passkey tidak dapat menghasilkan rahasia PRF | Pakai passkey itu sebagai kunci persetujuan, lalu buka kunci dengan penyedia PRF atau ponsel lewat QR |
| X25519 not supported | Versi browser sudah usang | Perbarui ke Chrome 133+, Edge 133+, Firefox 130+, atau Safari 17+ |
| Already configured | Penyimpanan untuk organisasi sudah ada | Kelola di `/account/config-storage` |
| Token expired | Tidak ada aktivitas selama 7 hari, atau jaringan berubah | Jalankan `rdc auth login` atau `rdc vault enable` |
| Config came back at an older version | Server mengembalikan salinan yang lebih lama daripada yang sudah pernah dilihat perangkat | Coba lagi, dan laporkan jika terus terjadi |
| Cannot remove last member | Tindakan itu akan mengunci penyimpanan secara permanen | Tambahkan anggota lain terlebih dahulu |
| Approval refused | Perintah berubah setelah disetujui, atau persetujuan sudah terpakai | Jalankan perintah lagi dan setujui |

## Terkait

- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Model Keamanan](/id/docs/security-model)
- [Proxy & Eksekutor](/id/docs/proxy-and-executor)
