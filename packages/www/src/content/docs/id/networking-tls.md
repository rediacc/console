---
title: "Sertifikat TLS"
description: "Sertifikat Let's Encrypt otomatis, cakupan wildcard, mengekspor sertifikat ke repositori, dan menyinkronkan cache klien."
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: id
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# Sertifikat TLS

Sertifikat diterbitkan otomatis lewat Let's Encrypt. Dengan token Cloudflare, sertifikatnya berupa sertifikat wildcard yang diterbitkan dengan challenge DNS-01. Tanpa token, setiap alamat mendapat sertifikatnya sendiri. Kredensial diatur sekali per konfigurasi dan dipakai bersama oleh semua mesin. Perpanjangan terjadi di mesin sekitar 30 hari sebelum kedaluwarsa tanpa perlu tindakan apa pun.

## Mengonfigurasi penerbitan

1. Buat token API Cloudflare dengan `Zone:Zone:Read` dan `Zone:DNS:Edit` pada domain yang akan diamankan.
2. Simpan token itu dan kirim konfigurasinya:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

Tanpa token, HTTPS berfungsi untuk setiap alamat yang mengarah ke mesin, selama Let's Encrypt dapat menjangkau port 443 di sana. Sertifikat wildcard tidak dapat diterbitkan, sehingga setiap alamat baru meminta sertifikatnya sendiri, dan fork meminta satu untuk setiap layanan web. Let's Encrypt mengizinkan [50 per domain per minggu](/id/docs/limits-networking#https-routes-and-certificates).

## Yang didapat setiap rute

Dengan token:

- **Rute otomatis** memakai satu wildcard per repositori, `*.marketing.server-1.example.com`, yang diminta pada `rdc repo up` pertama.
- **Fork** memakai ulang wildcard induknya dan tidak pernah memicu permintaan baru.
- **Rute domain kustom** (`rediacc.domain`) memakai wildcard domain dasar, `*.example.com`. Alamat keduanya di bawah mesin memakai `*.server-1.example.com`.
- **Rute dengan `tls.certresolver=letsencrypt`** mendapat nama wildcard yang ditambahkan dari hostname rute tersebut. Hostname di luar domain dasar mendapat sertifikat untuk nama itu saja.

## Memakai sertifikat di dalam kontainer

Layanan yang membaca file sertifikat sendiri, seperti server email, dapat memakai fitur ini dengan label `rediacc.cert_export=true` pada kontainernya yang dirutekan. Mesin kemudian menulis sertifikat untuk host yang disebut di aturan Traefik repositori tersebut ke titik pasang repositori:

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

Hanya host milik repositori itu sendiri yang diekspor, sehingga tidak ada repositori yang bisa menerima sertifikat milik repositori lain. File disegarkan setiap beberapa menit dan setiap kali rute berubah. Pasang direktorinya secara hanya baca dari file compose. File compose di subdirektori seperti `mail/` menjangkaunya lewat direktori induk:

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

Jika `data/tls/<domain>/` tetap kosong, periksa tiga hal:

1. Kontainer yang dirutekan memiliki `rediacc.cert_export=true`.
2. Domain itu muncul di salah satu aturan Traefik `Host` atau `HostSNI` miliknya dan sertifikatnya sudah terbit.
3. Ekspor sudah terpasang. `rdc machine infra push <machine>` memasangnya bersama proxy; jalankan lagi jika ragu.

## Cache sertifikat di sisi klien

CLI menyimpan salinan terkompresi dari sertifikat yang terbit di konfigurasi, dengan kunci berupa domain dasar. Ini memungkinkan beberapa mesin berbagi sertifikat dan berfungsi sebagai inventaris offline.

| Tindakan | Perintah |
|---|---|
| Ambil dari mesin | `rdc machine infra tls pull <machine>` |
| Kirim ke mesin | `rdc machine infra tls push <machine>` |
| Ambil sambil memeriksa status | `rdc machine status <machine> --sync-certs` |
| Tampilkan cache | `rdc machine infra tls status` |
| Hapus entri usang | `rdc config prune --certs-only` |

`rdc repo up` mengambil secara otomatis jika salinan cache untuk domain dasar sudah berumur lebih dari 6 jam. `rdc machine infra push` mengirim cache ke mesin, dan sertifikat yang masa berlakunya lebih panjang yang dipakai. Setiap pengambilan menghapus entri rute otomatis yang usang dan sertifikat yang sudah kedaluwarsa lebih dari 7 hari.

## Terkait

- [Jaringan](/id/docs/networking)
- [Label Perutean](/id/docs/networking-labels)
- [DNS dan port](/id/docs/networking-dns-ports)
- [Penyiapan Mesin](/id/docs/setup#infrastructure-configuration)
