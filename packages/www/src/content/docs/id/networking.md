---
title: "Jaringan"
description: "Cara layanan di repositori terisolasi menjadi dapat dijangkau: isolasi jaringan kernel, reverse proxy, rute otomatis, dan contoh deployment lengkap."
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: id
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Jaringan

Setiap repositori berjalan di daemon Docker terisolasi miliknya sendiri dengan rentang alamat privat sendiri. Reverse proxy di mesin menemukan kontainer yang berjalan dari labelnya dan merutekan lalu lintas internet ke sana, termasuk TLS dan penerusan TCP/UDP. Halaman ini membahas model tersebut dan satu deployment lengkap. Rinciannya ada di halaman-halaman terkait.

Untuk cara layanan memperoleh alamatnya dan sistem slot `.rediacc.json`, lihat [Jaringan layanan](/id/docs/services-networking).

## Isolasi jaringan

Isolasi berjalan otomatis dan memerlukan kernel Linux 6.1 atau yang lebih baru.

- Layanan melakukan bind ke `0.0.0.0` atau `127.0.0.1` seperti biasa. Masing-masing tetap memakai alamat yang ditetapkan untuknya.
- Repositori tidak dapat menjangkau layanan repositori lain. Fork diperlakukan sama: koneksi yang dibuat fork ke alamat induknya diarahkan ke layanan milik fork itu sendiri, sehingga fork tidak pernah menyentuh induknya (lihat [Batas & Kuota](/id/docs/limits)).

## Cara perutean bekerja

Reverse proxy Traefik di setiap mesin menemukan kontainer yang berjalan dari semua repositori dalam hitungan detik, membaca labelnya, dan menerapkan hasilnya: perutean HTTP/HTTPS, terminasi TLS, dan penerusan TCP/UDP.

Kontainer dengan label `rediacc.service_port` yang dijalankan dengan `renet compose` dapat dirutekan tanpa konfigurasi proxy manual. Memperbarui agen Rediacc di mesin tidak mengganggu lalu lintas: proxy tetap melayani konfigurasi terakhir yang diketahuinya dan kontainer aplikasi tidak disentuh.

Dua tingkat label mengendalikan perutean:

- **Label `rediacc.*`** disisipkan secara otomatis. Layanan yang juga menetapkan `rediacc.service_port` mendapat rute otomatis, `{service}.{repo}.{machine}.{baseDomain}`. Fork mendapat `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Dengan token Cloudflare, fork memakai sertifikat wildcard induknya. Tanpa token, setiap alamat mendapat [sertifikatnya sendiri](/id/docs/networking-tls).
- **Label `traefik.*`** ditulis di file compose untuk domain kustom, TLS, dan entrypoint.

Lihat [Label Perutean](/id/docs/networking-labels) untuk kedua tingkat tersebut.

## Men-deploy aplikasi web

Langkah ini men-deploy aplikasi di `app.example.com` dengan TLS. Database tidak memiliki label Traefik dan tetap internal.

1. Konfigurasi mesin sekali saja ([Penyiapan Mesin](/id/docs/setup#infrastructure-configuration)):

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. Arahkan record A `app.example.com` ke IP publik mesin ([DNS dan port](/id/docs/networking-dns-ports)).
3. Tambahkan label ke layanan di `docker-compose.yml`:

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. Jalankan repositori dari Rediaccfile yang `up()`-nya menjalankan `renet compose -- up -d`:

   ```bash
   rdc repo up my-app
   ```

Dalam hitungan detik, rute ditemukan dan sertifikat diminta, lalu `https://app.example.com` sudah aktif.

## Pemecahan masalah

Agen Rediacc di mesin melaporkan keadaan proxy, rute-rutenya, dan kesehatannya. Dari workstation:

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| Masalah | Penyebab | Solusi |
|---|---|---|
| Layanan tidak ada di daftar rute | Kontainer berhenti atau label tidak ada | Periksa kontainer di daemon repositori beserta labelnya |
| Sertifikat tidak terbit | DNS tidak mengarah ke mesin, atau token Cloudflare tidak valid | Verifikasi resolusi DNS dan izin token |
| 502 Bad Gateway | Aplikasi tidak mendengarkan di `loadbalancer.server.port` | Sesuaikan port dengan aplikasi |
| Port TCP tidak terjangkau | Port belum didaftarkan | Jalankan `rdc machine infra set <machine> --tcp-ports ...`, lalu `rdc machine infra push` |
| Relay (STUN/TURN) tidak terjangkau | Alamat di-cache saat startup | Buat ulang layanan setelah DNS atau IP berubah |

## Terkait

- [Label Perutean](/id/docs/networking-labels)
- [Sertifikat TLS](/id/docs/networking-tls)
- [DNS dan port](/id/docs/networking-dns-ports)
- [Layanan](/id/docs/services)
- [Penyiapan Mesin](/id/docs/setup)
