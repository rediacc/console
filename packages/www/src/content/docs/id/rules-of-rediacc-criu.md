---
title: "Aturan Migrasi Langsung"
description: "Beri label pada kontainer untuk checkpoint dan pemulihan, dan tulis aplikasi yang tahan terhadap pemulihan."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: id
sourceHash: "2ad4f41271fe5115"
---

# Aturan Migrasi Langsung

Checkpoint dan pemulihan (CRIU) menyimpan keadaan memori kontainer yang sedang berjalan sehingga kontainer melanjutkan dari titik terakhirnya, di mesin yang sama atau di mesin lain. Fitur ini diaktifkan secara opsional per kontainer, dan aplikasi harus mampu menoleransi reset koneksi yang ditimbulkan oleh pemulihan.

## Mengaktifkan dengan label

Tambahkan `rediacc.checkpoint=true` pada setiap kontainer yang keadaan prosesnya perlu dipertahankan. Kontainer tanpa label tersebut, seperti database dan cache, dimulai dari awal dan pulih melalui mekanismenya sendiri (write-ahead log atau append-only file). CRIU diinstal oleh `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Jangan mengatur capability CRIU secara manual. `renet compose` menambahkan kebutuhan minimum untuk kontainer berlabel: sekumpulan kecil capability tambahan, tanpa pembatasan AppArmor, dan user namespace milik host. Kontainer tanpa label tetap memakai pengaturan default yang lebih ketat. Profil seccomp default Docker tetap berlaku.

## Alur checkpoint

| Perintah | Pengaruh |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Menyimpan keadaan proses sebelum berhenti. `repo up` berikutnya memulihkannya. Ini alur utama pada mesin yang sama. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Menangkap keadaan memori dan disk kontainer berlabel dan mentransfer volumenya. Pulihkan di target. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Mengkloning keadaan induk yang sedang berjalan ke dalam fork. `repo up` pada fork memulihkannya sementara induk tetap berjalan. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Memindahkan repositori beserta keadaan prosesnya. |
| `rdc repo up <repo> --skip-checkpoint` | Mengabaikan keadaan tersimpan dan memulai dari awal. |

`repo up` memulihkan data checkpoint secara otomatis jika ada. Pemulihan mengikuti `depends_on` pada compose: database dimulai dan menjadi sehat lebih dulu, lalu kontainer aplikasi berlabel dipulihkan.

Proses hasil pemulihan yang memegang alamat milik induk akan mencapai layanan milik fork sendiri, sehingga memakai data fork dan tidak pernah data induk.

## Menulis aplikasi yang tahan terhadap pemulihan

- **Koneksi TCP tidak berlaku lagi setelah pemulihan.** Tidak satu pun alur yang didukung mempertahankan koneksi yang sudah terbentuk, sehingga setiap koneksi persisten (pool database, websocket, antrean) harus menangani `ECONNRESET` dan menyambung ulang.
- Gunakan pustaka connection pool yang menyambung ulang secara otomatis.
- Tambahkan jaring pengaman untuk kesalahan soket usang (stale socket) yang dimunculkan oleh bagian dalam pustaka, misalnya handler `uncaughtException` di Node.js.
- Biarkan restart policy apa adanya. Kebijakan itu dikelola secara otomatis.
- Sambungkan ke layanan lain dengan nama layanan, bukan dengan nama DNS Docker.

[Templat heartbeat](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) adalah contoh implementasi acuan.

## Terkait

- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Repositori](/id/docs/repositories)
- [Tutorial migrasi langsung](/id/docs/tutorial-live-migration)
