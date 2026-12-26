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
sourceHash: "773739ef8badfe13"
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

Sertifikat wildcard diterbitkan per repositori pada deployment pertama lewat Let's Encrypt, dengan tantangan DNS-01. Let's Encrypt mengizinkan 50 sertifikat per domain terdaftar per minggu. Karena setiap repositori mendapat satu sertifikat wildcard, membuat 50 repositori atau lebih di bawah satu domain dalam seminggu akan mencapai batas itu. Fork memakai ulang sertifikat induknya dan tidak memakai kuota sama sekali.

## Terkait

- [Jaringan](/id/docs/networking)
- [Batas & Kuota](/id/docs/limits)
