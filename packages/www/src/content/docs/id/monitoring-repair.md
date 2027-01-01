---
title: "Pemantauan: Perbaikan"
description: "Terapkan perbaikan yang aman untuk temuan kesehatan mesin dan repositori, atur jendela pemeliharaan, dan atasi tabrakan challenge ACME."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: id
sourceHash: "c839e2225723c3cc"
---

# Pemantauan: perbaikan

`rdc machine health` hanya melaporkan. `rdc machine repair` menindaklanjuti temuan yang memiliki perbaikan aman, lalu memeriksa ulang mesin. Setiap perbaikan terlebih dahulu memastikan temuannya masih ada, sehingga proses kedua melaporkan tidak ada yang perlu dilakukan.

## Menjalankan perbaikan

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Jalankan dengan `--dry-run` untuk melihat daftar yang akan dijalankan.
2. Jalankan tanpa opsi itu untuk menerapkan perbaikan yang diizinkan secara default.
3. Baca pemeriksaan ulang di bagian akhir. Kode keluarnya `0` jika tidak ada yang tersisa, `1` jika masih ada peringatan atau item khusus operator, dan `2` jika masih ada temuan error atau kritis atau sebuah perbaikan gagal. Repair tidak pernah keluar dengan `3`.

Setiap tindakan ditulis ke journal mesin dengan tag `rediacc-repair` dan dicantumkan dalam array `actions` pada `--output json`.

## Kelas perbaikan

| Kelas | Perilaku |
|---|---|
| `auto-safe` | Berjalan secara default |
| `auto-with-backup` | Berjalan hanya dengan `--with-backup`, setelah snapshot berhasil; snapshot yang gagal membatalkan perbaikan |
| `operator-only` | Tidak pernah berjalan. Perintah menampilkan apa yang harus dijalankan secara manual |

Apa pun yang menghapus data bernama atau mengeluarkan uang bersifat `operator-only`.

| Temuan | Perbaikan |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, lalu prune kontainer yang berhenti, volume yang tidak terpasang ke kontainer mana pun (dangling), dan image yang tidak dipakai |
| `container.unhealthy`, `container.restart-loop` | Mulai ulang kontainer |
| Sebuah layanan Rediacc masih menjalankan versi yang sudah diganti (kodenya berakhiran `.binary.replaced`) | Mulai ulang layanan repositori yang terdampak (hanya pada jendela pemeliharaan) |
| `cert.expiry.near` | Mulai ulang proxy agar mencoba perpanjangan lagi |
| `acme.challenge.cname-shared` | Tambahkan record anchor ACME (lihat di bawah) |
| `repo.health.warning`, `repo.health.error` | Jalankan `repair()` milik repositori |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Ditampilkan sebagai perintah yang harus dijalankan |

Temuan tanpa perbaikan, seperti kegagalan SMART, suhu, memori, dan verifikasi cadangan yang gagal, hanya dilaporkan. Pruning tidak pernah menyentuh direktori home pengguna hub.

## Jendela pemeliharaan

Sebagian perbaikan hanya berjalan di dalam jendela pemeliharaan mesin, ditulis `HH:MM-HH:MM` dalam UTC (boleh melewati tengah malam). Mesin tanpa jendela tidak pernah menjalankannya sendiri.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` menjalankan perbaikan khusus jendela secara manual.

## Perbaikan repositori

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Perintah ini menjalankan fungsi `repair()` yang dideklarasikan Rediaccfile ([Layanan](/id/docs/services)), dengan kelas yang sama. `repair()` tanpa deklarasi bersifat `operator-only` dan hanya berjalan setelah konfirmasi atau dengan `--yes`. Kesehatan diperiksa lagi sesudahnya, dan kode keluar mengikuti tingkat akhir: `0` ok atau tanpa pemeriksaan, `1` peringatan, `2` error atau perbaikan gagal.

## Tabrakan challenge ACME

Record DNS wildcard berupa CNAME membuat setiap nama `_acme-challenge.<host>` mengikutinya, sehingga perpanjangan sertifikat saling bertabrakan. Perbaikannya menambahkan record TXT dengan nilai `rediacc-acme-anchor` pada setiap nama yang bertabrakan, memakai token Cloudflare milik proxy, lalu memulai ulang proxy. Record yang sudah ada tidak pernah diubah. Perbaikan ini juga berjalan saat `rdc machine infra push`.

Untuk delegasi yang disengaja, seperti `_acme-challenge.mail.example.com` yang menunjuk ke zona lain, cantumkan nama sertifikat di `ACME_DELEGATED_NAMES` dalam `config.env` milik proxy. Nama yang dicantumkan tidak pernah diberi anchor atau dilaporkan. Tanpa token Cloudflare yang dapat dipakai, delegasi membuat temuan bersifat `operator-only`. Jika pemeriksaan tidak dapat me-resolve sebuah nama, hasilnya adalah `acme.challenge.unknown` sebagai peringatan.

## Terkait

- [Pemantauan](/id/docs/monitoring)
- [Layanan](/id/docs/services)
- [Repositori](/id/docs/repositories)
