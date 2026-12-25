---
title: Aktivitas, Sesi, dan Pengaturan
description: Tinjau sesi masuk dan peristiwa akun, serta kelola profil, kata sandi, dan pengaturan dua faktor.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: id
sourceHash: "26539a11dfb215b1"
---

# Aktivitas, Sesi, dan Pengaturan

Dua halaman portal mencakup keamanan pribadi: **Aktivitas** menunjukkan siapa melakukan apa dan dari mana, dan pengaturan akun memuat detail masuk.

## Aktivitas dan sesi

Halaman **Aktivitas** di **/account/activity** menampilkan setiap sesi yang sedang masuk beserta alamat IP dan perangkatnya.

- **Cabut** mengakhiri satu sesi.
- **Cabut Sesi Lain** mengakhiri semua sesi kecuali yang sedang dipakai.

Di bawah daftar sesi terdapat riwayat peristiwa, dengan filter jenis, sumber dan pelaku setiap peristiwa, serta **Lihat detail** untuk catatan lengkapnya.

Riwayat ini memiliki dua cakupan. **Pribadi** hanya menampilkan peristiwa milik anggota itu sendiri. **Organisasi** menampilkan peristiwa semua anggota kepada pemilik dan admin, dan pemilih cakupan mempersempitnya ke tim saat ini atau ke semua tim.

`rdc` menambahkan perintahnya di mesin ke riwayat ini. Peristiwa seperti itu memuat nama mesin dan aplikasi, perintahnya, hasilnya, dan teks kesalahan jika gagal. Peristiwa ini disimpan selama tiga bulan. Di [server akun yang di-hosting sendiri](/id/docs/on-premise), peristiwa ini disimpan sama lamanya dengan peristiwa lain di server itu.

## Pengaturan akun

Tab **Akun** pada dialog **Pengaturan**, di **/account/settings**, memuat detail masuk. Ringkasan keamanan menunjukkan jumlah sesi aktif dan peristiwa keamanan terakhir, dengan tautan ke **Aktivitas**.

- **Profil.** Nama perusahaan dan email akun. Perubahan email diverifikasi lewat email.
- **Nama tampilan.** Perubahan diajukan beserta alasannya dan berlaku setelah disetujui administrator. Permintaan yang masih menunggu atau ditolak menampilkan catatannya.
- **Kata sandi.** Ubah kata sandi saat ini, atau buat kata sandi pada akun yang hanya masuk dengan magic link.
- **Autentikasi dua faktor.** Aktifkan aplikasi autentikator, atau nonaktifkan dengan mengonfirmasi kode verifikasi.
- **Laporan umpan balik.** Pilih apakah laporan kegagalan dari CLI dibagikan kepada admin organisasi, dan apakah konsol menawarkan pengiriman laporan bug saat masalah Rediacc menyebabkan kegagalan.

## Terkait

- [Keamanan Akun & API](/id/docs/account-security)
- [Pengelolaan Akun](/id/docs/account-management)
