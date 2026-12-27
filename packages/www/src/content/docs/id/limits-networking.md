---
title: Port, Rute, dan Sertifikat
description: Port mana yang dibuka Rediacc, cara mengekspos port lain, serta batas rute dan sertifikat HTTPS.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: id
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Port, Rute, dan Sertifikat

Sebuah mesin tidak membuka port apa pun sampai IP publik dikonfigurasi dengan `rdc machine infra set <machine> --public-ipv4 <ip>`. Setelah itu, hanya beberapa port tertentu yang terbuka, dan port lainnya tertutup sampai Anda memintanya dibuka.

## Port yang terbuka secara default

| Port | Protokol | Kegunaan |
|---|---|---|
| 80 | TCP | HTTP, ditangani oleh Traefik |
| 443 | TCP | HTTPS, ditangani oleh Traefik |
| 10000-10010 | TCP | Rentang untuk penerusan TCP yang dikelola Rediacc |

Port 80 dan 443 berbeda dari port TCP mentah. Reverse proxy memeriksa setiap permintaan terhadap tabel perutean yang eksplisit. Permintaan untuk domain yang tidak memiliki layanan terkonfigurasi mendapat 404 dan tidak pernah mencapai kode aplikasi.

## Membuka port lain

Port database, cache, message broker, DNS, dan email tertutup secara default. Untuk mengekspos port dari satu layanan, tambahkan label di file compose-nya:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Untuk membuka port bagi setiap layanan di sebuah mesin:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Hindari mengekspos port database atau cache ke luar. Layanan web memakai rute HTTPS otomatis, dan layanan penyimpanan tetap internal.

## Rute dan sertifikat HTTPS

Setiap layanan dengan label `rediacc.service_port` otomatis mendapat satu rute HTTPS. Jumlah rute hanya dibatasi oleh batas 61 layanan per repositori.

Sertifikat berasal dari Let's Encrypt, yang mengizinkan 50 sertifikat baru per domain terdaftar per minggu. Seberapa cepat batas itu tercapai bergantung pada [token Cloudflare](/id/docs/networking-tls#configure-issuance):

- **Dengan token**, setiap repositori mendapat satu sertifikat wildcard pada deployment pertamanya, dan fork-nya memakai sertifikat itu. 50 repositori baru di bawah satu domain dalam seminggu akan mencapai batas.
- **Tanpa token**, setiap alamat mendapat sertifikatnya sendiri, sehingga fork baru meminta satu untuk setiap layanan web. 50 alamat baru dalam seminggu akan mencapai batas.

## Terkait

- [Jaringan](/id/docs/networking)
- [Batas & Kuota](/id/docs/limits)
