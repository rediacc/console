---
title: "DNS dan Port"
description: "Buat record DNS untuk sebuah mesin dan teruskan port TCP dan UDP untuk email, database, dan layanan non-HTTP lainnya."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.3
language: id
sourceHash: "0a67d9157e3a0917"
---

# DNS dan Port

Lalu lintas HTTP dan HTTPS dirutekan berdasarkan nama host, sehingga DNS harus menunjuk ke mesin. Protokol lain memakai entrypoint TCP atau UDP yang didaftarkan per mesin. Halaman ini membahas keduanya.

## Record DNS

Jika `--cf-dns-token` dikonfigurasi, `rdc machine infra push` membuat record mesin di Cloudflare, dan `rdc repo up` membuat wildcard per repositori. Record yang sudah ada diperbarui saat IP berubah.

| Record | Dibuat oleh | Melayani |
|---|---|---|
| `server-1.example.com` dan `*.server-1.example.com` | `rdc machine infra push` | Rute domain kustom |
| `*.marketing.server-1.example.com` | `rdc repo up` | Rute otomatis satu repositori |

Wildcard domain dasar `*.example.com`, yang dibutuhkan label seperti `rediacc.domain=erp`, selalu dibuat secara manual.

Tanpa Cloudflare, buat record yang sama secara manual sebagai A (IPv4) dan AAAA (IPv6). Setiap mesin mendapat record sendiri yang menunjuk ke IP miliknya.

```
server-1.example.com                A     203.0.113.50
*.server-1.example.com              A     203.0.113.50
*.server-1.example.com              AAAA  2001:db8::1
*.marketing.server-1.example.com    A     203.0.113.50
*.example.com                       A     203.0.113.50
```

## Meneruskan port TCP dan UDP

1. Daftarkan port, lalu push:

   ```bash
   rdc machine infra set server-1 --tcp-ports 25,143,465,587,993 --udp-ports 53
   rdc machine infra push server-1
   ```

   Setiap port menjadi entrypoint bernama `tcp-<port>` atau `udp-<port>`. Push lagi setelah setiap perubahan pada daftar.

2. Tambahkan label `traefik.tcp.*` atau `traefik.udp.*`:

   ```yaml
   labels:
     - "traefik.enable=true"
     # SMTP biasa: tanpa SNI, cocok dengan host apa pun
     - "traefik.tcp.routers.mail-smtp.entrypoints=tcp-25"
     - "traefik.tcp.routers.mail-smtp.rule=HostSNI(`*`)"
     - "traefik.tcp.routers.mail-smtp.service=mail-smtp"
     - "traefik.tcp.services.mail-smtp.loadbalancer.server.port=25"
     # IMAPS: TLS passthrough, aplikasi yang mengakhiri TLS
     - "traefik.tcp.routers.mail-imaps.entrypoints=tcp-993"
     - "traefik.tcp.routers.mail-imaps.rule=HostSNI(`mail.example.com`)"
     - "traefik.tcp.routers.mail-imaps.tls.passthrough=true"
     - "traefik.tcp.routers.mail-imaps.service=mail-imaps"
     - "traefik.tcp.services.mail-imaps.loadbalancer.server.port=993"
   ```

``HostSNI(`*`)`` cocok dengan nama host apa pun, untuk protokol yang tidak mengirim SNI. `tls.passthrough=true` meneruskan koneksi TLS mentah tanpa mendekripsinya.

Membuka database ke internet adalah risiko. Sebaiknya biarkan tetap internal dan akses lewat aplikasi.

## Port yang sudah dikonfigurasi

Entrypoint berikut tersedia tanpa `--tcp-ports`. Entrypoint IPv4 memerlukan `--public-ipv4` dan entrypoint IPv6 memerlukan `--public-ipv6`.

| Port | Kegunaan |
|---|---|
| 80, 443 | HTTP (dialihkan ke HTTPS) dan HTTPS |
| 3306, 5432, 6379, 27017, 11211 | MySQL/MariaDB, PostgreSQL, Redis, MongoDB, Memcached |
| 5672, 9092 | RabbitMQ, Kafka |
| 53 (UDP) | DNS |
| 10000-10010 | Rentang dinamis untuk alokasi otomatis |

## Terkait

- [Jaringan](/id/docs/networking)
- [Label perutean](/id/docs/networking-labels)
- [Sertifikat TLS](/id/docs/networking-tls)
