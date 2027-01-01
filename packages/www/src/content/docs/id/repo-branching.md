---
title: "Branching ala Git"
description: "Perlakukan fork seperti commit git: bekukan fork menjadi commit yang tidak dapat diubah, beri nama branch, checkout commit menjadi fork yang dapat ditulis, dan telusuri riwayat."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: id
sourceHash: "bc3cbc366cf18cbc"
---

# Branching ala Git

Rediacc mengubah fork instan menjadi riwayat seperti git. **Commit** adalah fork yang dibekukan, stabil hingga tingkat byte, yang menolak dipasang. **Branch** adalah nama yang menunjuk ke sebuah commit. `rdc repo checkout` mengubah commit kembali menjadi fork yang dapat ditulis, dan `rdc repo merge` menggabungkan dua garis riwayat.

Mesin menyimpan commit. Konfigurasi CLI lokal menyimpan nama branch, `HEAD`, dan reflog, pemisahan yang sama seperti yang dilakukan git antara object dan ref.

## Kapan memakainya

- Bekukan fork yang layak disimpan, misalnya hasil proses agen AI di fork dari produksi, lalu beri nama.
- Lakukan commit sebelum migrasi berisiko agar ada titik rollback yang tidak dapat berubah.
- Bandingkan dua commit apa pun dengan [`rdc repo diff`](/id/docs/repo-diff).
- Gabungkan kembali hasil kerja yang sudah ditinjau dengan [`rdc repo merge`](/id/docs/repo-branching-merge).

`rdc repo fork` biasa sudah cukup untuk salinan sekali pakai. Commit berguna jika sebuah keadaan layak diberi nama atau dikirim.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork harus dalam keadaan dipasang. Commit mencatat pesan, penulis, waktu, dan induk, sedangkan fork kerja berlanjut tanpa perubahan. Commit pada repositori yang tidak dapat diubah ditolak: checkout dulu menjadi fork yang dapat ditulis.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

Perintah ini hanya mencatat nama di konfigurasi lokal. Fork memerlukan sedikitnya satu commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Bentuk pertama melakukan checkout commit berdasarkan GUID lengkapnya, yang dicetak oleh `rdc repo commit`. GUID yang dipendekkan tidak ditemukan. Dengan `--from`, argumen pertama adalah nama branch pada fork kerja tersebut. Checkout hampir seketika pada ukuran repositori berapa pun.

## Menelusuri riwayat

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` membaca rantai induk yang dicatat saat commit tanpa memasang apa pun, dari yang terbaru. Hasil JSON memiliki `success`, `start`, dan array `entries`. Setiap entri memiliki `guid`, `parent`, `immutable`, serta, jika diisi, `message`, `author`, dan `committed_at`.

## Fork yang tidak dapat diubah

`rdc repo fork --immutable` membuat fork beku dalam satu langkah, tanpa commit terpisah. Ini berguna sebagai basis yang harus identik di dua mesin untuk [transfer delta](/id/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Batasan

- Nama branch, `HEAD`, dan reflog berada di konfigurasi lokal, bukan di mesin. Push sebuah commit mengirim commit-nya, bukan nama branch.
- Commit tidak dapat dipasang. Lakukan checkout untuk menjalankan atau mengeditnya.
- Riwayat adalah satu rantai induk tunggal. `log` berhenti pada commit yang metadatanya tidak ada di mesin yang ditanyai.

## Terkait

- [Menggabungkan dan membersihkan commit](/id/docs/repo-branching-merge)
- [Push dan pull delta](/id/docs/repo-branching-delta)
- [rdc repo diff](/id/docs/repo-diff)
- [Repositori](/id/docs/repositories)
- [Tutorial branching](/id/docs/tutorial-branching)
