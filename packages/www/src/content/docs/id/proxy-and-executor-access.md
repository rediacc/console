---
title: Akses Eksekutor dan Pas Mesin
description: Bagaimana orang dan layanan perintah mencapai mesin, serta cara membatasi alamat yang boleh dipakai kunci SSH untuk terhubung
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4.1
language: id
sourceHash: "2db6e84fc71217bb"
---

# Akses eksekutor dan pas mesin

Orang dan layanan perintah mencapai mesin dengan pas berumur pendek, dan organisasi dapat membatasi alamat jaringan yang boleh dipakai setiap kunci SSH untuk terhubung. Untuk model eksekusinya, lihat [Proxy & Eksekutor](/id/docs/proxy-and-executor).

## Pas mesin

Pas mesin adalah sertifikat SSH yang berlaku sekitar 8 jam, ditandatangani oleh otoritas yang dipegang admin organisasi. Mesin mempercayai otoritas itu, bukan kunci perorangan. Anggota yang dikeluarkan kehilangan akses mesin saat pas berakhir, atau seketika melalui pemutusan darurat.

## Catat identitas host

Layanan perintah hanya terhubung ke mesin yang kunci host-nya sudah dicatat. Kunci host yang berubah ditolak sampai admin mengonfirmasi kunci baru.

```bash
rdc machine scan-keys <machine>
```

`--dry-run` menampilkan hasil pemindaian tanpa mencatatnya. Konsol web menawarkan langkah yang sama dan menampilkan sidik jari untuk dikonfirmasi.

## Batasi alamat sumber

Bagian `access` pada konfigurasi menyimpan rentang IPv4 dan IPv6 yang diizinkan untuk kunci SSH, diatur untuk seluruh konfigurasi, per kunci, atau per mesin. Mesin lalu menerima sebuah kunci hanya dari alamat asal koneksi eksekutornya.

1. Daftarkan kunci dengan rentang milik eksekutor yang di-hosting:

   ```bash
   rdc config access add <key> --public-key "<key text>" --hosted-executor
   ```

   Kedua rentang itu adalah rentang alamat keluar eksekutor yang di-hosting menurut pengamatan, bukan daftar yang dipublikasikan, sehingga dapat berubah.

2. Tetapkan kunci ke sebuah mesin:

   ```bash
   rdc machine access set <machine> --key <key>
   ```

   `--ipv4`, `--ipv6`, dan `--clear-ranges` menyesuaikan rentang untuk mesin tersebut.

3. Tampilkan pratinjau, lalu tulis baris akses ke mesin:

   ```bash
   rdc machine access push <machine> --dry-run
   rdc machine access push <machine>
   ```

4. Baca baris yang berlaku dengan `rdc machine access show <machine>`.

`machine setup` menerapkan ulang baris akses, sehingga mesin yang dibangun ulang mendapatkan kembali pembatasannya.

## Push yang ditolak

| Kesalahan | Arti | Tindakan |
|---|---|---|
| `ACCESS_LOCKOUT` | Push akan memutus akses sesi SSH saat ini, karena alamatnya berada di luar rentang kunci yang dipakai. Tidak ada yang ditulis. | Tambahkan alamat saat ini ke rentang, atau lakukan push dari alamat yang diizinkan |
| `ACCESS_FILE_CHANGED` | Sementara itu, file di mesin sudah berubah. Tidak ada yang diterapkan. | Ulangi push |

## Terkait

- [Proxy & Eksekutor](/id/docs/proxy-and-executor)
- [Model Keamanan](/id/docs/security-model)
- [Konsol Web](/id/docs/web-console)
