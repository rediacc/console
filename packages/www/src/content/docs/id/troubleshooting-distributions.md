---
title: "Pemecahan Masalah: Distribusi"
description: "Perbaiki penolakan SELinux dan AppArmor, kesalahan pengelola paket, dan modul kernel yang hilang pada sistem operasi server yang didukung."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: id
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Pemecahan masalah: distribusi

Sistem operasi server yang didukung adalah Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0, dan Oracle Linux 10 ([Persyaratan](/id/docs/requirements)). Kebijakan keamanan dan pengelola paketnya berbeda. Sebagian besar penyiapan berjalan tanpa perubahan; kasus di bawah ini mencakup pengecualiannya.

## Penolakan SELinux

Fedora 43 dan Oracle Linux 10 menjalankan SELinux dalam mode enforcing. Penyiapan tidak memasang kebijakan kustom. Jika penyiapan gagal karena akses ditolak, cari penolakannya di log audit:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Jika sebuah penolakan menyebut jalur file, beri label ulang dengan `restorecon -v /path`, jangan menonaktifkan SELinux. Untuk memeriksa apakah SELinux penyebabnya, hentikan penegakannya sementara: jalankan `sudo setenforce 0`, lalu `sudo setenforce 1` setelah pelabelan ulang berhasil.

## Penolakan AppArmor

Ubuntu 24.04 dan openSUSE Leap 16.0 menjalankan AppArmor. Jika sebuah kontainer diblokir, cari penolakannya:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Layanan yang diblokir oleh profil tersebut dapat mencantumkan `security_opt: [apparmor=unconfined]` di file compose-nya. Layanan itu lalu berjalan tanpa perlindungan ini, jadi lakukan hanya jika tidak ada cara lain yang membantu. Lihat [Aturan Rediacc](/id/docs/rules-of-rediacc).

## Kesalahan pengelola paket

| OS | Kesalahan | Perbaikan |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Sebuah cache tertinggal sesaat. Coba lagi `apt-get update` setelah sekitar 15 detik |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Metadata repositori paket sudah usang. Jalankan `sudo dnf clean all && sudo dnf makecache` |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Jalankan `sudo zypper refresh rediacc` sekali |

## Ada modul kernel yang tidak tersedia

Di RHEL 10, Rocky Linux 10, dan AlmaLinux 10, `rdc machine setup` berhenti dengan pesan yang memuat `failed to load` dan `module`. Sebuah modul kernel yang dibutuhkan Rediacc untuk penyimpanannya tidak tersedia.

Kernel bawaan RHEL 10 tidak menyertakan modul ini. Itu keputusan distribusi, bukan kesalahan Rediacc. Gunakan Oracle Linux 10: Unbreakable Enterprise Kernel default-nya menyertakan modul tersebut. Lihat [Persyaratan](/id/docs/requirements).

## Terkait

- [Pemecahan Masalah](/id/docs/troubleshooting)
- [Persyaratan](/id/docs/requirements)
