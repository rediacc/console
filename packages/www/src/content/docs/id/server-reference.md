---
title: "Referensi Server"
description: "Lokasi file repositori, layanan latar belakang yang menjaga repositori tetap berjalan, dan tugas sehari-hari di server Rediacc."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: id
sourceHash: "8a22892414c7dfef"
---

# Referensi Server

Halaman ini membahas apa yang ditawarkan server Rediacc saat sebuah tugas membutuhkan lebih dari perintah `rdc` sehari-hari: di mana file repositori berada, apa yang menjaga repositori tetap berjalan, dan cara melakukan tugas umum. Sebagian besar pekerjaan dilakukan dari workstation dengan `rdc`. Untuk desain keseluruhan, lihat [Arsitektur](/id/docs/architecture), dan untuk dua bagian Rediacc, [CLI dan agen server](/id/docs/cli-and-server-agent).

## Struktur direktori

Datastore menampung setiap repositori di mesin, secara default di `/mnt/rediacc`. File sebuah repositori hanya dapat dibaca selama repositori dipasang (mounted), dan shell yang dibuka dengan `rdc term connect my-app` dimulai di dalamnya. Setiap layanan memiliki foldernya sendiri:

```
{service}/
├── docker-compose.yml
├── Rediaccfile
└── data/
```

Image Docker, volume, dan data kontainer juga disimpan di dalam repositori, sehingga ikut terenkripsi dan ikut terbawa dalam cadangan dan fork.

## Layanan systemd

Agen Rediacc berjalan sebagai layanan latar belakang di mesin dan tidak perlu diperhatikan dalam operasi normal. Layanan ini:

- Menjalankan satu daemon Docker terisolasi untuk setiap repositori yang dipasang.
- Menjaga rute reverse proxy tetap sesuai dengan kontainer yang berjalan.
- Memasang repositori autostart saat boot dan, setiap beberapa menit, menjalankan ulang repositori autostart yang mati.

`rdc machine status server-1` menampilkannya, dan `rdc machine health server-1` melaporkan layanan yang tidak berjalan. Setelah upgrade, `rdc machine restart-services server-1` memindahkannya ke versi baru. Lihat [Autostart saat boot](/id/docs/services-autostart).

## Tugas umum

### Menjalankan perintah di kontainer

```bash
rdc repo exec my-app -c {container} -i -- bash
```

### Membuat ulang layanan setelah perubahan konfigurasi

Jalankan `rdc repo up` lagi dari workstation:

```bash
rdc repo up my-app
```

Kontainer yang berubah dibuat ulang. Di dalam shell repositori, `renet compose -- up -d`, yang dijalankan dari direktori berisi `docker-compose.yml`, melakukan hal yang sama untuk satu layanan.

### Mencari daemon yang menjalankan sebuah kontainer

```bash
rdc machine status server-1
```

Laporan ini mencantumkan setiap repositori beserta kontainernya. `rdc repo status my-app` mempersempitnya ke satu repositori.

### Membuat dan menjalankan repositori

1. Buat repositorinya. Repositori dienkripsi secara default:

   ```bash
   rdc repo create my-app -m server-1 --size 2G
   ```

2. Tambahkan `docker-compose.yml` dan sebuah `Rediaccfile` ke repositori.
3. Jalankan:

   ```bash
   rdc repo up my-app
   ```

## Tips

- Jalankan compose dari direktori yang berisi `docker-compose.yml`.
- Jangan pernah mengubah slot alamat sebuah layanan di `.rediacc.json` setelah deployment.
- Sesekali jalankan `rdc machine prune server-1 --dry-run` untuk menemukan sumber daya yang tertinggal.
- Ambil snapshot cadangan sebelum perubahan berisiko (`rdc backup snapshot`).
- Kehilangan kata sandi repositori berarti kehilangan datanya.

## Terkait

- [Referensi Server: Perintah](/id/docs/server-reference-commands)
- [Referensi Server: Penyimpanan](/id/docs/server-reference-storage)
- [Jaringan](/id/docs/networking)
- [Hub](/id/docs/hub)
