---
title: "Menggabungkan dan membersihkan commit"
description: "Gabungkan satu fork atau commit ke yang lain tanpa mengubah repositori aktif, lalu bersihkan commit yang tak terjangkau dan periksa ref."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: id
sourceHash: "825a40ffd0b50bf9"
---

# Menggabungkan dan membersihkan commit

`rdc repo merge` memasukkan commit atau fork sumber ke fork kerja tujuan. Hasilnya dibangun dalam sebuah salinan, lalu salinan itu menggantikan tujuan, sehingga penggabungan yang terputus membiarkan tujuan asli tetap utuh. `rdc repo gc` dan `rdc repo admin fsck` menjaga penyimpanan commit tetap rapi. Untuk model di balik commit dan branch, lihat [Branching ala Git](/id/docs/repo-branching).

## Penggabungan

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opsi | Keterangan |
|---|---|
| `--from <source>` | Commit atau fork sumber. Wajib |
| `--force` | Matikan dulu tujuan yang sedang dipasang atau berjalan, lalu gabungkan. Tanpa opsi ini, tujuan seperti itu ditolak |
| `--resolve <ours\|theirs>` | Penggabungan tiga arah per file. File yang berubah di kedua sisi mempertahankan versi tujuan (`ours`) atau mengambil versi sumber (`theirs`) |
| `--base <guid>` | Leluhur bersama untuk penggabungan tiga arah. Default: induk commit sumber, atau commit tujuan saat ini |

Tanpa `--resolve`, penggabungan mengambil seluruh image sumber, sehingga tujuan menjadi sama dengan sumber. Dengan `--resolve`, file yang berubah hanya di satu sisi diambil dari sisi itu, dan file yang berubah di kedua sisi mengikuti flag. Path yang berkonflik dilaporkan:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Penyelesaian konflik bekerja pada file utuh. Tidak ada hunk tingkat baris atau penanda konflik.

## Membersihkan commit yang tak terjangkau

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Sebuah commit terjangkau jika ujung branch atau `HEAD` mengarah kepadanya lewat rantai induk. `gc` menampilkan commit di mesin yang tidak dijangkau ref mana pun dan hanya menghapusnya dengan `--apply`. Commit yang sedang dipasang atau fork kerja tidak pernah dibersihkan. Data yang telah digantikan oleh promote juga tidak pernah dibersihkan: `gc` mencantumkan entri `pre-promote-` ini secara terpisah, dan `rdc repo delete <name>:pre-promote-<date>` menghapus entri yang sudah tidak diperlukan. Selalu tulis bagian setelah titik dua: tanpanya, nama itu berarti aplikasi itu sendiri. Perintah lalu ditolak selama konfigurasi memuat fork dari aplikasi tersebut, dan jika tidak, perintah itu menghapus aplikasinya.

## Memeriksa ref

```bash
rdc repo admin fsck -m server-1
```

`fsck` hanya membaca. Perintah ini melaporkan ref menggantung (branch atau `HEAD` yang menunjuk ke commit yang tidak ada di mesin) dan commit yatim atau orphan (commit yang tidak dijangkau ref mana pun). Untuk menghapus commit yatim, lihat dulu pratinjau `rdc repo gc -m server-1`, lalu tambahkan `--apply`.

## Terkait

- [Branching ala Git](/id/docs/repo-branching)
- [rdc repo diff](/id/docs/repo-diff)
