---
title: "Aturan Migrasi Langsung"
description: "Apa yang dilakukan rdc dengan --checkpoint dan --skip-checkpoint di versi ini, dan apa yang dibutuhkan opsi --checkpoint selama ini."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: id
sourceHash: "9bf150bef905c00f"
---

# Aturan Migrasi Langsung

> `--checkpoint` tidak diterima di versi ini. Aplikasi dimulai dari disknya. Halaman ini menjelaskan hal yang mungkin kembali di versi mendatang.

| Perintah | Pengaruh |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo up <repo> --skip-checkpoint` | Tidak berpengaruh di versi ini: aplikasi selalu dimulai dari disknya. |

## Di versi mendatang

Opsi ini mungkin kembali di versi mendatang. Inilah yang dibutuhkannya selama ini.

Checkpoint dan pemulihan (CRIU) menyimpan keadaan memori kontainer yang sedang berjalan sehingga kontainer melanjutkan dari titik terakhirnya, di mesin yang sama atau di mesin lain. Fitur ini diaktifkan secara opsional per kontainer, dan aplikasi harus mampu menoleransi reset koneksi yang ditimbulkan oleh pemulihan.

### Mengaktifkan dengan label

Tambahkan `rediacc.checkpoint=true` pada setiap kontainer yang keadaan prosesnya perlu dipertahankan. Kontainer tanpa label tersebut, seperti database dan cache, dimulai dari awal dan pulih melalui mekanismenya sendiri (write-ahead log atau append-only file). CRIU diinstal oleh `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Jangan mengatur capability CRIU secara manual. `renet compose` menambahkan kebutuhan minimum untuk kontainer berlabel: sekumpulan kecil capability tambahan, tanpa pembatasan AppArmor, dan user namespace milik host. Kontainer tanpa label tetap memakai pengaturan default yang lebih ketat. Profil seccomp default Docker tetap berlaku.

### Alur checkpoint

`repo up` memulihkan data checkpoint secara otomatis jika ada. Image memori hanya dipulihkan jika tidak ada yang berjalan di disk sejak image itu diambil. Jika tidak, aplikasi dimulai dari disknya, dan rdc memberitahukannya. Pemulihan mengikuti `depends_on` pada compose: database dimulai dan menjadi sehat lebih dulu, lalu kontainer aplikasi berlabel dipulihkan.

Proses hasil pemulihan yang memegang alamat milik induk akan mencapai layanan milik fork sendiri, sehingga memakai data fork dan tidak pernah data induk.

### Menulis aplikasi yang tahan terhadap pemulihan

- **Koneksi TCP tidak berlaku lagi setelah pemulihan.** Tidak satu pun alur yang didukung mempertahankan koneksi yang sudah terbentuk, sehingga setiap koneksi persisten (pool database, websocket, antrean) harus menangani `ECONNRESET` dan menyambung ulang.
- Gunakan pustaka connection pool yang menyambung ulang secara otomatis.
- Tambahkan jaring pengaman untuk kesalahan soket usang (stale socket) yang dimunculkan oleh bagian dalam pustaka, misalnya handler `uncaughtException` di Node.js.
- Biarkan restart policy apa adanya. Kebijakan itu dikelola secara otomatis.
- Sambungkan ke layanan lain dengan nama layanan, bukan dengan nama DNS Docker.

[Templat heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) adalah contoh implementasi acuan.

### Batasan checkpoint dan pemulihan

Checkpoint memiliki batasan berikut:

- **Kernel.** Linux 6.1 atau lebih baru di kedua mesin.
- **Jaringan host.** Kontainer dengan konfigurasi jaringan kustom tidak dapat di-checkpoint.
- **Memori.** Ukuran checkpoint sama dengan memori residen proses. Proses yang menyimpan cache 4 GB menghasilkan checkpoint 4 GB.
- **Fork langsung di mesin yang sama.** `rdc repo fork <name> --tag <tag> --checkpoint` diikuti `rdc repo up` berfungsi selagi induk berjalan. Proses yang dipulihkan dialihkan dari alamat induk ke alamat milik fork, dan pemakaian ulang pertama atas koneksi TCP yang dipulihkan masih gagal.

## Terkait

- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Repositori](/id/docs/repositories)
- [Tutorial migrasi langsung](/id/docs/tutorial-live-migration)
