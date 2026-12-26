---
title: "Pemecahan Masalah"
description: "Perbaikan untuk masalah umum SSH, penyiapan, repositori, layanan, Docker, dan terminal, serta cara menghubungi dukungan."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: id
sourceHash: "872f870150eec9b2"
---

# Pemecahan Masalah

Sebagian besar masalah muncul di salah satu dari beberapa tempat: koneksi SSH, penyiapan mesin, layanan repositori, atau daemon Docker-nya. Mulailah dengan `rdc doctor`, yang memeriksa CLI, agen Rediacc, Docker, dan konfigurasi aktif, lalu keluar dengan kode `0`, `1` (peringatan), atau `2` (kesalahan).

## Koneksi SSH gagal

1. Uji koneksi dengan `rdc term connect server-1 -c "hostname"`. Perintah ini memverifikasi DNS, port SSH, dan autentikasi kunci dalam satu langkah.
2. Pastikan alamat, pengguna, dan port dengan `rdc machine list`.
3. Sambungkan secara manual dengan `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50` untuk membedakan masalah CLI dari masalah jaringan.
4. Segarkan kunci host dengan `rdc machine scan-keys server-1`.

## Kunci host tidak cocok

Server yang diinstal ulang atau kunci SSH yang berubah menimbulkan "host key verification failed". Ambil kunci terbaru, yang sekaligus memperbarui konfigurasi:

```bash
rdc machine scan-keys server-1
```

## Penyiapan mesin gagal

- Pengguna SSH memerlukan `sudo` tanpa kata sandi.
- Server memerlukan ruang disk kosong.
- Jalankan ulang dengan `--debug` untuk keluaran terperinci: `rdc machine setup server-1 --debug`.

Penyebab yang khas untuk distribusi tertentu (SELinux, AppArmor, pengelola paket, modul kernel yang hilang) ada di [Pemecahan masalah: distribusi](/id/docs/troubleshooting-distributions).

## Pembuatan repositori gagal

- Pastikan penyiapan mesin sudah selesai, sehingga datastore tersedia.
- Periksa ruang disk kosong.
- Jalankan penyiapan lagi untuk menginstal ulang agen Rediacc jika agen tidak ada.

## Layanan gagal dijalankan

1. Pastikan Rediaccfile adalah Bash yang valid.
2. Pastikan file itu memanggil `renet compose --`, bukan `docker compose` ([Layanan](/id/docs/services)).
3. Pastikan image dapat ditarik, misalnya dengan `renet compose -- pull` di `up()`.
4. Baca log kontainer:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Izin ditolak

- Operasi repositori dijalankan melalui `sudo` di server, sehingga pengguna SSH harus diizinkan memakainya.
- Periksa izin direktori datastore.

## Masalah Docker

Kontainer yang berada di Docker milik host alih-alih milik repositori, tidak ada jaringan di dalam `docker run`, dan daemon yang gagal setelah upgrade agen Rediacc dibahas di [Pemecahan masalah: Docker](/id/docs/troubleshooting-docker).

## Kesalahan izin di VS Code

Kesalahan seperti `scp: ... Permission denied` pada `rdc vscode connect` berasal dari file yang ditinggalkan sesi pada agen Rediacc versi lama. Versi saat ini memperbaiki kepemilikan saat tersambung. Jika kesalahan tetap muncul, [mulai ulang daemon repositori](/id/docs/troubleshooting-docker), lalu sambungkan lagi.

## Terminal tidak terbuka

- Jalankan perintah secara langsung dengan `rdc term connect server-1 -c "ls -la"`.
- Tambahkan `--external` untuk memaksa membuka jendela terminal terpisah.
- Di Linux, instal `gnome-terminal`, `xterm`, atau emulator terminal lain.

## Menghubungi dukungan

Jika perbaikan di atas tidak membantu, halaman Dukungan di portal (`/account/support`) mengirim pesan ke tim Rediacc. Balasan diharapkan dalam 48 jam.

1. Jalankan `rdc doctor` dan simpan keluarannya.
2. Pilih subjek: Pertanyaan Umum, Dukungan Teknis, Kemitraan, Pemulihan Bencana, atau Lainnya.
3. Jelaskan masalahnya beserta perintah, teks kesalahan, dan mesin yang terlibat.
4. Pilih **Kirim Pesan**.

## Terkait

- [Pemantauan](/id/docs/monitoring)
- [Pemecahan masalah: Docker](/id/docs/troubleshooting-docker)
- [Layanan](/id/docs/services)
- [Persyaratan](/id/docs/requirements)
