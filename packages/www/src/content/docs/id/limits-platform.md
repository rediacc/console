---
title: Sistem yang Didukung dan Batas Checkpoint
description: Sistem operasi yang didukung, persyaratan kernel, dan batasan checkpoint serta pemulihan.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: id
sourceHash: "1915c8ae616f4a08"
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

Migrasi langsung (live migration) dengan CRIU memiliki batasan berikut:

- **Opt-in.** Hanya kontainer berlabel `rediacc.checkpoint=true` yang di-checkpoint. Database dan layanan stateless mulai dari awal saat dipulihkan.
- **Kernel.** Linux 6.1 atau lebih baru di kedua mesin.
- **Jaringan host.** Kontainer dengan konfigurasi jaringan kustom tidak dapat di-checkpoint.
- **Memori.** Ukuran checkpoint sama dengan memori residen proses. Proses yang menyimpan cache 4 GB menghasilkan checkpoint 4 GB.
- **Koneksi TCP.** Koneksi aktif tidak dipertahankan. Proses yang dipulihkan melihat soket tertutup dan harus tersambung ulang.
- **Fork langsung di mesin yang sama.** `rdc repo fork <name> --tag <tag> --checkpoint` diikuti `rdc repo up` berfungsi selagi induk berjalan. Proses yang dipulihkan dialihkan dari alamat induk ke alamat milik fork, dan pemakaian ulang pertama atas koneksi TCP yang dipulihkan masih gagal.

## Terkait

- [Persyaratan](/id/docs/requirements)
- [Batas & Kuota](/id/docs/limits)
