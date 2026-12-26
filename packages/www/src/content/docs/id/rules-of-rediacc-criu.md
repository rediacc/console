---
title: "Aturan Migrasi Langsung"
description: "Memori kontainer tidak disimpan di versi ini: apa yang dilakukan --checkpoint, dan apa artinya bagi sebuah aplikasi."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: id
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Aturan Migrasi Langsung

> Memori kontainer yang sedang berjalan tidak disimpan maupun dikembalikan di versi ini. Setiap aplikasi dimulai dari disknya.

| Perintah | Pengaruh |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Ditolak di versi ini. Aplikasi dimulai dari disknya. |
| `rdc repo up <repo> --skip-checkpoint` | Tidak berpengaruh di versi ini: aplikasi selalu dimulai dari disknya. |
| `renet hub start --checkpoint` dan label `rediacc.hub.checkpoint` | Tidak berpengaruh di versi ini: kontainer yang idle dihapus, dan ruang kerjanya tetap ada. |
| Label `rediacc.checkpoint=true` | Tidak berpengaruh di versi ini: label ini tidak menyimpan apa pun dan tidak memberi kontainer hak tambahan. Saat aplikasi dimulai, hal itu diberitahukan. |

## Artinya bagi sebuah aplikasi

- **Isi memori hilang saat kontainer berhenti.** Apa yang hanya ada di memori kontainer hilang setelah kontainer dihentikan, dipindahkan, atau dimulai di mesin lain, dan fork tidak mendapatkannya. Simpan di volume apa pun yang harus tetap ada.
- **Koneksi juga berakhir.** Setiap koneksi yang bertahan lama (pool database, websocket, antrean) harus menyambung ulang sendiri. Gunakan pustaka yang melakukannya.
- **Salinan aplikasi yang sedang berjalan** berisi apa yang ada di disk pada saat itu, seperti setelah listrik padam. Untuk salinan yang berisi semuanya, hentikan aplikasi terlebih dahulu.
- **Hak.** Layanan yang memerlukan capability seperti `NET_ADMIN` untuk dirinya sendiri mencantumkannya di file compose-nya dengan `cap_add`. [Label capability](/id/docs/services-privileges#capability-labels) menjelaskan mana saja yang diterima.
- **Restart policy** dikelola secara otomatis. Biarkan apa adanya.
- **Alamat.** Sambungkan ke layanan lain dengan nama layanan, bukan dengan nama DNS Docker.

## Memori yang disimpan versi sebelumnya

Sebuah aplikasi mungkin masih memiliki memori yang disimpan oleh versi sebelumnya. Saat dimulai berikutnya, aplikasi tidak memakainya: memori itu disisihkan di dalam volume, dan aplikasi dimulai dari disknya. Perintah untuk menghapusnya ditampilkan saat aplikasi dimulai.

## Terkait

- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Repositori](/id/docs/repositories)
- [Tutorial migrasi langsung](/id/docs/tutorial-live-migration)
