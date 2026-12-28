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
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Penyalinan Antarmesin

`rdc repo push` dan `rdc repo pull` menyalin repositori terenkripsi antara dua mesin yang sudah ada di konfigurasi, melalui SSH. Penyalinannya sendiri tidak melibatkan server akun maupun penyimpanan cloud. Kedua perintah memerlukan lisensi repositori yang valid, dan lisensi gratis sudah cukup ([Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations)). Untuk riwayat per titik waktu, gunakan [snapshot](/id/docs/backup-restore-snapshots).

Setiap perintah bekerja pada satu repositori, yang dirujuk dengan ref (`name`, `name:tag`, atau `name@machine`). Tidak ada bentuk untuk semua repositori sekaligus.

## Fork di mesin lain

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Perintah ini membuat fork sementara, mengirimnya ke `server-1`, menghapus fork sementara itu dari mesin pertama, lalu menjalankan salinannya di sana. Konfigurasi mencatatnya sebagai `my-app-server-1:staging`. Tanpa `--up`, salinan tidak dijalankan.

- Aplikasi asli tetap berjalan dan tidak diubah.
- Semua data aplikasi ikut terbawa, termasuk kata sandi yang tersimpan. Batas sumber daya tidak ikut.
- Jika proses terputus, jalankan lagi perintah yang sama. Proses akan dilanjutkan dari titik terakhir.

Jika `server-1` tidak memiliki domain, salinan tidak memiliki alamat publik. Untuk memberinya alamat:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

Image disalin dengan GUID yang sama, jadi ini adalah cadangan atau migrasi, bukan fork. Untuk salinan yang independen, [buat fork di mesin lain](#a-fork-on-another-machine). Push pertama membawa seluruh image. Push berikutnya hanya mengirim blok yang berubah terhadap image dasar yang disimpan, tanpa flag. Salinan tiba sebagai artefak cadangan, bukan repositori yang berjalan. Ubah menjadi repositori dengan:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opsi | Efek |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Tujuan. Nama penyimpanan ditolak |
| `--provision <provider>` | Buat target melalui penyedia cloud jika belum ada |
| `--checkpoint` | Tidak diterima di versi ini. Aplikasi dimulai dari disknya |
| `--force` | Timpa cadangan yang sudah ada |
| `--bwlimit <limit>` | Batas transfer, seperti `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Pilih image dasar atau strategi block-delta secara eksplisit |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Lepas (unmount) repositori jika sedang dipasang. Pull menolak mengganti repositori yang sedang digunakan, termasuk repositori berbasis direktori.
2. Jalankan pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base`, dan `--strategy` sama seperti pada push.
3. Berikan `--up` untuk memasang dan men-deploy dalam perintah yang sama, atau jalankan `rdc repo up` sesudahnya.

## Ketika salinan di tujuan mungkin lebih baru

Push atau pull hanya mengganti salinan di tujuan jika salinan itu adalah keadaan yang lebih lama dari yang dikirim. Setiap penyegaran biasa termasuk seperti ini, dan tidak ada yang ditanyakan.

| Salinan di tujuan | Yang terjadi |
|-----------------------------|--------------|
| Sama dengan yang ditinggalkan di sana oleh transfer sebelumnya dari sini | Diganti |
| Sudah dipakai di sana sejak itu, atau ada hal lain yang ditaruh di tempatnya | Transfer ditolak sebelum apa pun dikirim, juga dengan `--force` |
| Tidak ada yang membuktikan mana yang lebih lama | Disisihkan, dan transfer dilanjutkan |

Hasil transfer menyebut salinan yang disisihkan, beserta ukuran dan waktu penulisan terakhirnya. Salinan itu tetap ada sampai seseorang menghapusnya. `rdc machine health` melaporkannya, dan juga melaporkan transfer yang ditolak, dengan kode keluar 1 sampai ada yang memutuskan. Di mesin yang menyimpan salinan tersebut, perintah ini menampilkan setiap salinan seperti itu beserta perintah untuk mengembalikan atau menghapusnya:

```bash
sudo renet repository put-aside --list
```

Transfer pertama setelah pembaruan dapat menyisihkan sebuah salinan satu kali, karena transfer sebelumnya tidak meninggalkan catatan. Hanya satu salinan yang disimpan untuk setiap repositori. Ketika salinan kedua diragukan, transfer ditolak.

Menjalankan salinan siaga dihitung sebagai memakainya, dan push berikutnya ke salinan itu ditolak. Untuk mencoba salinan siaga, buat fork dari salinan itu di sana lalu jalankan fork tersebut.

Sebuah penulisan dinilai dari waktunya. rdc tidak melihat penulisan yang mengembalikan waktu lama yang persis sama ke sebuah file di repositori berbasis direktori, seperti yang dapat dilakukan `rsync --inplace -t` atau kontainer VeraCrypt.

Pull tidak memeriksa ruang kosong terlebih dahulu. Di mesin yang menjalankan pull, dibutuhkan ruang hingga sebesar ukuran repositori. Jika disk penuh, pull gagal, data yang sudah diambil dihapus, dan salinan di sana tetap seperti semula.

rdc yang memulai transfer yang memutuskan hal ini, jadi setiap komputer dan setiap pekerjaan yang menjalankan push memerlukan rdc versi terkini.

## Melihat yang ditinggalkan push

```bash
rdc repo list --machine server-1
```

Salinan muncul dengan namanya sendiri. Baris kedua dengan GUID mentah adalah image dasar yang disimpan agar push berikutnya bersifat inkremental. `rdc backup list --machine <machine>` hanya membaca folder `hot/` dan `cold/` dari proses terjadwal, sehingga tidak menampilkan salinan hasil push.

## Migrasi

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrasi mentransfer dalam dua fase, penyalinan massal saat repositori berjalan dan penghentian singkat untuk delta. Migrasi memindahkan repositori: sesudahnya tidak ada yang berjalan di mesin lama. Disknya disimpan di sana selama setidaknya 7 hari, atau dengan `--keep-source` sampai seseorang menghapusnya. Lihat [disk lama](/id/docs/repositories-migrate#the-old-disk). Push tidak mengubah sumber.

| Opsi | Efek |
|--------|--------|
| `--provision <provider>` | Buat target melalui penyedia seperti `hetzner` atau `linode` |
| `--checkpoint` | Tidak diterima di versi ini. Aplikasi dimulai dari disknya |
| `--skip-dns` | Lewati pembaruan catatan DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Sama seperti pada push |

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Unduh Cadangan](/id/docs/backup-download)
- [Repositori](/id/docs/repositories)
