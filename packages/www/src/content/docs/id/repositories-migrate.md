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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

Aplikasi pindah bersama fork-nya. Semuanya disalin lebih dulu, selagi masih berjalan. Lalu masing-masing berhenti, pindah, dan dimulai satu per satu, dengan aplikasi lebih dulu. Jika disk dienkripsi dan konfigurasi tidak menyimpan kata sandinya, kata sandi diminta sebelum apa pun disalin.

Kedua mesin memerlukan versi Rediacc yang mengenal pemindahan ini. Jika salah satunya memakai versi yang lebih lama, tidak ada yang disalin, dan perintah menyebutkan mesin yang harus diperbarui: `rdc machine setup <machine>`.

## Disk lama

Mesin lama menyimpan disk setiap aplikasi selama setidaknya 7 hari sejak aplikasi itu dimulai di mesin baru. Disk disimpan lebih lama jika mesin lama dimatikan di antaranya, karena hanya jam saat mesin itu menyala yang dihitung. Tidak ada yang dijalankan dari disk itu. `rdc repo deleted list` menampilkannya beserta waktu paling cepat disk itu dihapus. Dengan `--keep-source`, disk itu tetap ada sampai seseorang menghapusnya, di terminal: `rdc repo delete my-app@server-1 --now`.

Untuk memindahkan aplikasi kembali beserta semua yang ditulis sejak itu, gunakan perintah yang sama ke arah sebaliknya. Hal ini bisa langsung dilakukan. Selama disk lama masih ada, hanya perbedaannya yang dikirim:

```bash
rdc repo migrate my-app --to server-1
```

Disk lama hanya dibaca untuk itu. Waktu penghapusannya tidak berubah, sehingga mesin lama kemudian memiliki dua disk aplikasi tersebut: yang sedang dipakai, dan yang lebih lama. `rdc repo deleted list` menyebutkan keduanya. Orang di terminal menghapus yang lebih lama dengan `rdc repo delete my-app@server-1 --old-disk`. Sebelum itu, aplikasi tidak dapat dihapus atau dipindahkan pergi lagi.

Untuk memakai disk lama apa adanya, tanpa apa yang ditulis sejak itu, hapus dulu aplikasi di mesin baru, agar tidak pernah ada dua salinannya yang menerima data baru secara bersamaan, lalu kembalikan disk lama:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikasi yang memiliki fork disebut beserta tag-nya dalam perintah hapus, di sini `my-app:latest@server-2`.

## Ketika pemindahan terputus

Perintah menyebutkan di mana aplikasi dan setiap fork berada: di mesin lama, di mesin baru, atau berhenti di tengah jalan dengan datanya lengkap. Di samping masing-masing tercantum perintah untuk melanjutkan. Pada umumnya perintah itu adalah `rdc repo migrate` yang sama sekali lagi, yang bertanya kepada kedua mesin dan melanjutkan dari titik pemindahan berhenti. `rdc repo status my-app` juga menyebutkan pemindahan yang masih terbuka, beserta kedua jalan selanjutnya: perintah untuk menyelesaikannya dan perintah untuk membatalkannya.

Untuk membatalkan pemindahan selagi aplikasi masih di mesin lama, sebutkan target yang sama dengan `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikasi tetap di tempatnya, dan salinan yang menunggu di target dihapus. Perintah itu juga menyebutkan mana di antara aplikasi dan fork-nya yang berjalan. Jika pemindahan terputus, aplikasi atau fork yang sudah berhenti sebelum pemindahan tetap berhenti. Sesaat setelah terputus, mesin mungkin masih memulai aplikasi kembali: perintah lalu meminta Anda mengulanginya beberapa menit lagi. Pembatalan pemindahan yang sudah berjalan lebih jauh ditolak, disertai perintah untuk menyelesaikannya. `--abandon` juga berfungsi untuk aplikasi yang sementara itu sudah dihapus di mesin lamanya. Pemindahan seperti itu hanya dapat dibatalkan oleh manusia, dan hanya selama mesin lama membuktikan bahwa disk-nya masih utuh di sana.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opsi

| Opsi | Deskripsi |
|---|---|
| `--to <place>` | Mesin atau klaster tujuan |
| `--provision <provider>` | Sediakan target lebih dulu melalui penyedia cloud, misalnya `hetzner` atau `linode` |
| `--checkpoint` | Tidak diterima di versi ini. Aplikasi dimulai dari disknya |
| `--bwlimit <limit>` | Batas transfer, misalnya `12.5M`, `12Mi`, atau `100Mbps` |
| `--skip-dns` | Biarkan record DNS tidak berubah |
| `--keep-source` | Simpan disk lama sampai seseorang menghapusnya. Tanpa opsi ini, disk dihapus setelah setidaknya 7 hari |
| `--abandon` | Batalkan pemindahan yang terputus, selagi aplikasi masih di mesin lama |
| `--delta-base <guid>`, `--strategy <strategy>` | Kendali lanjutan atas delta peralihan. Lihat [transfer delta](/id/docs/repo-branching-delta) |

## Push atau migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operasi | Salin | Pindah |
| Sumber setelahnya | Tidak berubah | Dihentikan, disknya disimpan setidaknya 7 hari, atau dengan `--keep-source` sampai seseorang menghapusnya |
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
