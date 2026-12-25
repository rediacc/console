---
title: "CLI dan agen server"
description: "Apa yang berjalan di workstation, apa yang berjalan di server, dan mengapa pekerjaan sehari-hari hanya memerlukan rdc."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: id
sourceHash: "fc35718b4066450d"
---

# CLI dan agen server

Rediacc memiliki dua bagian. CLI `rdc` berjalan di workstation, dan agen Rediacc berjalan di setiap server. Hanya `rdc` yang diinstal secara manual. Semua tugas dimulai dari `rdc`.

| | rdc | Agen Rediacc |
|---|-----|-------|
| **Berjalan di** | Workstation | Setiap server |
| **Terhubung melalui** | SSH | Menerima pekerjaan dari `rdc` |
| **Dipakai oleh** | Semua orang | Digerakkan oleh `rdc`, tidak ada yang perlu dioperasikan manual |
| **Instalasi** | Diinstal manual | Diinstal dan dijaga tetap terbaru oleh `rdc` |

> Pekerjaan sehari-hari sepenuhnya dilakukan di `rdc`.

## Cara Keduanya Bekerja Bersama

Setiap perintah `rdc` mengerjakan seluruh tugas dari workstation:

1. Membaca konfigurasi lokal (`~/.config/rediacc/rediacc.json`)
2. Terhubung ke server melalui SSH
3. Memperbarui agen Rediacc di server jika diperlukan versi yang lebih baru
4. Menjalankan operasi di server
5. Mengembalikan hasil ke terminal

Alur kerja ini tidak memerlukan sesi SSH manual maupun langkah instalasi di sisi server.

## Gunakan `rdc` untuk Pekerjaan Biasa

Semua tugas umum dilakukan lewat `rdc` di workstation:

```bash
# Siapkan server baru
rdc machine setup server-1

# Buat dan jalankan repositori
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Hentikan repositori
rdc repo down my-app

# Periksa kesehatan mesin
rdc machine health server-1
```

Lihat [Mulai Cepat](/id/docs/quick-start) untuk panduan lengkap.

Untuk membuka shell interaktif di server, jalankan `rdc term connect server-1`. Sekumpulan kecil perintah untuk bekerja langsung di server, seperti pemulihan darurat saat workstation tidak dapat terhubung, tercantum di [Referensi Server](/id/docs/server-reference). Perintah tersebut memerlukan hak root (`sudo`).

## Eksperimental: `rdc ops` (VM Lokal)

`rdc ops` mengelola klaster VM lokal di workstation:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Berjalan melalui adaptor lokal.

Perintah ini berjalan secara lokal, bukan melalui SSH. Lihat [VM Eksperimental](/id/docs/experimental-vms) untuk dokumentasi lengkap.

## Catatan Rediaccfile

`Rediaccfile` memulai dan menghentikan layanannya dengan `renet compose -- ...`, sebuah perintah agen Rediacc. Fungsi Rediaccfile berjalan di server, tempat agen tersebut sudah terpasang, sehingga file yang sama berfungsi di setiap mesin.

Dari workstation, jalankan dan hentikan beban kerja dengan `rdc repo up` dan `rdc repo down`.
