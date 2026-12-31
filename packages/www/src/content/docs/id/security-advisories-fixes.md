---
title: "Advisory Keamanan: Pemeriksaan dan Perbaikan"
description: "Pemeriksaan paparan dan strategi perbaikan yang ditawarkan agen untuk repositori yang terdampak, pengaruh masing-masing pada data, dan pertanyaan yang diajukan sebelum fork uji perbaikan."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15.1
language: id
sourceHash: "3d13867263b71051"
---

# Advisory keamanan: pemeriksaan dan perbaikan

Pemeriksaan paparan menyatakan apakah sebuah repositori terdampak. Strategi di bawah ini adalah perbaikan yang ditetapkan untuk repositori terdampak, masing-masing dengan keterangan data yang hilang. Kartu pertanyaan yang menawarkannya di agen dan persetujuan admin tim atas suatu perbaikan ([Advisory keamanan](/id/docs/security-advisories#approvals)) masih direncanakan dan belum terpasang: saat ini sebuah strategi dijalankan dengan perintah `rdc` yang disebutkannya.

## Pemeriksaan paparan

```bash
rdc advisory check RDC-2026-0001 my-app@server-1
```

Pemeriksaan ini menjalankan probe milik advisory terhadap kontainer, tanpa memanggil model. Probe membaca versi, nilai lingkungan, kecocokan konfigurasi, atau paparan sebuah kontainer, hanya memakai binary yang ada dalam daftar yang diizinkan, dan tanda tangannya diverifikasi terlebih dahulu. Setiap kontainer mendapat satu hasil penilaian.

| Hasil | Arti |
|---|---|
| Exposed | Terdampak dan dapat dijangkau |
| Vulnerable, unreachable | Terdampak tetapi tidak dapat dijangkau |
| Unaffected | Tidak terdampak |
| Unknown | Tidak dapat dibaca; tidak pernah dianggap aman |

Perintah keluar dengan kode `1` jika ada repositori yang tidak dapat dibaca.

## Strategi

| Strategi | Yang terjadi | Kehilangan data |
|---|---|---|
| Uji pada fork, lalu terapkan di tempat | Perbaikan dijalankan pada fork dulu, lalu pada repositori setelah snapshot. Disarankan | Tidak ada jika berhasil. Rollback menghilangkan penulisan yang dilakukan sesudahnya |
| Di tempat dengan snapshot | Snapshot, terapkan, verifikasi. Untuk kenaikan versi tingkat patch | Rollback menghilangkan penulisan yang dilakukan sesudahnya |
| Perbaiki pada fork, lalu promote | Fork di-promote dan data lama disimpan sebagai fork cadangan | Penulisan antara fork dan promote |
| Promote dengan pembekuan penulisan | Penulisan dibekukan, fork terakhir diperbaiki dan di-promote, lalu penulisan berlanjut | Tidak ada. Waktu henti sama dengan lama pembekuan |
| Promote dengan penyusulan perubahan | Perubahan sejak fork digabungkan sebelum promote | Mungkin, karena penggabungan bekerja pada file. Tidak untuk repositori dengan volume database; saat ini belum ada yang mencegahnya |
| Blue-green dengan pengalihan rute | Lalu lintas dialihkan ke fork yang sudah diperbaiki dan dapat segera dikembalikan | Penulisan yang tidak terlihat oleh fork |
| Canary | Sebagian lalu lintas sesuai bobot diarahkan ke image yang sudah diperbaiki lebih dulu. Hanya untuk repositori klaster | Tidak ada |
| Cadangkan dulu | Cadangkan, terapkan di tempat, pulihkan jika gagal | Pemulihan menghilangkan penulisan yang dilakukan sesudahnya |
| Mitigasi tanpa upgrade | Perubahan konfigurasi menghilangkan pemicunya | Ketersediaan, bukan data |
| Lewati, tunda, atau terima risiko | Status kasus berubah disertai alasan | Tidak ada |

## Sebelum fork uji perbaikan

Direncanakan: agen akan mengajukan dua pertanyaan sebelum membuat fork untuk uji perbaikan, dengan menyarankan pilihan yang paling sempit, dan menampilkan prompt perbaikannya secara hanya baca di obrolan sebagai "Prompt dari Rediacc, revisi N". Sampai saat itu, keduanya diatur secara manual:

1. **Egress jaringan** fork: fork baru mendapat `registry`, sehingga fork itu sendiri tidak menjangkau apa pun di luar dan hanya daemon Docker-nya yang mengunduh image. Fork itu sendiri tetap dapat mencari nama host melalui server nama mesinnya, dan `none` juga mengakhiri hal itu. `rdc repo policy set <fork> --egress` mengatur `none`, `registry`, `open`, atau daftar host (fork menjangkau host yang dicantumkan), lihat [Egress fork](/id/docs/repositories-limits#fork-egress).
2. **Pemasangan data (mount)**: `rdc repo fork --read-only` menjalankan kontainer fork dengan akses hanya baca ke datanya.

## Memilih

- Utamakan uji pada fork jika repositori menyimpan data yang tidak dapat dibuat ulang.
- Gunakan pembekuan penulisan jika tidak boleh ada penulisan yang hilang dan waktu henti singkat dapat diterima.
- Gunakan mitigasi jika belum ada versi yang sudah diperbaiki.

## Terkait

- [Advisory keamanan](/id/docs/security-advisories)
- [Fork](/id/docs/repositories)
- [Pencadangan dan pemulihan](/id/docs/backup-restore)
