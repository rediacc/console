---
title: Sistem yang Didukung dan Batas Checkpoint
description: "Sistem operasi yang didukung dan persyaratan kernel."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: id
sourceHash: "a19b6b4d82c5a57e"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Sistem yang Didukung dan Batas Checkpoint

Mesin jarak jauh harus menjalankan salah satu sistem di bawah yang diuji di CI, dengan kernel **6.1 atau lebih baru**. Penyiapan menolak kernel yang lebih lama dengan pesan kesalahan yang jelas. Daftar ini sesuai dengan [Persyaratan](/id/docs/requirements).

## Sistem operasi yang didukung

| OS | Versi minimum | Kernel default |
|---|---|---|
| Ubuntu | 24.04 LTS (disarankan) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernel 6.1 membawa peningkatan penyimpanan yang penting untuk datastore besar, dan diperlukan untuk isolasi jaringan yang memisahkan repositori. Rocky Linux 10 dan RHEL 10 tidak didukung, karena kernel bawaannya tidak menyertakan modul penyimpanan yang dibutuhkan Rediacc. Oracle Linux 10 berfungsi karena Unbreakable Enterprise Kernel miliknya menyertakan modul itu.

Kelima sistem menyediakan fitur kernel yang dibutuhkan Rediacc, termasuk cgroups v2. Landlock wajib ada: Rediacc menolak shell dan transfer dengan kunci repositori jika pemeriksaan sandbox tidak melaporkannya tersedia. Empat sistem mengaktifkan Landlock secara default. Di Oracle Linux 10, Landlock harus ditambahkan ke daftar `lsm=` saat boot. Lihat [Persyaratan](/id/docs/requirements).

## Batasan checkpoint dan pemulihan

`--checkpoint` tidak diterima di versi ini. Aplikasi dimulai dari disknya. [Aturan Migrasi Langsung](/id/docs/rules-of-rediacc-criu) menjelaskan artinya bagi sebuah aplikasi.

## Terkait

- [Persyaratan](/id/docs/requirements)
- [Batas & Kuota](/id/docs/limits)
