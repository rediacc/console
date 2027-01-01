---
title: "Label Perutean"
description: "Rutekan lalu lintas ke kontainer dengan label rediacc otomatis, domain kustom, label Traefik, dan middleware."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: id
sourceHash: "9f0afa574613391c"
---

# Label Perutean

Label Docker di `docker-compose.yml` memberi tahu proxy cara merutekan ke sebuah kontainer. Label `rediacc.*` disuntikkan secara otomatis, dan label `traefik.*` ditambahkan secara manual untuk domain kustom, TLS, dan middleware. Untuk model peruteannya, lihat [Jaringan](/id/docs/networking).

## Label otomatis

`renet compose` menyuntikkan label-label ini. Label ini tidak pernah ditulis secara manual.

| Label | Arti |
|---|---|
| `rediacc.service_name` | Identitas layanan |
| `rediacc.service_ip` | Alamat layanan yang diberikan |
| `rediacc.network_id` | Pengenal lingkungan repositori |
| `rediacc.repo_name` | Nama repositori |
| `rediacc.tcp_ports`, `rediacc.udp_ports` | Port yang didengarkan layanan |

Kontainer yang hanya memiliki label-label ini tidak mendapat rute dari internet. Layanan internal seperti database dan cache sebaiknya tetap dalam keadaan ini. Agar sebuah layanan mendapat rute HTTPS otomatis, tambahkan label `rediacc.service_port` dengan port HTTP-nya.

## Domain kustom dengan satu label

`rediacc.domain` menetapkan domain tanpa menulis aturan Traefik. Nilai tanpa titik adalah nama pendek, dan domain dasar mesin ditambahkan di belakangnya. Nilai dengan titik dipakai apa adanya.

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

Jika nama mesin dikonfigurasi, layanan mendapat dua rute: `cloud.example.com` dan `cloud.server-1.example.com`.

## Label Traefik

`traefik.enable=true` memberi tahu proxy untuk memakai aturan milik kontainer sendiri, bukan rute otomatis. Sintaksnya adalah [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/) standar.

| Label | Kegunaan |
|---|---|
| `traefik.http.routers.<name>.rule` | Aturan perutean, biasanya ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure` (HTTPS lewat IPv4) dan `websecure-v6` (HTTPS lewat IPv6) |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt` untuk sertifikat otomatis |
| `traefik.http.services.<name>.loadbalancer.server.port` | Port yang didengarkan aplikasi di dalam kontainer |

`<name>` adalah pengenal bebas, yang harus sama di semua label satu rute.

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

Rute HTTPS publik memerlukan infrastruktur mesin dikonfigurasi terlebih dahulu. Lihat [Sertifikat TLS](/id/docs/networking-tls) dan [DNS dan port](/id/docs/networking-dns-ports).

## Middleware

Middleware mengubah permintaan dan respons. Deklarasikan dengan label dan pasang pada router.

Mengaktifkan HSTS:

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

Mengizinkan unggahan besar (di sini 512 MB):

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

Beberapa middleware dirangkai dengan koma: `traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`. [Referensi middleware Traefik](https://doc.traefik.io/traefik/middlewares/overview/) mencantumkan yang lainnya.

## Terkait

- [Jaringan](/id/docs/networking)
- [Sertifikat TLS](/id/docs/networking-tls)
- [DNS dan port](/id/docs/networking-dns-ports)
