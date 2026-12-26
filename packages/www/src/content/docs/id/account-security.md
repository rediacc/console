---
title: Keamanan Akun & API
description: Metode masuk, token API, sesi, model izin, dan autentikasi CLI.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: id
sourceHash: "a28aac8898e51ee2"
---

# Keamanan Akun & API

Rediacc mengautentikasi orang di portal, skrip dan agen melalui token API, serta CLI melalui alur kode perangkat. Tiga lapisan izin menentukan apa yang boleh dilakukan masing-masing.

## Metode masuk

![Auth Flow](/img/account-auth-flow.svg)

- **Kata sandi.** Email dan kata sandi.
- **Magic link.** Tautan tanpa kata sandi yang dikirim lewat email, berlaku 15 menit.
- **Autentikasi dua faktor.** Aplikasi autentikator (TOTP) dengan kode cadangan. Jika 2FA aktif, Anda masuk dengan kata sandi atau magic link, ditambah kode 6 digit.
- **Akun tertaut.** Akun Google, GitHub, Microsoft, atau GitLab yang ditautkan di **Pengaturan** dapat dipakai untuk masuk tanpa kata sandi. Sesi yang dimulai dengan cara ini harus membuktikan faktor lokal, misalnya kode autentikator, sebelum mengubah kredensial. Lihat [Single Sign-On dan Akun Tertaut](/id/docs/single-sign-on).

Kelola profil, kata sandi, dan 2FA di [Aktivitas, sesi, dan pengaturan](/id/docs/account-security-activity).

Setelah penyiapan dua faktor menampilkan kode cadangan, tombol **Kode sudah saya simpan** mencatat bahwa kode itu sudah Anda simpan. Tombol **Konfirmasi kode cadangan** di pengaturan akun melakukan hal yang sama di lain waktu. Jika kode dibuat ulang, konfirmasi itu dihapus, dan baris Kode cadangan sudah disimpan di daftar periksa keamanan ikut berubah. Pemilik dan admin organisasi melihat status dua faktor para anggota di [Keamanan Organisasi](/id/docs/organization-security).

## Token API

Token API mengautentikasi operasi antarmesin seperti aktivasi lisensi dan pemeriksaan status.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Buka **Token** di portal, lalu pilih **+ Buat Token**.
2. Pilih cakupan dan, jika perlu, sebuah tim.
3. Salin token. Nilainya hanya ditampilkan sekali.

Token terikat pada alamat IP permintaan pertamanya, dapat dibatasi ke satu tim, dan dicabut ketika pembuatnya keluar dari organisasi.

### Saat alamat IP berubah

Token ditolak dari alamat mana pun selain alamatnya sendiri, misalnya setelah ISP memberikan alamat baru.

- **Terminal interaktif dengan 2FA aktif.** CLI meminta kode 6 digit, memindahkan token ke alamat baru, lalu mengulangi perintah. Kode cadangan tidak diterima untuk pemindahan.
- **Skrip dan CI.** Perintah gagal dan menyebutkan dua cara memperbaikinya: jalankan perintah `rdc` apa pun satu kali di terminal interaktif, misalnya `rdc auth status`, dan masukkan kodenya, atau jalankan `rdc auth login`.
- **2FA nonaktif.** Token tidak dapat dipindahkan. `rdc auth login` menerbitkan token baru.
- **Kode salah.** 5 kode salah dalam 15 menit mengunci pemindahan, mula-mula selama 5 menit, lalu dua kali lebih lama setiap kalinya, hingga 1 jam. Setelah 4 kali penguncian, token tidak dapat dipindahkan sampai `rdc auth login` berikutnya.

Setiap pemindahan muncul di log aktivitas portal beserta alamat lama dan baru.

## Masuk lewat CLI

```bash
rdc auth login
```

Perintah ini menampilkan sebuah kode dan alamat seperti `/account/authorize`. Setelah kode disetujui di browser, proses masuk selesai. Cara ini juga berfungsi di mesin tanpa layar. Untuk otomatisasi, berikan token dengan `rdc auth login --token -` atau atur `REDIACC_TOKEN`.

[Penyimpanan Konfigurasi](/id/docs/config-storage) memakai persetujuan terpisah yang terikat pada akun yang sedang masuk dan kedaluwarsa setelah 10 menit. [Model Keamanan](/id/docs/security-model) menjelaskan siapa dapat melihat apa.

## Sesi

| Sesi | Masa berlaku | Perpanjangan |
|---|---|---|
| Access | 15 menit | Otomatis melalui sesi refresh |
| Refresh | 7 hari | Dirotasi pada setiap pemakaian |
| Terverifikasi | 10 menit | Memerlukan autentikasi ulang |

Sesi terverifikasi (setelah autentikasi ulang) melindungi tindakan sensitif: perubahan kata sandi dan email, penyiapan 2FA, pengalihan kepemilikan, dan tindakan admin yang merusak.

## Lapisan izin

![Permission Flow](/img/account-permission-flow.svg)

1. **Peran sistem.** Akses ke administrasi sistem.
2. **Peran organisasi.** Pemilik, admin, atau anggota.
3. **Peran tim.** Admin tim atau anggota. Pemilik dan admin organisasi melewati pemeriksaan tim.

Permintaan ke sumber daya tim harus lolos dari setiap lapisan yang berlaku.

## Agen AI

`rdc` menggolongkan setiap pemanggilan sebagai manusia atau agen berdasarkan sinyal lingkungan dan silsilah proses. Agen mendapat izin yang lebih terbatas, dan setiap keputusan ditulis ke log audit lokal CLI, sebuah file di mesin tempat `rdc` berjalan. Periksa log tersebut dengan `rdc config audit verify`. Matriks lengkapnya ada di [Keamanan & Pagar Pengaman Agen AI](/id/docs/ai-agents-safety).

## Terkait

- [Pengelolaan Akun](/id/docs/account-management)
- [Aktivitas, sesi, dan pengaturan](/id/docs/account-security-activity)
- [Single Sign-On dan Akun Tertaut](/id/docs/single-sign-on)
- [Model Keamanan](/id/docs/security-model)
- [Kanal Rilis](/id/docs/release-channels)
