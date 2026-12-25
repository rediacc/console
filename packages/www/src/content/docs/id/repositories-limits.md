---
title: "Batas sumber daya repositori"
description: "Batasi memori, CPU, I/O disk, dan jumlah proses sebuah repositori, serta beri volume RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: id
sourceHash: "80b5e823cf4a4121"
---

# Batas sumber daya repositori

Secara default sebuah repositori tidak memiliki batas memori, CPU, atau I/O, sehingga satu repositori yang sibuk dapat mengambil sumber daya dari host dan dari setiap repositori lain di atasnya. Batas berlaku untuk repositori secara keseluruhan: kontainernya, `up()` dan `down()` di Rediaccfile-nya, serta volume RAM-nya.

## Menetapkan batas

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Arti |
|---|---|
| `--memory-max` | Batas memori (`10G`). Saat batas tercapai, salah satu kontainer repositori dimatikan oleh OOM killer dan tidak ada yang di luar repositori yang terkena |
| `--memory-high` | Titik pelambatan di bawah batas; di atas titik ini memori diambil kembali dengan lebih agresif |
| `--cpu-max` | Batas CPU dalam core (`4`, `2.5`) atau persentase (`250%`) |
| `--io-max` | Batas disk: kombinasi apa pun dari `rbps=`, `wbps=` (byte per detik), `riops=`, `wiops=` (operasi per detik) |
| `--pids-max` | Batas jumlah proses |
| `--ram-volume` | Ukuran volume RAM (lihat di bawah) |
| `--clear-limits` | Hapus setiap batas dan volume RAM |
| `--force` | Izinkan batas memori di bawah pemakaian repositori saat ini |

- Nilai `max` menghapus satu batas, misalnya `--memory-max max` atau `--io-max wbps=max`.
- Perubahan langsung berlaku pada repositori yang sedang berjalan, tanpa restart.
- Saat batas tercapai, hanya kontainer yang memiliki proses terbesar yang dimatikan. Kontainer lain dan semua repositori lain tetap berjalan.
- `rdc machine status` menampilkan pemakaian memori terhadap batas, penghentian oleh OOM killer, dan volume RAM, serta menyebut setiap repositori yang tidak memiliki batas memori.

## Siapa yang dapat mengubah batas

Kontainer repositori, Rediaccfile, dan sesi terminalnya tidak dapat membaca maupun mengubah batasnya. Agen AI yang mengubah batas sebuah repositori grand memerlukan `REDIACC_ALLOW_GRAND_REPO`, sama seperti untuk izin path. Fork tidak memerlukan apa pun.

Fork mewarisi batas dan volume RAM induknya, sehingga fork dari repositori yang dibatasi tidak pernah berjalan tanpa batas.

## Volume RAM

`--ram-volume 8G` memberi repositori disk RAM di `.ram` di dalam mount-nya. Kontainer mengikat path di dalamnya seperti path repositori biasa, misalnya `./.ram/data:/var/lib/data`.

Halaman memorinya dihitung ke dalam batas memori, sehingga batas harus tetap minimal 1 GB di atas ukuran volume. `--memory-max 10G --ram-volume 8G` diterima, dan `--memory-max 8G --ram-volume 8G` ditolak.

| Peristiwa | Yang hilang |
|---|---|
| `repo down --unmount`, reboot terencana | Apa pun yang tidak disimpan oleh `down()` |
| Crash, listrik padam, reboot tak terencana | Semua sejak `down()` terakhir |
| Cadangan atau fork | Volume ini bukan bagian dari image. `up()` pada fork memulihkan data dari simpanan terakhir induknya |

Selama volume terpasang, `up()` dan `down()` menerima `REDIACC_RAM_DIR`. Polanya: di `up()`, pulihkan data tersimpan ke `$REDIACC_RAM_DIR` hanya jika `$REDIACC_RAM_DIR/.restored` tidak ada, lalu buat penanda tersebut. Di `down()`, hentikan layanan, lalu salin data dari volume RAM ke direktori simpanan di repositori.

## Egress fork

`--egress <policy>` menetapkan apa yang boleh dijangkau sebuah fork di jaringan: `none`, `registry`, `open`, atau daftar host yang dipisahkan koma. `--egress-shells bound|exempt` memilih apakah shell terminal dan VS Code mengikuti kebijakan itu.

## Terkait

- [Repositori](/id/docs/repositories)
- [Penyimpanan dan ukuran repositori](/id/docs/repositories-storage)
- [Layanan](/id/docs/services)
