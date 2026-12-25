---
title: "Penyalinan Antarmesin"
description: "Push repositori ke mesin lain, tarik kembali, lihat apa yang ditinggalkan push, dan migrasikan repositori antarmesin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: id
sourceHash: "19df592b8f855896"
---

# Penyalinan Antarmesin

`rdc repo push` dan `rdc repo pull` menyalin repositori terenkripsi antara dua mesin yang sudah ada di konfigurasi, melalui SSH. Penyalinannya sendiri tidak melibatkan server akun maupun penyimpanan cloud. Kedua perintah memerlukan lisensi repositori yang valid, dan lisensi gratis sudah cukup ([Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations)). Untuk riwayat per titik waktu, gunakan [snapshot](/id/docs/backup-restore-snapshots).

Setiap perintah bekerja pada satu repositori, yang dirujuk dengan ref (`name`, `name:tag`, atau `name@machine`). Tidak ada bentuk untuk semua repositori sekaligus.

## Push

```bash
rdc repo push my-app --to server-1
```

Image disalin dengan GUID yang sama, jadi ini adalah cadangan atau migrasi, bukan fork. Untuk salinan yang independen, jalankan `rdc repo fork` terlebih dahulu lalu push fork tersebut. Push pertama membawa seluruh image. Push berikutnya hanya mengirim blok yang berubah terhadap image dasar yang disimpan, tanpa flag. Salinan tiba sebagai artefak cadangan, bukan repositori yang berjalan. Ubah menjadi repositori dengan:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opsi | Efek |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Tujuan. Nama penyimpanan ditolak |
| `--provision <provider>` | Buat target melalui penyedia cloud jika belum ada |
| `--checkpoint` | Buat checkpoint CRIU terlebih dahulu, untuk kontainer berlabel `rediacc.checkpoint=true` |
| `--force` | Timpa cadangan yang sudah ada |
| `--bwlimit <limit>` | Batas transfer, seperti `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Pilih image dasar atau strategi block-delta secara eksplisit |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Lepas (unmount) repositori jika sedang dipasang. Pull menolak menimpa repositori yang dipasang, kecuali repositori berbasis direktori.
2. Jalankan pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base`, dan `--strategy` sama seperti pada push.
3. Berikan `--up` untuk memasang dan men-deploy dalam perintah yang sama, atau jalankan `rdc repo up` sesudahnya.

## Melihat yang ditinggalkan push

```bash
rdc repo list --machine server-1
```

Salinan muncul dengan namanya sendiri. Baris kedua dengan GUID mentah adalah image dasar yang disimpan agar push berikutnya bersifat inkremental. `rdc backup list --machine <machine>` hanya membaca folder `hot/` dan `cold/` dari proses terjadwal, sehingga tidak menampilkan salinan hasil push.

## Migrasi

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrasi mentransfer dalam dua fase, penyalinan massal saat repositori berjalan dan penghentian singkat untuk delta. Migrasi memindahkan repositori, sehingga image sumber dihapus sesudahnya. Berikan `--keep-source` untuk mempertahankannya. Push tidak mengubah sumber.

| Opsi | Efek |
|--------|--------|
| `--provision <provider>` | Buat target melalui penyedia seperti `hetzner` atau `linode` |
| `--checkpoint` | Pindahkan juga memori proses |
| `--skip-dns` | Lewati pembaruan catatan DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Sama seperti pada push |

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Unduh Cadangan](/id/docs/backup-download)
- [Repositori](/id/docs/repositories)
