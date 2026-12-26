---
title: Arsitektur
description: Apa yang diberikan Rediacc kepada setiap repositori - CLI dan agen server, daemon Docker terisolasi dan enkripsi per repositori, serta tempat konfigurasi disimpan
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: id
sourceHash: "0044f3aacab2aaa9"
---

# Arsitektur

Rediacc terdiri dari dua bagian yang berkomunikasi lewat SSH: CLI `rdc` di workstation operator dan agen Rediacc di setiap server. Halaman ini membahas pembagian tugas keduanya, isolasi yang didapat setiap repositori, dan tempat konfigurasi disimpan.

## Sistem secara keseluruhan

Lalu lintas mengalir dari internet melalui reverse proxy ke repositori di server. Setiap repositori adalah unit terisolasi tersendiri:

- **Daemon Docker sendiri.** Kontainer, image, jaringan, dan volume dimiliki oleh satu repositori.
- **Rentang jaringan privat sendiri.** Setiap layanan mendapat alamatnya sendiri, dan kontainer dari repositori yang berbeda tidak dapat saling menjangkau.
- **Kunci enkripsi sendiri.** Repositori dienkripsi saat tersimpan, dan kuncinya disimpan di konfigurasi pelanggan.

Reverse proxy (Traefik) menemukan kontainer yang sedang berjalan di semua repositori dan merutekan lalu lintas publik ke sana, tanpa konfigurasi proxy manual. Lihat [Jaringan](/id/docs/networking).

## Dua alat

- **rdc** berjalan di macOS, Linux, atau Windows. Alat ini membaca konfigurasi lokal, terhubung ke server lewat SSH, dan mengendalikan agen Rediacc.
- **Agen Rediacc** berjalan di server dengan hak akses root. Agen ini mengelola repositori terenkripsi, daemon Docker-nya, orkestrasi layanan, dan reverse proxy. `rdc` memasangnya dan menjaganya tetap mutakhir.

Setiap perintah `rdc` bekerja lewat SSH, sehingga Anda tidak perlu masuk lewat SSH secara manual. Untuk patokan praktis tentang kedua bagian ini, lihat [CLI dan agen server](/id/docs/cli-and-server-agent). Untuk klaster uji lokal, lihat [VM Eksperimental](/id/docs/experimental-vms).

## Pengguna rediacc

`rdc machine setup` membuat pengguna sistem `rediacc` yang memiliki file repositori dan menjalankan fungsi Rediaccfile. Tidak ada orang yang login sebagai pengguna ini. `rdc` terhubung sebagai pengguna SSH yang dikonfigurasi (misalnya `deploy`), dan pekerjaan repositori berjalan sebagai `rediacc`.

1. Pengguna SSH memerlukan hak akses `sudo`.
2. Semua data repositori dimiliki oleh `rediacc`, pengguna SSH mana pun yang mengelolanya.
3. `up()` dan `down()` dalam Rediaccfile berjalan sebagai `rediacc`.

## Isolasi Docker

Saat dimulai, sebuah repositori mendapat daemon Docker khusus:

- Kontainer dari repositori yang berbeda tidak dapat saling melihat.
- Setiap repositori memiliki cache image, jaringan, dan volume sendiri.
- Daemon Docker milik host, jika ada, tetap terpisah.

Fungsi Rediaccfile dan shell repositori otomatis mencapai daemon yang tepat, dengan `DOCKER_HOST` sudah diatur. Data daemon berada di dalam repositori terenkripsi, sehingga terisolasi dari host dan dari repositori lain.

Agen AI yang memasuki repositori dengan `rdc term connect <repo>` mendapat isolasi yang sama: sesi `rediacc` tanpa hak istimewa yang dibatasi pada repositori itu dan satu daemonnya. Alur kerja fork-first memberi setiap tugas fork sendiri, sehingga agen tidak pernah menyentuh repositori grand (produksi). Lihat [Keamanan & Pagar Pengaman Agen AI](/id/docs/ai-agents-safety).

## Struktur konfigurasi

Seluruh state CLI adalah satu file JSON di bawah `~/.config/rediacc/`, seperti `rediacc.json`. Konfigurasi default dibuat saat pertama kali dipakai, dan `rdc config init <name>` membuat konfigurasi bernama. SSH langsung tidak memerlukan layanan eksternal. [Sinkronisasi konfigurasi terenkripsi](/id/docs/config-storage) yang opsional menyimpan file yang sama per tim. Bagian-bagiannya dan cara mengeditnya dengan aman ada di [Struktur konfigurasi](/id/docs/architecture-config).

## Detail lebih lanjut

- [Penyimpanan dan enkripsi](/id/docs/architecture-storage), repositori terenkripsi, backend penyimpanan, dan repositori Kubernetes
- [Struktur konfigurasi](/id/docs/architecture-config), file konfigurasi dan cara mengeditnya

## Terkait

- [CLI dan agen server](/id/docs/cli-and-server-agent)
- [Referensi Server](/id/docs/server-reference)
- [Model Keamanan](/id/docs/security-model)
