---
title: "Pruning"
description: "Hapus artefak datastore yatim, image repositori tak dikenal, dan sisa konfigurasi lokal untuk mengosongkan ruang disk dan menjaga keadaan tetap konsisten."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: id
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Pruning

Pruning menghapus data yang sudah tidak terkait dengan sumber daya yang masih ada. Ada dua perintah dengan cakupan berbeda, dan masing-masing dapat dijalankan tanpa yang lain. Keduanya secara default langsung menerapkan perubahan, jadi jalankan `--dry-run` lebih dulu. Dry run tidak menulis apa pun, baik di mesin maupun di konfigurasi.

| Perintah | Yang dibersihkan |
|---|---|
| `rdc machine prune <machine>` | Artefak datastore di mesin, dan secara opsional image repositori yang yatim (orphan) atau tidak dikenal |
| `rdc config prune` | Sisa di konfigurasi lokal: cache sertifikat, arsip kedaluwarsa, referensi yang menggantung |

Snapshot di penyimpanan chunk tidak di-prune di sini. Server mem-prune-nya berdasarkan [kebijakan retensi](/id/docs/backup-restore-retention). Untuk mengambil kembali ruang di dalam repositori yang aktif, gunakan [`rdc repo trim`](/id/docs/repositories-storage#reclaim-space-with-trim).

## Prune mesin

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Proses dasar membersihkan apa yang ditinggalkan repositori yang sudah dihapus: direktori mount kosong, file lock usang, snapshot dari proses pencadangan yang dihentikan paksa, sandbox VS Code yatim, rantai firewall yatim, dan entri SSH `authorized_keys` yatim dari repositori yang tidak lagi aktif. Pembersihan satu kategori dapat memunculkan sisa di kategori lain, dan sisa itu dibersihkan saat perintah dijalankan sekali lagi. Datastore yang bersih mengakhiri dry run dengan `No orphaned resources found. Datastore is clean.`

### Menghapus image repositori

Dua flag opsional juga menghapus image repositori. Keduanya memeriksa lebih dulu: repositori yang sedang dipasang (mounted) atau berjalan di mesin dilaporkan dan dilewati. Dengan `--force-delete-mounted`, repositori seperti itu tetap dihapus.

- `--orphaned-repos` bersifat kasar. Flag ini menghapus setiap image yang tidak disebut oleh file konfigurasi mana pun di `~/.config/rediacc/`, termasuk fork yang dibuat alat lain.
- `--prune-unknown` bersifat presisi, dan menjadi pilihan untuk pembersihan rutin. Flag ini hanya menghapus image yang tidak ada di satu pun file konfigurasi tersebut dan tidak memiliki tanda fork di cermin keadaan mesin.

Image yang disebut oleh suatu konfigurasi tidak pernah dihapus, begitu pula image yang menjadi asal fork yang tercatat di konfigurasi. Untuk menghapus induk seperti itu, hapus dulu fork-nya: proses menyebutkan nama-namanya. Image repositori yang sudah dihapus hanya dibuang di mesin tempat repositori itu dihapus. Di mesin lain image tetap ada, apa pun kata `--force` atau `--grace-days`, dan proses menyebutkan perintah untuk menghapusnya di sana: `rdc repo admin orphan delete <guid>@<machine>`. Hal yang sama berlaku bila entri arsip tidak menyebutkan di mana repositori itu dihapus. `--force` hanya mengakhiri masa tenggang image arsip. Flag ini tidak melewati pertanyaan apa pun. Untuk konfigurasi yang disimpan di server akun, salinan di server dan file lokal sama-sama dibaca, sehingga perubahan lokal yang belum diunggah juga diperhitungkan. Konfigurasi yang tidak dapat dibaca membuat proses ditolak, juga dengan `--force`, dan perintah keluar dengan kode bukan nol.

Tepat sebelum setiap penghapusan, mesin dan setiap konfigurasi dibaca lagi. Image yang dalam jeda itu dipasang, dipulihkan, atau didaftarkan akan dilewati, dan proses menjelaskan alasannya. Jika di tengah jalan suatu konfigurasi tidak dapat dibaca lagi, proses berhenti, melaporkan apa yang sudah dihapus dan apa yang dibiarkan, juga dalam JSON, lalu keluar dengan kode 1.

Di konsol web, dan melalui `rdc serve`, sebuah proses hanya membaca satu konfigurasi. Proses menampilkan image yang diarsipkan oleh konfigurasi itu sendiri dan tidak menghapus satu pun. Jalankan perintah dengan `rdc` di komputer untuk menghapusnya.

### Hapus image tak dikenal dengan `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositori yang dibuat sebelum cermin keadaan ada dan belum dipasang ulang sejak itu tampil sebagai `unknown` di `rdc repo list -m`, apa pun jenisnya. Tinjau dry run sebelum menghapus.

Menjalankan fork dengan `rdc repo up` mencatat bahwa itu adalah fork, dan `--prune-unknown` tidak pernah menghapus fork yang tercatat. Hanya repositori yang disebut oleh suatu konfigurasi yang dapat dijalankan dengan cara ini. Repositori asli hanya terlindungi oleh konfigurasi yang dapat dibaca komputer ini. Jika sebuah image dalam daftar milik konfigurasi di komputer lain, jangan jalankan perintah di sini tanpa `--dry-run`: proses tersebut dapat menghapus image itu.

Proses ini menampilkan GUID, ukuran, dan umur setiap image serta konfigurasi yang dibaca. Konfigurasi di komputer lain tidak termasuk, sehingga image yang dipakai salah satunya bisa ada dalam daftar.

### Membuang yang disimpan oleh push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push ke mesin lain menyimpan salinan image di kedua mesin, sehingga push berikutnya hanya mengirim selisihnya. `--push-bases` menampilkan salinan-salinan ini dan tidak membuang apa pun selain itu. Hanya salinan yang sudah pasti salinan push yang dibuang: mesin atau suatu konfigurasi memiliki catatan push tersebut. Salinan yang sudah dibuka seseorang sebagai aplikasi tetap ada, begitu pula segala hal yang tidak diyakini oleh proses. Proses menampilkan ruang yang akan dibebaskan lebih dulu lalu bertanya. Push berikutnya untuk aplikasi-aplikasi ini mengirim seluruh image satu kali. AI dan proses di konsol web hanya mendapat daftarnya. Repositori yang dihapus membawa serta salinannya di kedua mesin, dan menyebutkan salinan yang masih disimpan sebuah mesin. `--push-bases` menghapusnya nanti.

## Prune konfigurasi

`rdc config prune` hanya bekerja pada file konfigurasi lokal, tanpa SSH. Perintah ini membersihkan tiga kelompok:

1. **Entri cache sertifikat** yang repositori, mesin, atau GUID-nya tidak lagi ada di konfigurasi.
2. **Repositori arsip yang kedaluwarsa**, yaitu yang dihapus lebih dari 90 hari lalu, jika entri lain di konfigurasi memiliki kunci disk yang sama. Entri yang menyimpan satu-satunya salinan sebuah kunci disk tetap disimpan, setua apa pun, dan perintah menyebutkan namanya. Entri yang lebih muda dilaporkan dengan sisa hari.
3. **Referensi menggantung**: mesin yang terikat ke strategi yang tidak lagi ada, dan filter strategi yang menyebut repositori yang tidak lagi ada. Repositori dalam daftar `--include` suatu strategi pencadangan baru dikeluarkan jika sudah dihapus, atau setelah ada pertanyaan, karena aplikasi yang diganti namanya akan kehilangan pencadangannya. Jika nama barunya sudah pasti, daftar mengikutinya. Nama terakhir dalam daftar selalu dipertahankan, karena daftar kosong berarti semua repositori asli.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Efek |
|------|--------|
| `--purge-archived` | Hapus setiap repositori arsip beserta kunci disknya, berapa pun umurnya. Setelah itu cadangan repositori tersebut tidak dapat dibuka lagi. Perintah menampilkan setiap entri, menandai yang menyimpan satu-satunya salinan sebuah kunci, dan meminta seseorang mengetikkan jumlah entri. Agen ditolak |
| `--orphan-repos` | Pindahkan entri repositori yang tidak ditempatkan di mesin mana pun ke arsip. Setiap entri tetap menyimpan kunci disk dan rahasia repositorinya. AI hanya boleh melakukannya dengan persetujuan seseorang. Jalankan `rdc config reconcile` lebih dulu |
| `--gone-machine-repos` | Arsipkan entri yang ditempatkan di mesin yang tidak lagi ada di konfigurasi. Hanya memilih kelompok ini |

Sumber daya aktif, kredensial, blok akun, dan known hosts tidak pernah disentuh.

## Keamanan

- **Beberapa konfigurasi.** Kedua flag membaca setiap file konfigurasi di komputer, sehingga repositori di `production.json` tetap selamat dari prune terhadap `staging.json`. Konfigurasi yang sudah usang tidak lagi memberi perlindungan itu.
- **Entri arsip.** Repositori yang dihapus dengan `--archive-config` dapat dipulihkan dengan `rdc repo admin archive restore <guid>`. Setelah 90 hari kedua perintah prune menghapus entrinya, kecuali jika entri itu menyimpan satu-satunya salinan kunci disknya. Entri seperti itu hanya hilang jika seseorang menghapusnya secara permanen dengan `rdc repo admin archive purge <guid>`.
- **Masa tenggang untuk image.** Kedua flag membiarkan image repositori arsip di mesin tempat repositori itu dihapus selama 7 hari, kecuali `--force` diberikan. `--grace-days` diutamakan daripada `defaults.pruneGraceDays`, yang diutamakan daripada nilai 7. Atur nilai default dengan `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Pengaturan ini tidak mempersingkat masa 90 hari tersebut. Jika jam komputer dan jam mesin berbeda, yang lebih awal yang dipakai.
- **Seluruh mesin dan datastore.** `rdc machine deprovision` dan `rdc datastore delete` ditolak selama ada image di dalamnya yang tidak disebut oleh konfigurasi saat ini, selama aplikasi yang sudah dihapus masih disimpan di sana, atau jika daftar image tidak dapat diambil. `--force` tidak mengubah hal itu. Mesin yang sudah tidak ada atau tidak lagi merespons dikeluarkan dari konfigurasi dengan `rdc machine remove`, yang tidak menghancurkan apa pun.

## Terkait

- [Retensi dan Penyimpanan Cadangan](/id/docs/backup-restore-retention)
- [Repositori](/id/docs/repositories)
- [Unduh Cadangan](/id/docs/backup-download)
