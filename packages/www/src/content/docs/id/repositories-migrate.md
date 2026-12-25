---
title: "Memigrasikan repositori"
description: "Lakukan migrasi langsung repositori ke mesin lain dengan waktu henti minimal, dan bersihkan sisa-sisa setelah operasi yang gagal."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: id
sourceHash: "b5faaa7a5979dccf"
---

# Memigrasikan repositori

`rdc repo migrate` memindahkan repositori dari satu mesin ke mesin lain saat repositori tetap berjalan. Waktu henti terbatas pada sinkronisasi terakhir, biasanya beberapa detik hingga beberapa menit, tergantung seberapa cepat data ditulis.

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
| `--checkpoint` | Tangkap dan pulihkan memori proses dengan CRIU |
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
