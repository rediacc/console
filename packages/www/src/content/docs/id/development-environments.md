---
title: Lingkungan Pengembangan yang Siap dalam Hitungan Detik
description: Fork repositori produksi menjadi lingkungan pengembangan terisolasi dan sekali pakai dalam hitungan detik, dengan data dan layanan yang sama.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: id
sourceHash: "18f994c9e44e7db7"
---

# Lingkungan pengembangan yang siap dalam hitungan detik

Lingkungan staging menyimpang dari produksi akibat perubahan manual, versi yang tidak cocok, dan data usang. [Fork](/id/docs/repositories) menghindari hal itu: fork adalah salinan repositori yang berbagi data yang tidak berubah dengan sumbernya, sehingga lingkungan dimulai dalam hitungan detik dari data nyata dan definisi layanan yang nyata, dan hampir tidak memakai disk tambahan sampai isinya menyimpang.

> Halaman ini menggambarkan sebuah kasus penggunaan, bukan studi kasus pelanggan.

## Apa yang didapat developer dari fork

- **Setara dengan produksi.** Fork memiliki file, database, dan definisi compose induknya pada saat di-fork.
- **Cepat.** Proses fork memakan waktu kurang lebih sama untuk repositori 1 GB maupun 100 GB. `--up` memasang repositori dan memulai layanan dalam langkah yang sama.
- **Terisolasi.** Fork memiliki daemon Docker dan alamat privat sendiri. Pekerjaan di dalamnya tidak dapat menyentuh induk.
- **Biaya rendah.** Blok yang sama disimpan sekali, sehingga hanya perubahan yang memakan ruang.
- **Kredensial aman.** [Rahasia repositori](/id/docs/repositories-secrets) tidak disalin ke fork, sehingga salinan pengembangan tidak dapat bertindak sebagai principal produksi terhadap layanan eksternal.

Kredensial yang ditulis ke file di dalam repositori ikut tersalin bersama data. Lihat [Apa yang tidak diisolasi Rediacc](/id/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Membuat dan membuang lingkungan

1. Fork repositori dan jalankan:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Baca rute proxy di keluaran, atau jalankan `rdc machine status server-1 --containers`. Rute fork berada di bawah subdomain induk, misalnya `api-fork-feature-x.my-app.server-1.example.com`.
3. Bekerjalah di fork. `rdc repo diff my-app:feature-x` menunjukkan file mana yang berubah.
4. Hapus jika sudah selesai:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Perintah yang sama dapat dijalankan dari skrip atau pekerjaan CI, karena `rdc` adalah alat baris perintah. Tambahkan `--no-wait` pada `--up` jika langkah berikutnya tidak memerlukan layanan sudah siap.

## Menyimpan keadaan yang layak disimpan

Fork yang terbukti berguna dapat dibekukan menjadi commit bernama dan di-checkout lagi kemudian. Lihat [Branching ala Git](/id/docs/repo-branching).

## Terkait

- [Repositori](/id/docs/repositories)
- [Branching ala Git](/id/docs/repo-branching)
- [rdc repo diff](/id/docs/repo-diff)
- [Pemulihan time travel](/id/docs/time-travel-recovery)
- [Upgrade tanpa risiko](/id/docs/risk-free-upgrades)
