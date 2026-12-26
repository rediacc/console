---
title: Pekerjaan, Tiket, dan Polling
description: Bagaimana perintah lapisan mesin berjalan sebagai pekerjaan, bagaimana klien tersambung kembali, dan apa yang terjadi pada langkah lanjutan
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: id
sourceHash: "5d54f2b562339fb8"
---

# Pekerjaan, tiket, dan polling

Setiap perintah lapisan mesin berjalan di mesin sebagai pekerjaan. Koneksi yang terputus tidak pernah menghentikan pekerjaan, dan klien mana pun dapat menyambung kembali ke pekerjaan itu lewat id-nya. Untuk model eksekusinya, lihat [Proxy & Eksekutor](/id/docs/proxy-and-executor).

## Jendela penyambungan

Eksekutor mengalirkan peristiwa sebuah pekerjaan hingga 20 detik, dengan heartbeat setiap 10 detik saat tidak ada keluaran.

- Pekerjaan yang selesai di dalam jendela ini mengembalikan hasilnya pada permintaan yang sama.
- Pekerjaan yang lebih lama mengembalikan `state: running` beserta id pekerjaan, setelah satu baris yang menyebut mesin dan pekerjaan lain yang tumpang tindih.

Klien kemudian melakukan polling untuk peristiwa setelah baris terakhir yang dilihatnya, dengan jeda yang makin panjang di antara jawaban kosong, dan dapat membatalkan pekerjaan. Kedua panggilan menerapkan kebijakan yang sama dengan perintah yang memulainya.

## Mengelola pekerjaan dari CLI

Setiap pemanggilan menulis sebuah tiket di direktori konfigurasi CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` keluar dengan kode keluar pekerjaan. Jika pekerjaan berhasil tetapi ada langkah lanjutan yang gagal atau masih tertunda, perintah ini keluar dengan kode 1. Ctrl-C saat mengikuti keluaran hanya melepaskan sambungan tanpa membatalkan.

## Langkah lanjutan

Tugas yang menyusul sebuah pekerjaan, seperti mencatat hasil di konfigurasi atau mencetak daftar, adalah **langkah** yang dicatat di tiket dan di mesin. Sebuah langkah dijalankan satu kali, di tempat mana pun yang pertama melihat pekerjaan selesai: perintah itu sendiri, `rdc job wait`, pemberitahuan yang dicetak oleh perintah berikutnya, atau polling eksekutor.

- Langkah sukses dijalankan hanya jika pekerjaan berhasil. Langkah kegagalan, seperti rollback, dijalankan hanya jika pekerjaan gagal atau dibatalkan.
- Pekerjaan yang selesai di dalam jendela penyambungan menyelesaikan langkah-langkahnya meskipun klien sudah terputus.
- Langkah hanya dijalankan untuk konfigurasi yang memulai pekerjaan. Konfigurasi lain menampilkan `N steps pending for config <name>`.
- Pemberitahuan pada perintah berikutnya menjalankan langkah yang tertunda hingga 20 detik, hanya jika perintah dijalankan secara interaktif dengan keluaran teks. Dengan `-o json`, `-q`, atau MCP, tidak ada yang dijalankan dan `steps pending: rdc job wait <id>` dicetak di stderr.
- Langkah yang berjalan setelah perintahnya berakhir tidak melakukan apa pun jika apa yang menjadi sasarannya telah berubah sejak itu. Sebelum menghapus sesuatu secara permanen, langkah itu bertanya kepada orang di terminal; jika tidak ada orang yang dapat menjawab, langkah itu tidak menghapusnya dan menyebutkan perintah yang harus dijalankan.
- Selama ada langkah yang menunggu, layanan tetap berjalan, tetapi nama DNS, sinkronisasi sertifikat, daftar URL setelah `repo up`, jadwal pencadangan sebuah fork, migrasi atau pemulihan, dan catatan dasar untuk push berikutnya tertunda. `rdc job list` menampilkan `steps pending`.

## Pekerjaan yang tumpang tindih

Jika pekerjaan baru tumpang tindih dengan pekerjaan aktif pada repositori atau mesin yang sama, CLI mencetak peringatan beserta perintah untuk menyambung ke pekerjaan aktif itu. Jika kebijakan tumpang tindih menolak pekerjaan baru, perintah keluar dengan kode 15 (`BUSY`) dan pesan penolakannya mencantumkan pekerjaan yang tumpang tindih.

## Perintah yang bukan pekerjaan

Perintah interaktif (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), transfer di sisi klien (`repo sync upload`, `download` dan `status`, `backup upload` dan `download`), perintah `job`, `serve`, `cluster kubeconfig`, dan `machine access push` tidak berjalan sebagai pekerjaan. Bagian OpenTofu lokal dari `machine provision` dan `deprovision` berjalan di klien. Setiap perintah lapisan mesin lainnya adalah pekerjaan.

## Retensi

| Pekerjaan | Disimpan selama |
|---|---|
| Pekerjaan hanya baca yang selesai | 1 jam |
| Pekerjaan selesai lainnya | 7 hari |
| Pekerjaan dengan langkah yang belum diambil | 7 hari |
| Pekerjaan yang sedang berjalan | Tidak pernah dibersihkan |

Penyimpanan pekerjaan (spool) menampung paling banyak 2000 pekerjaan selesai dan 256 MiB. Yang tertua dibuang lebih dulu, kecuali pekerjaan yang langkahnya belum diambil. Pembersihan berjalan saat sebuah pekerjaan dimulai, paling banyak satu kali per jam.

## Terkait

- [Proxy & Eksekutor](/id/docs/proxy-and-executor)
- [Konsol Web](/id/docs/web-console)
- [Akses Eksekutor dan Pas Mesin](/id/docs/proxy-and-executor-access)
