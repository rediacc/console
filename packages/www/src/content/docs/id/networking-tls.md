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
sourceHash: "e4f19b9d0ef98f0e"
---

# Sertifikat TLS

Sertifikat diterbitkan otomatis lewat Let's Encrypt dengan challenge DNS-01 Cloudflare. Kredensial diatur sekali per konfigurasi dan dipakai bersama oleh semua mesin. Perpanjangan terjadi di mesin sekitar 30 hari sebelum kedaluwarsa tanpa perlu tindakan apa pun.

## Mengonfigurasi penerbitan

1. Buat token API Cloudflare dengan `Zone:DNS:Edit` pada domain yang akan diamankan.
2. Simpan token itu dan kirim konfigurasinya:

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email admin@example.com --cf-dns-token -
   rdc machine infra push server-1
   ```

Tanpa token, sertifikat wildcard tidak dapat diterbitkan. HTTP tetap berfungsi, sedangkan HTTPS tidak.

## Yang didapat setiap rute

- **Rute otomatis** memakai satu wildcard per repositori, `*.marketing.server-1.example.com`, yang diminta pada `rdc repo up` pertama.
- **Fork** memakai ulang wildcard induknya dan tidak pernah memicu permintaan baru.
- **Rute domain kustom** (`rediacc.domain`) memakai wildcard tingkat mesin, `*.server-1.example.com`.
- **Rute dengan `tls.certresolver=letsencrypt`** mendapat nama wildcard yang ditambahkan dari hostname rute tersebut.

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
