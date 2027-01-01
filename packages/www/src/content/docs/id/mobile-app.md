---
title: Aplikasi Seluler
description: Peringatan di browser dan aplikasi toko, pengaturan server, buka kunci lewat ponsel, dan build uji tanpa tanda tangan dari aplikasi Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: id
sourceHash: "3f0caea4971b12db"
---

# Aplikasi Seluler

Aplikasi Rediacc adalah cangkang native tipis di sekeliling portal web. Aplikasi ini membuka portal dari server tempat akun berada, sehingga setiap layar sama dengan server tersebut.

## Peringatan

Peringatan hanya membawa id, tidak pernah data repositori, dan membuka persetujuan, kasus, atau obrolan otomatis yang dimaksud.

- **Peringatan browser** berfungsi di setiap instalasi. Portal dapat diinstal sebagai aplikasi dari browser, dan browser menampilkan notifikasi sistem meskipun tab sudah ditutup. Aktifkan dari kartu pengaturan.
- **Peringatan aplikasi toko** adalah notifikasi native yang dikirim dari Rediacc cloud. Instalasi yang dijalankan sendiri oleh perusahaan baru meneruskannya setelah administrator mengaktifkan relay. Relay membawa id instalasi dan satu id yang tidak mengungkap apa pun, tidak pernah isinya.

## Memilih server

Layar pertama menanyakan di server Rediacc mana akun berada. Rediacc cloud menawarkan eu, us, dan asia. Perusahaan yang menjalankan Rediacc sendiri memasukkan alamatnya sendiri, misalnya `https://portal.example.com`. Alamat itu diperiksa terhadap informasi publik server dan versi API-nya sebelum disimpan. Beberapa server dapat disimpan, dan aplikasi membuka yang dipilih.

## Buka kunci lewat ponsel

Membuka kunci konfigurasi memakai passkey di ponsel. Kunci dibuka di ponsel, dan server tidak pernah melihatnya. Pada server sendiri, iOS masuk lewat lembar autentikasi web sistem di halaman milik server tersebut.

## Build tanpa tanda tangan

Build uji belum ditandatangani sampai akun toko tersedia: APK debug Android, bundle Android, dan build simulator iOS. [Halaman unduhan](/id/downloads) mencantumkannya beserta checksum SHA-256, dan sebuah build sebaiknya diverifikasi dengan checksum-nya sebelum diinstal. Build Android berjalan di emulator dengan penyedia kredensial uji, sehingga alur buka kunci diuji tanpa ponsel fisik.
