---
title: "Penyiapan Lalu Lintas Publik"
description: "Atur domain dasar, alamat publik, dan kontak TLS untuk sebuah mesin, lalu kirim konfigurasi proxy."
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: id
sourceHash: "3458c86c13ab5afb"
---

# Penyiapan Lalu Lintas Publik

Mesin yang melayani repositori di internet memerlukan domain dasar, alamat publiknya, dan kontak TLS. Pengaturan infrastruktur ini disimpan di konfigurasi, dan satu push menginstal reverse proxy yang merutekan lalu lintas ke layanan repositori.

## Konfigurasikan mesin

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| Opsi | Cakupan | Deskripsi |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | Mesin | Alamat IPv4 publik |
| `--public-ipv6 <ip>` | Mesin | Alamat IPv6 publik |
| `--base-domain <domain>` | Mesin | Domain dasar untuk aplikasi |
| `--cert-email <email>` | Konfigurasi | Alamat yang diterima Let's Encrypt untuk sertifikat. Pemberitahuan kedaluwarsa tidak dikirim |
| `--cf-dns-token <token>` | Konfigurasi | Token API DNS Cloudflare untuk tantangan sertifikat |
| `--tcp-ports <ports>` | Mesin | Port TCP tambahan yang diteruskan, dipisahkan koma (`25,143,993`) |
| `--udp-ports <ports>` | Mesin | Port UDP tambahan yang diteruskan (`53`) |

Opsi bercakupan mesin berlaku untuk satu mesin. Opsi bercakupan konfigurasi (`--cert-email`, `--cf-dns-token`) diatur sekali dan dipakai bersama oleh setiap mesin dalam konfigurasi. Titik masuk proxy hanya ada untuk keluarga alamat yang dikonfigurasi.

Tinjau hasilnya:

```bash
rdc machine infra show server-1
```

## Kirim konfigurasi

```bash
rdc machine infra push server-1
```

Push ini menginstal agen Rediacc yang sesuai, mengonfigurasi reverse proxy dan layanannya, serta membuat record DNS Cloudflare untuk mesin (`server-1.example.com` dan `*.server-1.example.com`) jika token DNS sudah diatur. Record yang belum ada dibuat, alamat yang berubah diperbarui, dan record yang sudah benar tidak diubah. Tanpa token, DNS dilewati dengan peringatan.

Record wildcard per repositori dibuat oleh `rdc repo up`.

## Periksa hasilnya

1. Jalankan `rdc machine infra show server-1` untuk memeriksa pengaturan yang tersimpan.
2. Deploy repositori yang layanannya memiliki label `rediacc.service_port`.
3. Buka URL yang dicetak `rdc repo up` di akhir deployment.

Rute baru aktif beberapa detik setelah deployment.

## Bagikan sertifikat antarmesin

Sertifikat disimpan dalam cache di konfigurasi. `rdc machine infra tls push <machine>` menyalin cache ke sebuah mesin, `tls pull` mengunduh dari mesin, dan `tls status` menampilkan inventaris cache. Lihat [Jaringan](/id/docs/networking) untuk alur sertifikat.

## Terkait

- [Jaringan](/id/docs/networking) untuk label, perutean, dan record DNS
- [Penyiapan Mesin](/id/docs/setup) untuk penyiapan dasar
- [Penyediaan Cloud](/id/docs/setup-cloud-provisioning), yang dapat mengonfigurasi infrastruktur secara otomatis
