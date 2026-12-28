---
title: "Instalasi On-Premise"
description: "Instal server akun Rediacc di mesin yang berada di bawah kendali operator dengan satu perintah, dan jaga agar tetap diperbarui."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: id
sourceHash: "1dd0a3795414c4d9"
---

# Instalasi On-Premise

Rediacc dapat menjalankan server akun, portal web, dan distribusi CLI di infrastruktur yang dikendalikan pelanggan. `rdc server install` menangani seluruh pekerjaan di mesin yang dapat dijangkau lewat SSH: pemeriksaan mesin, penyiapan agen Rediacc, DNS, TLS, pembuatan kunci, lisensi, startup, dan akun pemilik. Diperlukan akun terdaftar (`rdc auth login`). Server kemudian mengelola lisensinya sendiri dalam batas paket.

Setiap nilai memiliki flag. Di terminal, nilai yang belum ada akan ditanyakan. Dengan `--yes`, tidak ada yang ditanyakan dan nilai yang belum ada ditolak. Setiap langkah dicatat, sehingga saat dijalankan ulang, langkah yang sudah selesai dilewati.

## Instalasi

Mesinnya harus sudah ada: server di pusat data atau perangkat di LAN. VM cloud dibuat lebih dulu dengan `rdc machine provision`.

1. Instal di mesin yang sudah dikonfigurasi, atau daftarkan mesin baru menurut alamatnya:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` dan `--name` menetapkan port SSH dan nama mesin yang didaftarkan.

2. Buat record DNS yang ditampilkan instalasi. Instalasi mencantumkan record A dan AAAA untuk domain server dan domain penyimpanan cadangannya (`--store-domain`), lalu menunggu sampai keduanya dapat di-resolve. Instalasi tidak menulis record apa pun ke zona DNS. `--no-dns-wait` menampilkannya lalu melanjutkan, cocok untuk nama di LAN.

3. Pilih metode TLS dengan `--tls`:

   | Metode | Memerlukan |
   |---|---|
   | `letsencrypt` | Port 443 dapat dijangkau dari internet. Let's Encrypt menerima alamat di `--cert-email`, tetapi tidak mengirim pemberitahuan kedaluwarsa. |
   | `cloudflare` | `--cf-token`, untuk challenge DNS-01 |
   | `byo` | `--tls-cert` dan `--tls-key` untuk sertifikat PEM yang mencakup kedua domain. `--tls-ca` menyebut CA yang dipakai oleh health check. |

4. Simpan bundel pemulihan. Di terminal, instalasi diakhiri dengan menampilkannya sekali: kunci penandatanganan dan kredensial penyimpanan objek. Bundel ini tidak pernah dicatat di log dan tidak pernah menjadi bagian dari `--output json`. Tulis ulang kapan saja:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` menulis file dengan izin khusus pemilik. Tanpa opsi itu, bundel keluar ke stdout. `--bws-project <id>` juga menyalin kunci ke proyek Bitwarden Secrets Manager. Tanpa opsi itu, kunci hanya keluar dari mesin dalam bundel pemulihan.

Image server secara default adalah `ghcr.io/rediacc/server:latest`. `--image` memilih referensi lain, `--image-file` mengirim tar hasil `docker save`, dan `--local-image` menyimpan `--image` dari Docker lokal lalu mengirimnya. Dua yang terakhir menghindari akses registry dari mesin.

## Memeriksa status

```bash
rdc server status accounts.example.com
```

Status menampilkan kesehatan, tier, sertifikat, dan image. `--machine` dan `--repo` menyebut targetnya jika perangkat tidak memiliki catatan instalasi untuk domain tersebut.

## Passkey dan penyimpanan konfigurasi

[Penyimpanan konfigurasi](/id/docs/config-storage) memerlukan passkey, dan browser mengikat passkey ke domain portal. Server mengambil kedua nilai itu dari alamat publiknya, sehingga instalasi dengan `--domain` tidak memerlukan pengaturan tambahan. Dua variabel di `secrets.env` milik server dapat menimpanya:

| Variabel | Nilai |
|---|---|
| `WEBAUTHN_ORIGIN` | Alamat tempat orang membuka portal, misalnya `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | Domain tempat passkey diikat: host dari alamat itu atau domain induknya |

Jika nilai penggantinya tidak mungkin berfungsi, server tidak mau berjalan, dan log menyebut nilai yang harus diperbaiki. Pada alamat IP atau lewat HTTP biasa, browser tidak menawarkan passkey. Server kemudian berjalan tanpa penyimpanan konfigurasi dan mencatat alasannya.

Mengubah domain di kemudian hari membuat passkey yang ada tidak dapat dipakai. Anggota masuk ke penyimpanan konfigurasi lagi dengan kit pemulihan mereka lalu menambahkan passkey baru.

## Pembaruan

| Komponen | Perintah |
|---|---|
| CLI | `rdc update` |
| Agen Rediacc di mesin | `rdc machine setup <machine>` |
| Image server dan templat | `rdc server upgrade <domain>` |

`rdc server upgrade` membuat fork repositori sebagai titik rollback, menempatkan image baru, menerapkan ulang templat jika templat bawaan lebih baru, lalu melakukan restart. Perintah ini menerima `--image`, `--image-file`, dan `--local-image` seperti pada instalasi.

## Endpoint MCP jarak jauh

Server juga meng-hosting [endpoint MCP jarak jauh](/id/docs/ai-agents-mcp-remote) di bawah `/mcp`, sehingga agen terhubung ke `/mcp/g/<grantId>` pada domain milik server itu sendiri, bukan ke alamat `mcp.<region>.rediacc.cloud`. Handler yang sama berjalan di sini seperti di cloud, di atas database milik server itu sendiri, dengan batas yang sama yaitu 60 panggilan per menit dan 5 panggilan yang berjalan bersamaan per izin akses.

Pemanggilan alat berjalan di daemon yang dikendalikan organisasi, dijalankan dengan `rdc serve --mode daemon` dan `REDIACC_TOKEN` yang diisi token dengan cakupan `proxy:exec` dan `audit:write`, dibuat oleh pemilik atau admin (lihat [Proxy & Eksekutor](/id/docs/proxy-and-executor)). Server menjangkaunya lewat pengaturan `EXECUTOR_URL`, atau lewat URL eksekutor yang disimpan pada organisasi jika satu instalasi melayani beberapa organisasi. URL-nya harus HTTPS, atau HTTP hanya ke alamat loopback, dan sertifikat CA yang disimpan menetapkan sertifikat daemon mana yang diterima. Organisasi tanpa daemon yang dapat dipakai mendapat `EXECUTOR_NOT_MAPPED` atau `EXECUTOR_ENDPOINT_REFUSED`, bukan daemon milik organisasi lain. Lisensi yang diperlukan suatu perintah diterbitkan atas nama orang yang memanggilnya.

Perbedaan dengan cloud:

- Tidak ada Cloudflare di jalurnya. Rahasia yang di cloud disimpan sebagai Worker secret menjadi variabel lingkungan atau konfigurasi di host server, sehingga akses ke host itu menggantikan batas Worker secret.
- Dua kunci penandatanganan permintaan dibuat acak per proses. Jika server di-restart selagi proses masuk atau konfirmasi berlangsung, proses itu harus diulang.
- Klien OAuth yang mendaftar lewat dokumen metadata memerlukan server untuk mengambil dokumen itu, sehingga host tanpa akses internet tidak dapat mendaftarkannya. Bearer token agen tetap berfungsi.

## Terkait

- [Lisensi on-premise](/id/docs/on-premise-licensing): sertifikat delegasi dan perpanjangan
- [On-premise offline dan CLI](/id/docs/on-premise-offline): instalasi air-gapped dan CLI dari server
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Kanal Rilis](/id/docs/release-channels)
