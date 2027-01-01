---
title: "Pemecahan Masalah: Docker"
description: "Perbaiki kontainer di daemon Docker yang salah, kontainer tanpa jaringan, dan daemon repositori yang gagal setelah upgrade agen Rediacc."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: id
sourceHash: "baaa161ad9ff5978"
---

# Pemecahan masalah: Docker

Setiap repositori menjalankan daemon Docker sendiri, terisolasi dari host dan dari repositori lain. Sebagian besar perilaku Docker yang tidak terduga muncul karena perintah dikirim ke daemon yang salah atau karena isolasi tersebut.

## Perintah Docker memakai daemon yang salah

Setiap repositori memiliki daemon Docker sendiri. Jalankan perintah Docker melalui shell repositori, yang memilih daemon yang tepat:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Kontainer yang muncul di Docker milik host biasanya berasal dari `sudo docker` di sebuah Rediaccfile. `sudo` membuang variabel lingkungan yang memilih daemon repositori, dan Rediacc memblokir panggilan itu. Hapus `sudo`: fungsi Rediaccfile sudah berjalan dengan hak akses yang dibutuhkannya.

## Tidak ada jaringan di dalam `docker run`

Kontainer yang dijalankan dengan `docker run` biasa di dalam shell repositori tidak memiliki jaringan yang dapat dirutekan, sehingga `apt update`, `pip install`, dan `curl` gagal pada DNS. Ini disengaja: repositori diisolasi satu sama lain, dan layanan yang dijalankan dengan `renet compose` mendapat alamatnya sendiri. Untuk kontainer sekali pakai, tambahkan `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Untuk layanan produksi, gunakan Rediaccfile ([Layanan](/id/docs/services)).

## Daemon gagal setelah upgrade agen Rediacc

Konfigurasi Docker milik repositori dibangun ulang setiap kali dijalankan, sehingga tidak perlu migrasi. Restart daemon repositori ke versi yang terpasang, satu repositori dalam satu waktu. Ini me-restart kontainer setiap repositori:

```bash
rdc machine restart-services server-1 --include-docker
```

Jika satu repositori masih gagal, hentikan lalu jalankan lagi, kemudian baca temuan mesinnya:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Terkait

- [Pemecahan Masalah](/id/docs/troubleshooting)
- [Layanan](/id/docs/services)
