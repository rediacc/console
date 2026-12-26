---
title: "Referensi Server: Perintah"
description: "Perintah rdc untuk repositori, compose, daemon, proxy, status, checkpoint, dan pemeliharaan di server, serta beberapa perintah yang dijalankan di server itu sendiri."
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: id
sourceHash: "7cddf6671a5237c9"
---

# Referensi Server: Perintah

Setiap tugas server memiliki perintah `rdc` yang dijalankan dari workstation, menangani kredensial, dan menentukan mesinnya. Beberapa perintah dijalankan di server itu sendiri, di dalam Rediaccfile atau di shell root yang dibuka dengan `rdc term connect`. Jalankan perintah apa pun dengan `--help` untuk melihat semua flag. Untuk alur kerja, lihat [Referensi Server](/id/docs/server-reference).

## Repositori

| Tugas | Perintah |
|---|---|
| Daftar | `rdc repo list -m server-1` |
| Detail | `rdc repo status my-app` |
| Buat | `rdc repo create my-app -m server-1 --size 2G` |
| Jalankan (pasang, lalu `up()`) | `rdc repo up my-app` |
| Hentikan (`down()`) | `rdc repo down my-app` |
| Fork (siap dalam hitungan detik, berapa pun ukurannya) | `rdc repo fork my-app --tag {tag}` |
| Perbesar saat berjalan | `rdc repo expand my-app --size 4G` |
| Hapus beserta semua data | `rdc repo delete my-app` |

## Compose dan Docker

Di dalam Rediaccfile, `up()` dan `down()` menjalankan dan menghentikan layanan dengan `renet compose`, sebuah perintah agen Rediacc di server:

```bash
renet compose -- up -d
renet compose -- down
```

Dari workstation, baca log dan jalankan perintah di dalam kontainer dengan `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Jalankan compose dari direktori yang berisi `docker-compose.yml`.

## Status

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemon

Setiap repositori memiliki daemon Docker sendiri, yang dijalankan dan dihentikan bersama repositorinya:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

Di server, `sudo renet proxy status`, `sudo renet proxy routes`, dan `sudo renet proxy health` melaporkan proxy, rute-rutenya, dan kesehatan rute tersebut. Rute berasal dari label kontainer. Lihat [Jaringan](/id/docs/networking).

## Checkpoint

Checkpoint menyimpan keadaan kontainer yang sedang berjalan, sehingga fork atau pemulihan dapat melanjutkannya dari titik tersebut. Ambil checkpoint saat membuat fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

Fork melanjutkan proses yang tersimpan pada `rdc repo up` pertamanya. Image memori hanya dipulihkan jika tidak ada yang berjalan di disk sejak image itu diambil. Jika tidak, aplikasi dimulai dari disknya, dan rdc memberitahukannya. Lihat [Aturan Migrasi Langsung](/id/docs/rules-of-rediacc-criu).

## Cadangan

Gunakan `rdc backup snapshot` dan `rdc repo push` atau `rdc repo pull`. Perintah tersebut mengelola kredensial dan penentuan mesin. Lihat [Pencadangan & Pemulihan](/id/docs/backup-restore).

## Pemeliharaan

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox sistem file

Sesi shell yang dibuka ke sebuah repositori, dengan `rdc term connect my-app` atau `rdc vscode connect my-app`, dibatasi pada file repositori tersebut. Pembatasan ini diterapkan oleh server, tanpa perlu mengonfigurasi apa pun.

## Hub

`renet hub` menginstal dan mengelola lingkungan per pengguna di server. Lihat [Hub](/id/docs/hub).

## Terkait

- [Referensi Server](/id/docs/server-reference)
- [Referensi Server: penyimpanan](/id/docs/server-reference-storage)
- [CLI dan agen server](/id/docs/cli-and-server-agent)
