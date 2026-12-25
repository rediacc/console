---
title: "Unduh Cadangan"
description: "Salin image terenkripsi sebuah repositori ke direktori lokal atau drive eksternal, simpan satu file per snapshot, atau bangun ulang dari penyimpanan cadangan tanpa mesin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: id
sourceHash: "081d4435f059ca03"
---

# Unduh Cadangan

`rdc backup download` menyimpan salinan image terenkripsi sebuah repositori di direktori lokal atau drive eksternal. Salinan itu adalah ciphertext yang sama dengan yang ada di mesin, dan kunci disk yang membukanya tetap berada di konfigurasi, jadi daftarkan CLI ke [penyimpanan konfigurasi](/id/docs/config-storage) agar kunci disk itu tetap aman. Tanpa kunci disk, image tidak dapat dibuka.

## Mengunduh dari mesin

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Pasang (mount) drive. `--to` harus berupa direktori yang sudah ada dan dapat ditulisi, dan perintah ini tidak pernah membuatnya.
2. Jalankan perintah. Setiap proses membuat snapshot sementara dari repositori, mengirim perbedaannya dengan rsync, dan membandingkan sha256 dengan snapshot di mesin.
3. Temukan image di `<machine>/<name>.<tag>.<time>.img`, dengan file `.state.json` di sebelahnya.

Setiap proses menulis file sendiri, sehingga salinan sebelumnya tetap ada. Untuk menghemat transfer dan ruang, tambahkan `--update`: proses kemudian mengubah salinan terbaru sebelumnya menjadi snapshot baru dengan delta rsync, dan tujuan hanya memerlukan ruang untuk satu salinan, bukan dua. Salinan yang lebih lama tidak ada lagi sesudahnya, dan keluaran menyebutkan kedua snapshot. `--update <file>` memilih salinan lain. Ruang kosong diperiksa terlebih dahulu.

Flag yang berguna: `--all -m <machine>` menyalin setiap repositori grand di mesin (`--include-forks` menambahkan fork), `--bwlimit <rate>` membatasi bandwidth (`100Mbps`, `12.5M`), `--checkpoint` membekukan repositori terlebih dahulu, `--retries <n>` mengatur jumlah percobaan ulang setelah kegagalan jaringan (default 3), `--skip-verify` melewati perbandingan sha256, dan `--skip-space-check` hanya memperingatkan, bukan menolak, saat ruang kosong mungkin kurang.

### Proses yang terputus

File state mencatat `status`, yang tetap `incomplete` (tidak dapat dipakai) sampai sebuah proses terverifikasi. Setelah terputus, jalankan perintah yang sama lagi. Hanya perbedaannya yang dikirim, dan perintah keluar dengan kode 0 begitu statusnya `complete`.

### Persyaratan dan drive

Transfer memerlukan rsync 3.1.3 atau lebih baru di komputer lokal, tanpa fallback SFTP. Di macOS jalankan `brew install rsync`, karena openrsync bawaan tidak dapat menjalankan transfer ini. Di Windows, instal MSYS2 dengan rsync, atau gunakan aplikasi desktop. FAT32 tidak dapat menampung file di atas 4 GiB, sehingga prosesnya ditolak. exFAT tanpa dukungan sparse file memakai ruang sebesar ukuran penuh image, termasuk bagian yang kosong.

## Mengunduh dari penyimpanan cadangan

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` membangun ulang image dari penyimpanan chunk tanpa melibatkan mesin. Opsi ini menerima tepat satu nama repositori dan tidak menerima satu pun flag unduhan dari mesin di atas, karena pengambilan dari penyimpanan memverifikasi setiap chunk dan melanjutkan sendiri.

- **Token.** `REDIACC_TOKEN` memerlukan cakupan `backup:read` dan `backup:restore`. Login CLI tidak pernah membawa `backup:restore`, jadi buatlah token di halaman Token di portal, pada sebuah tim, sebagai pemilik atau admin organisasi.
- **Snapshot.** Secara default, yang diambil adalah snapshot terbaru dari repositori yang disebut. Fork memiliki snapshot sendiri, jadi sebut sebagai `name:tag`. `--at <time|snapshot>` memilih yang lain, dan `--from <storeId>` membaca satu [penyimpanan](/id/docs/backup-destinations) tertentu.
- **Skrip.** Jika cadangan repositori berasal dari dua mesin dan `rdc` tidak dapat menentukan mesin mana yang dimaksud, skrip ditolak. Sebut mesinnya sekali, sebagai `mail@<machine>`, dan perintah yang sama berjalan setiap malam. Untuk mesin yang tidak ada di konfigurasi, pesan penolakan menampilkan kode yang dipakai sebagai pengganti namanya.
- **Melanjutkan.** Pengambilan yang terputus menyimpan salinan parsial, dan perintah yang sama akan melanjutkannya.

Image ditulis ke `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` adalah waktu UTC snapshot dan id pendeknya, sehingga setiap snapshot memiliki file sendiri dan satu unduhan tidak pernah mengubah unduhan lain. Di luar Linux, image tetap terenkripsi dan tidak dapat dibuka secara lokal, jadi kirimkan ke mesin Linux dengan `rdc backup upload`.

Untuk menghemat transfer dan ruang, `--update <file>` mengubah image lama di direktori yang sama menjadi snapshot yang diambil. Image lama tidak ada lagi sesudahnya, dan keluaran menyebutkan kedua snapshot.

## Mengunggah salinan kembali

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` mengirim image yang sudah diunduh ke mesin dan mendaftarkannya sebagai repositori baru. Transfer dilanjutkan setelah terputus, dan mesin memeriksa sha256 serta memastikan image adalah repositori terenkripsi yang valid sebelum menempatkannya. File state di sebelah image menyediakan kunci disk, atau `--from-repo <name>` menyebutkan repositori yang menyediakannya jika file itu hilang. Flag lain: `--as <name>` menamai repositori, `--datastore <name>` memilih datastore, `--up` memulainya, `--bwlimit` dan `--retries` sama seperti pada unduhan, dan `--skip-verify` melewati perbandingan sha256.

Image yang diunggah adalah data pelanggan sendiri yang kembali. Lisensi pertamanya tidak pernah menunggu karena jumlah mesin, bahkan jika repositori dimulai beberapa hari kemudian atau dari komputer lain dengan konfigurasi yang sama. Jika akun tidak mengenal repositori asal salinan image, lisensinya dihitung sebagai pekerjaan baru, dan `rdc` memberitahukannya sebelum transfer. `rdc` versi lama yang mengubah konfigurasi sebelum lisensi pertama itu akan menghilangkan asal-usulnya, dan lisensinya kemudian dihitung sebagai pekerjaan baru: perbarui terlebih dahulu setiap `rdc` yang memakai konfigurasi tersebut.

## Snapshot transfer yang tertinggal

Transfer yang dimatikan paksa dapat meninggalkan snapshotnya. `rdc machine prune <machine>` menghapusnya (`--dry-run` menampilkan daftarnya terlebih dahulu).

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Penyalinan antarmesin](/id/docs/backup-restore-machine-copy)
- [Pruning](/id/docs/pruning)
