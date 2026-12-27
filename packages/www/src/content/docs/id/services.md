---
title: Layanan
description: >-
  Deploy dan kelola layanan dalam kontainer dengan Rediaccfile: start, stop,
  operasi massal, dan aturan compose yang diikuti setiap layanan.
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: id
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Layanan

Layanan adalah kontainer yang dijalankan sebuah repositori. **Rediaccfile**, skrip Bash di dalam repositori, menentukan cara layanan dijalankan dan dihentikan, dan `renet compose`, perintah agen Rediacc di mesin, menjalankannya pada daemon Docker milik repositori sendiri.

## Rediaccfile

Rediaccfile bernama `Rediaccfile` atau `rediaccfile` dan berada di root repositori atau di subdirektori tingkat pertama. Direktori tersembunyi dilewati. File ini di-source, sehingga fungsinya berbagi satu shell dan melihat variabel lingkungan yang diekspor.

| Fungsi | Dijalankan saat | Jika gagal |
|---|---|---|
| `up()` | Repositori dijalankan | Kegagalan di root menghentikan semuanya. Kegagalan di subdirektori dicatat dan sisanya dilanjutkan |
| `down()` | Repositori dihentikan | Diupayakan sebaik mungkin: setiap Rediaccfile dicoba |
| `health()` | Pemeriksaan kesehatan dijalankan | Kode keluar `0` ok, `1` peringatan, `2` kesalahan, `75` masih pemanasan |
| `repair()` | `rdc repo repair` | Memperbaiki apa yang dilaporkan `health()` miliknya |

Setiap fungsi bersifat opsional. File minimal:

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Gunakan `renet compose --`, bukan `docker compose`: perintah ini menerapkan jaringan host, menetapkan IP, dan menambahkan label yang dibutuhkan proxy, dan `docker compose` biasa ditolak. Jangan gunakan `sudo docker`: `sudo` membuang `DOCKER_HOST`, dan Rediacc memblokirnya.

### Urutan dan tata letak

`up` menjalankan root lebih dulu, lalu subdirektori dari A ke Z. `down` menjalankan subdirektori dari Z ke A, lalu root. Kelompok layanan yang independen masing-masing mendapat subdirektori dengan Rediaccfile dan file compose sendiri.

### Lingkungan

| Variabel | Keterangan |
|---|---|
| `REDIACC_WORKING_DIR` | Jalur mount repositori |
| `REDIACC_REPOSITORY` | GUID repositori |
| `REDIACC_NETWORK_ID` | Pengenal lingkungan terisolasi milik repositori |
| `DOCKER_HOST` | Daemon Docker milik repositori sendiri |
| `{SERVICE}_IP` | Alamat setiap layanan, seperti `POSTGRES_IP` |

Kesehatan, perbaikan, batas waktu, dan perilaku saat penghentian dijelaskan di [Siklus hidup Rediaccfile](/id/docs/services-lifecycle).

## Menjalankan dan menghentikan

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` memasang repositori jika perlu, menjalankan daemon Docker-nya, membuat peta layanan dari file compose, dan menjalankan `up()` di setiap Rediaccfile. Keluarannya lalu menampilkan rute proxy untuk setiap layanan, dan domain kustom muncul sebagai URL utama.

| Flag | Berlaku untuk | Keterangan |
|---|---|---|
| `--no-start` | `up` | Pasang dan siapkan tanpa menjalankan `up()` |
| `--no-wait` | `up` | Selesai begitu kontainer menyala. Pemeriksaan kesehatan diselesaikan di latar belakang |
| `--unmount` | `down` | Sekaligus hentikan daemon Docker dan lepas (unmount) repositori |
| `--skip-router-restart` | keduanya | Jangan perbarui rute proxy |

Setelah `up()`, setiap layanan HTTP diperiksa sampai menerima koneksi, sehingga permintaan pertama tidak mendapat 502 dari proxy. Pemeriksaan ini berhenti mencoba setelah 15 detik, dan `--no-wait` melewatinya.

## Operasi massal

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` juga menghentikan fork. `up --all` menjalankan fork hanya dengan `--include-forks`, dan menyebut setiap fork yang dilewatinya beserta perintah untuk menjalankannya.

| Flag | Keterangan |
|---|---|
| `--include-forks` | Hanya `up`: jalankan juga fork |
| `--dry-run` | Tampilkan apa yang akan terjadi |
| `--parallel` | Hanya `up`: jalankan operasi secara paralel |
| `--concurrency <n>` | Hanya `up`: jumlah maksimum operasi bersamaan (default 3) |

## Rahasia di compose

Jangan simpan kredensial asli di file compose dan file `.env` di dalam repositori, karena fork mewarisinya. [Rahasia repositori](/id/docs/repositories-secrets) disuntikkan saat deploy dan tidak disalin ke fork.

## Terkait

- [Siklus hidup Rediaccfile](/id/docs/services-lifecycle): kesehatan, perbaikan, batas waktu
- [Hak istimewa dan capability](/id/docs/services-privileges)
- [Jaringan layanan](/id/docs/services-networking)
- [Autostart saat boot](/id/docs/services-autostart)
- [Jaringan](/id/docs/networking) dan [CLI dan agen server](/id/docs/cli-and-server-agent)
