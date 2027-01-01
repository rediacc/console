---
title: Pengelolaan Akun
description: Organisasi, anggota, peran, dan tim di Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: id
sourceHash: "150de50f3b9d6cab"
---

# Pengelolaan Akun

Mendaftarkan akun otomatis membuat sebuah organisasi. Organisasi adalah wadah tingkat teratas untuk mesin, repositori, langganan, dan orang-orang yang diundang untuk mengerjakannya. Setiap akun memiliki tepat satu organisasi, dan setiap tim serta sumber daya berada di dalamnya. Paket, penagihan, dan lisensi dibahas di [Langganan & Lisensi](/id/docs/subscription-licensing).

![Alur Pendaftaran](/img/account-registration-flow.svg)

## Organisasi

Setiap organisasi memiliki nama unik, yang secara default adalah email pemiliknya, sebuah langganan, dan tim default yang otomatis diikuti setiap anggota. Akun baru dimulai dengan paket Free. Wilayah data yang dipilih saat mendaftar bersifat permanen, dan lencana wilayah di portal menampilkannya. Lihat [Wilayah Data](/id/docs/data-regions).

## Batas paket

Setiap paket menentukan jumlah lisensi dalam sebuah langganan dan batas-batas yang mengikutinya. Satu lisensi mencakup hingga 5 mesin. Lihat [Mesin dan Klaster](/id/docs/subscription-licensing-slots) untuk mengetahui cara menghitung sebuah mesin.

| Paket | Lisensi | Mesin | Ukuran repositori (GB) | Setup per bulan | Pengguna | Repositori | CPU per mesin |
|---|---|---|---|---|---|---|---|
| Lisensi gratis | 1 | Berapa pun | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 hingga {{limit:PROFESSIONAL.floatingMax}} | 5 per lisensi | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per lisensi | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 hingga {{limit:BUSINESS.floatingMax}} | 5 per lisensi | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per lisensi | Tanpa batas | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ke atas | 5 per lisensi | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per lisensi | Tanpa batas | Tanpa batas | Tanpa batas |

Ukuran repositori dan setup per bulan pada Enterprise adalah nilai default yang dapat dinaikkan lewat penawaran harga Enterprise. Harga tercantum di [halaman harga](/id/pricing).

## Anggota dan peran

![Hierarki Peran](/img/account-role-hierarchy.svg)

| Peran | Kemampuan |
|---|---|
| Pemilik | Kendali penuh: penagihan, pengalihan kepemilikan, semua anggota dan tim |
| Admin | Mengundang dan menghapus anggota, mengelola tim, mencabut token API |
| Anggota | Melihat data organisasi, membuat token API, memakai tim yang ditetapkan |

Hanya pemilik yang mengelola penagihan: memulai paket, mengubah profil penagihan, melakukan upgrade, atau mengakhiri paket. Paket yang diakhiri tetap berjalan sampai akhir periode yang sudah dibayar, lalu akun berpindah ke paket Free. Lihat [Mengakhiri dan membatalkan](/id/docs/subscription-licensing#cancelling-and-withdrawing).

### Mengundang anggota

1. Buka **Organisasi > Anggota** di portal.
2. Masukkan email kerja di bagian **Undang Anggota**.
3. Pilih **Kirim Undangan**. Undangan tetap berstatus menunggu sampai diterima.

Undangan yang masih menunggu dihitung dalam batas pengguna paket. Menghapus anggota langsung mencabut token API dan token penyimpanan konfigurasi miliknya.

## Tim

Tim membagi sumber daya di dalam organisasi. Setiap organisasi dimulai dengan tim default.

![Struktur Tim](/img/account-team-structure.svg)

| Peran dalam tim | Kemampuan |
|---|---|
| Admin Tim | Menambahkan dan menghapus anggota tim |
| Anggota | Memakai sumber daya tim |

Pemilik dan admin organisasi dapat menjangkau semua tim tanpa menjadi anggotanya.

## Terkait

- [Keamanan Akun & API](/id/docs/account-security)
- [Langganan & Lisensi](/id/docs/subscription-licensing)
- [Sertifikat delegasi](/id/docs/license-chain-delegation)
- [Pemberitahuan Portal dan Notifikasi Email](/id/docs/portal-notifications)
