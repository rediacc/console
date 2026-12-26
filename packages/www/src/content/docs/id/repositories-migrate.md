---
title: "Memigrasikan repositori"
description: "Pindahkan repositori ke mesin lain dengan waktu henti singkat, dan bersihkan sisa-sisa setelah operasi yang gagal."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: id
sourceHash: "43077971f9f377e3"
---

# Memigrasikan repositori

`rdc repo migrate` memindahkan repositori dari satu mesin ke mesin lain. Salinan pertama dibuat saat aplikasi berjalan. Lalu aplikasi berhenti, perubahan sejak salinan pertama menyusul, dan aplikasi dimulai di mesin baru. Waktu henti terdiri dari penghentian aplikasi, salinan terakhir itu, dan proses mulai di mesin baru, biasanya beberapa detik hingga beberapa menit.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Jalannya migrasi

1. **Penyalinan awal.** Data ditransfer selagi repositori tetap berjalan di sumber.
2. **Peralihan.** Repositori berhenti di sumber, putaran terakhir menyinkronkan sisa perubahan, lalu repositori dijalankan di target.
3. **Pengalihan.** Perutean diarahkan ke mesin baru dan DNS diperbarui, kecuali jika `--skip-dns` diberikan.

Secara default, image sumber dihapus setelah pemindahan berhasil. Berikan `--keep-source` untuk mempertahankannya.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opsi

| Opsi | Deskripsi |
|---|---|
| `--to <place>` | Mesin atau klaster tujuan |
| `--provision <provider>` | Sediakan target lebih dulu melalui penyedia cloud, misalnya `hetzner` atau `linode` |
| `--checkpoint` | Untuk saat ini tidak diterima. Di mesin tujuan, aplikasi dimulai dari awal dari disknya |
| `--bwlimit <limit>` | Batas transfer, misalnya `12.5M`, `12Mi`, atau `100Mbps` |
| `--skip-dns` | Biarkan record DNS tidak berubah |
| `--keep-source` | Pertahankan image sumber setelah pemindahan berhasil |
| `--delta-base <guid>`, `--strategy <strategy>` | Kendali lanjutan atas delta peralihan. Lihat [transfer delta](/id/docs/repo-branching-delta) |

## Push atau migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operasi | Salin | Pindah |
| Sumber setelahnya | Tidak berubah | Dihapus kecuali dengan `--keep-source` |
| Waktu henti | Tidak ada | Peralihan singkat |
| Pembaruan DNS | Tidak | Ya, kecuali dengan `--skip-dns` |
| Penggunaan umum | Cadangan, klon staging | Penggantian mesin |

## Membersihkan sisa-sisa

Setelah menghapus repositori atau pulih dari operasi yang gagal, direktori mount dan file kunci yang tidak terpakai lagi dapat tertinggal. Tampilkan pratinjau dulu, lalu hapus:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Hanya sumber daya tanpa image repositori yang cocok yang dihapus, dan direktori mount yang tidak kosong tidak pernah dihapus. Lihat [Pruning](/id/docs/pruning) untuk daftar opsi lengkap.

## Terkait

- [Repositori](/id/docs/repositories)
- [Tutorial migrasi langsung](/id/docs/tutorial-live-migration)
- [Panduan migrasi](/id/docs/migration)
