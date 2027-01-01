---
title: "Push dan pull delta"
description: "Transfer hanya blok repositori yang berubah antarmesin, menggunakan basis yang tidak dapat diubah yang ada di kedua sisi."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: id
sourceHash: "d8c930220364651e"
---

# Push dan pull delta

Jika basis yang sama dan tidak dapat diubah (immutable) ada di dua mesin, `rdc repo push` dan `rdc repo pull` hanya memindahkan blok yang berubah, bukan seluruh image terenkripsi. Repositori 1 GB dengan sedikit blok yang berubah hanya mentransfer beberapa megabyte.

## Delta otomatis

Dalam kasus normal tidak diperlukan flag. Setelah push penuh, CLI menyimpan image yang di-push sebagai basis yang tidak dapat diubah di kedua mesin dan mencatatnya. Push berikutnya untuk repositori tersebut hanya mengirim deltanya.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Push penuh ulang atas fork yang sudah ada memerlukan `--force`, karena tindakan itu mengganti seluruh image.

## Menetapkan basis

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` menyebut commit yang tidak dapat diubah dan ada di kedua mesin. Basis itu harus identik di kedua sisi, dan hal ini dijamin oleh commit atau fork `--immutable`.
- `--strategy <auto|physical|shared>` mengatur cara mendeteksi blok yang berubah. `auto` tepat untuk hampir semua kasus.
- `pull --force` menimpa repositori lokal yang sudah ada.

## Batasan

- Transfer delta hanya berfungsi antarmesin. Push ke penyimpanan objek cloud selalu mengirim image penuh.
- Basis harus ada di kedua mesin dan identik byte demi byte.

Lihat [tutorial transfer delta](/id/docs/tutorial-delta-transfer) untuk contoh yang dijalankan langsung.

## Terkait

- [Branching ala Git](/id/docs/repo-branching)
- [Memigrasikan repositori](/id/docs/repositories-migrate)
