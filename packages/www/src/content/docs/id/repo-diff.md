---
title: "rdc repo diff"
description: "Tampilkan perbedaan tingkat file ala git antara dua repositori hasil fork tanpa memasang atau menelusuri kedua pohon file secara manual."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: id
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` menampilkan file yang berubah antara dua repositori yang berkaitan: fork dan induknya, atau dua repositori apa pun yang di-fork dari leluhur yang sama. Perintah ini hanya membaca. Perintah ini berjalan di mesin, dan biayanya mengikuti jumlah data yang berubah, bukan ukuran repositori, sehingga repositori 1 GB dan 100 GB dengan perubahan yang sama memerlukan waktu yang sama.

## Kapan memakainya

- Melihat file mana yang disentuh agen AI di fork produksi sebelum perubahan digabungkan kembali.
- Setelah pemulihan, memastikan kumpulan file yang diharapkan sudah kembali dan tidak ada hal lain yang ikut berubah.
- Memeriksa penyimpangan yang menumpuk pada fork berumur panjang.

Kedua sisi harus memiliki leluhur fork yang sama, sehingga repositori yang tidak berkaitan tidak dapat dibandingkan.

## Menjalankan diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Ref posisional adalah target (sisi baru). `--base` adalah sisi lama, dan secara default memakai induk yang tercatat di konfigurasi lokal.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` berarti ditambahkan, `M` diubah, `D` dihapus, dan `R` diganti nama.

## Opsi

| Opsi | Keterangan |
|---|---|
| `--base <ref>` | Repositori pembanding |
| `--name-only` | Satu jalur per baris, tanpa huruf status |
| `--stat` | Perubahan byte dan blok per file, dengan total |
| `--content [path]` | Unified diff untuk satu file teks. File biner melaporkan `Binary files differ` |
| `--fast` | Lewati konfirmasi isi. Lebih cepat, tetapi file bisa dilaporkan berubah padahal tidak |
| `-o json` | Keluaran terstruktur untuk skrip dan agen |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Keluaran JSON

Hasilnya ada di `data` pada amplop standar ([referensi keluaran JSON](/id/docs/ai-agents-json-output)): hitungan `added`, `modified`, `deleted`, dan `renamed`, `total_bytes_changed`, serta array `entries`. Progres dikirim ke stderr, sehingga stdout tetap bersih untuk `jq`.

| Field entri | Keterangan |
|---|---|
| `status` | `A`, `M`, `D`, atau `R` |
| `path`, `old_path` | Jalur di sisi target. `old_path` muncul pada penggantian nama |
| `type` | `file`, `dir`, `symlink`, atau `other` |
| `old_size`, `size` | Ukuran dalam byte di setiap sisi |
| `bytes_changed`, `blocks_changed` | Jumlah data yang berubah, dibulatkan ke atas menjadi blok penuh |
| `content_changed` | Apakah isinya berubah, bukan hanya metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Perubahan metadata, disertai nilai lama dan baru jika true |
| `old_target`, `new_target` | Target symlink, untuk symlink yang berubah |

## Keterbatasan

- Penggantian nama hanya terdeteksi jika file yang sama mempertahankan identitasnya. Hapus lalu buat ulang tampil sebagai satu penghapusan ditambah satu penambahan.
- `--content` hanya menangani file teks.
- Sistem file yang sangat terfragmentasi membuat proses lebih lama meskipun hanya sedikit byte yang berubah.

## Terkait

- [Branching ala Git](/id/docs/repo-branching)
- [Repositori](/id/docs/repositories)
- [Git diff untuk image disk terenkripsi](/id/blog/git-diff-for-encrypted-disk-images)
