---
title: "Meninggalkan Rediacc"
description: "Keluarkan setiap aplikasi, datanya, kuncinya, dan konfigurasinya, lalu jalankan dengan Docker biasa."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: id
sourceHash: "631e4f2935303e6f"
---

# Meninggalkan Rediacc

Langkah-langkah ini memindahkan aplikasi ke server Linux yang tidak menjalankan Rediacc. Sementara itu, aplikasi tetap berjalan di mesinnya. Lakukan langkah 1 dan 2 sebelum paket berbayar berakhir. Langkah ini mencakup repositori Docker pada penyimpanan lokal default, bukan repositori Kubernetes atau Ceph. Snapshot di bucket milik pelanggan sendiri hanya dapat dibaca selama akun Rediacc masih terbuka, jadi unduhlah terlebih dahulu.

- Server baru memerlukan Docker dengan Compose dan `cryptsetup`. Bawa image ke sana dengan drive eksternal, atau salin dengan `rsync --sparse`.
- Drive memerlukan ruang untuk image, yang bisa sebesar ukuran penuh repositori. Server baru juga memerlukan ruang untuk file yang diekstrak.
- Perintah di bawah memakai tag `latest` dan konfigurasi `rediacc`. Tag lain menggantikan `latest` pada pointer dan nama file. Untuk konfigurasi lain, tambahkan `--config <name>`; filenya adalah `<name>.json`.

## 1. Simpan konfigurasi dan kunci

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` mengambil konfigurasi terbaru dan menyimpannya di perangkat ini. Lewati langkah ini jika konfigurasi tidak pernah berada di [penyimpanan konfigurasi](/id/docs/config-storage).
2. Salin `~/.config/rediacc/rediacc.json` ke tempat yang aman. File ini berisi kunci SSH, kunci disk setiap repositori, dan rahasia tersimpan dalam teks biasa.
3. Dua perintah lainnya mencetak kunci disk satu repositori, yaitu field `credential`, dan rahasia repositori itu. Simpan keduanya di pengelola kata sandi. Keduanya memerlukan terminal interaktif.
4. Dengan kata sandi utama, rahasia di dalam file tetap terenkripsi, dan perintah di atas meminta kata sandi. `rdc config master-password remove` mengubah file menjadi teks biasa.

## 2. Salin aplikasi dan datanya

Aplikasi dihentikan hanya selama image-nya disalin.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Jalankan aplikasi lagi dengan `rdc repo up my-app`, yaitu perintah terakhir di atas. Salinannya adalah `server-1/my-app.latest.<time>.img` di drive, dan perubahan yang dibuat setelahnya tidak termasuk di dalamnya. Untuk pemindahan akhir, jalankan dua perintah pertama sekali lagi dan biarkan aplikasi tetap berhenti. Setiap proses menulis file tersendiri. Dengan `--update`, hanya perbedaannya yang dikirim, dan salinan baru menggantikan yang lama.

Untuk keadaan yang lebih lama, unduh juga cadangan yang di-hosting. `rdc backup manifests -o json` menampilkan id-nya, masing-masing dengan repositori dan mesinnya:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Setiap snapshot mendapat file tersendiri, `my-app.latest.<snapshot>.img`, sehingga satu folder dapat menampung semuanya. Token dan opsinya ada di [Unduh Cadangan](/id/docs/backup-download).

## 3. Buka salinan tanpa Rediacc

Image tersebut adalah disk Linux terenkripsi standar. Di server Linux mana pun yang memiliki `cryptsetup`, buka file terbaru dan masukkan kunci disk dari langkah 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` mempertahankan pemilik file, yang dibutuhkan database. Image yang diambil dengan `--store` berada langsung di folder yang disebut dengan `--to`, tanpa folder mesin.

## 4. Jalankan dengan Docker biasa

Ubah file compose terlebih dahulu:

1. Tambahkan `ports:` untuk setiap layanan yang harus dapat dijangkau. Sebelumnya proxy Rediacc yang menangani hal ini.
2. Ganti variabel yang disetel Rediacc, seperti `SERVICE_IP`, `DB_IP`, dan nama `<SERVICE>_IP` lainnya, serta `REDIACC_*`. Gunakan nama layanan untuk menyambung dan `0.0.0.0` untuk mendengarkan.
3. Ganti setiap variabel `REDIACC_SECRET_<KEY>` dan, di bawah `secrets:`, setiap path file yang disediakan Rediacc, dengan `.env` atau file rahasia milik aplikasi itu sendiri.
4. Pindahkan volume bernama. Datanya ada di `.rediacc/docker/data/volumes/<volume>/_data`.
5. Jalankan secara manual apa yang dilakukan `up()` di Rediaccfile sebelum menjalankan kontainer.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Baca keluaran `docker compose config` sebelum menjalankan. Perintah ini memperingatkan setiap variabel yang belum disetel. Compose tetap menjalankan kontainer dengan nilai kosong, termasuk untuk rahasia yang terlupa.

Nama layanan tetap berfungsi antarkontainer. Setelah itu arahkan domain ke server baru, dengan reverse proxy apa pun untuk HTTPS.

## Apa yang terjadi setelah paket berakhir

| Apa | Setelah berakhir |
|---|---|
| Aplikasi yang berjalan | Tetap berjalan dan dapat dimulai ulang. Lihat [Yang Diperlukan Setiap Operasi](/id/docs/subscription-licensing-operations) |
| Perpanjangan lisensi | Berlanjut, berapa pun jumlah mesinnya |
| Cadangan yang di-hosting | Tidak ada cadangan baru. Pemulihan dan unduhan tetap berfungsi selama 30 hari, lalu cadangan dihapus. Pengingat dikirim lewat email |
| Cadangan di bucket milik pelanggan | File tetap ada di bucket, tetapi hanya akun Rediacc yang masih terbuka yang dapat membacanya. Unduh seperti pada langkah 2, dengan `--from <store-id>` |
| Akun yang ditutup | Pemilik dapat memulihkannya selama 30 hari. Setelah itu akun dan datanya dihapus, termasuk penyimpanan konfigurasi |
