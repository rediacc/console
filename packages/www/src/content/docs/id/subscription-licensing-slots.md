---
title: "Mesin dan Klaster"
description: "Berapa mesin yang dicakup satu lisensi, mengapa mesin baru gratis selama 7 hari pertama, apa yang terjadi jika melampaui batas, dan cara klaster dihitung."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: id
sourceHash: "fe45ab4fe73577b3"
---

# Mesin dan Klaster

Satu lisensi mencakup hingga 5 mesin yang menjalankan aplikasi pelanggan, semuanya pada saat yang sama. Mesin baru gratis selama 7 hari pertama, sehingga uji singkat, pemindahan, atau penggantian di mesin lain tidak memerlukan lisensi tambahan. Jumlah lisensi per paket tercantum di [halaman harga](/id/pricing).

## Cara mesin dihitung

- Sebuah mesin dihitung mulai hari kedelapan setelah lisensi aplikasi pertamanya, selama ada aplikasi di mesin itu yang lisensinya belum melewati tanggal perpanjangan.
- Mesin baru boleh ada sekaligus sebanyak jumlah yang dicakup paket, tetapi tidak pernah lebih dari 100 kecuali pesanan menyatakan lain. Pekerjaan baru pada satu mesin lagi ditolak, dan tidak ada yang dibuat. Pemulihan data milik pelanggan sendiri tetap berfungsi di sana; jika Anda memakai `rdc` versi lama, perbarui dulu.
- Mesin dihitung berdasarkan identitas perangkat keras dan sistemnya. Mesin yang dipindahkan ke perangkat keras baru tetap dianggap mesin yang sama jika lisensinya disegarkan dalam 40 hari sejak diterbitkan, atau dalam 72 jam pada paket gratis yang belum pernah membayar. Sistem yang diinstal ulang adalah mesin baru.
- Mesin yang hanya menyimpan salinan hasil push, yang tidak pernah dijalankan, tidak dihitung.

| Paket | Mesin yang dicakup | Mesin baru sekaligus |
|---|---|---|
| Akun gratis | 2 | 2 |
| Professional, gratis bagi yang memenuhi syarat | 3 (1 sampai persetujuan selesai) | 3 (1) |
| Professional | 5 per lisensi | jumlah yang sama |
| Business | 5 per lisensi | jumlah yang sama, paling banyak 100 |
| Enterprise | 5 per lisensi, atau jumlah dalam pesanan | 100, atau jumlah dalam pesanan |

## Menghapus mesin

Hapus mesin yang tidak lagi dipakai, dan tempatnya langsung bebas. Semua yang ada di mesin itu tetap berjalan: aplikasi, perpanjangan lisensi, pencadangan, dan pemulihan data milik pelanggan sendiri. Hanya pekerjaan baru yang ditunda di sana selama 7 hari. Jika mesin masih dipakai setelah 7 hari, mesin itu kembali dengan sendirinya dan dihitung lagi. Mesin yang dimatikan tetap terhapus. Pemilik atau admin dapat menghapus mesin mana pun dan membatalkannya dalam 24 jam. Selama 7 hari pertama mesin, orang yang menambahkannya juga dapat menghapusnya, dan membatalkannya dengan cara yang sama.

## Melampaui batas

Jika jumlah mesin lebih banyak daripada yang dicakup paket, semua yang sedang berjalan tetap berjalan, dan tidak ada biaya tambahan.

| Kapan | Yang ditunda | Yang tetap berjalan |
|---|---|---|
| Sejak hari sebuah mesin dihitung dan paket sudah penuh | Pekerjaan baru di mesin di luar batas: membuat, menyalin, memindahkan ke sana, uji pemulihan | Aplikasi yang berjalan, restart, perpanjangan, pencadangan |
| Setelah 30 hari | Pekerjaan yang sama di semua mesin | Hal yang sama, serta memindahkan aplikasi ke mesin yang dicakup |
| Memulihkan data milik pelanggan sendiri | Tidak pernah ditunda. Jika Anda memakai `rdc` versi lama, perbarui dulu | Berfungsi di semua mesin, juga di mesin yang sudah dihapus |
| Kembali dalam batas paket, setelah mesin dihapus atau lisensi ditambahkan | Tidak ada | Semuanya, seketika |

Mesin di luar batas adalah mesin yang ditambahkan paling akhir, kecuali pemilik atau admin memilih yang lain. Pemilik menerima email pada hari ke-5 mesin baru yang akan berada di luar batas, pada hari paket terlampaui, serta 7 dan 23 hari sesudahnya. Tiga email terakhir menyebut mesin di luar batas dan hari mulai pekerjaan baru ditunda di semua mesin. Jangka waktu itu dimulai dengan email tentang paket yang terlampaui. Jika hitungannya tampak salah, balas email tersebut atau tulis ke [dukungan](/id/contact): seseorang akan memeriksanya. Sampai ada jawaban, tidak ada pekerjaan yang ditunda karena hitungan itu, dan 30 hari tersebut dijeda.

## Penerbitan lisensi repositori bulanan

Halaman pemakaian di portal dan `rdc plan status -m <machine>` menampilkan jumlah untuk bulan kalender berjalan (UTC). Sebuah aplikasi dihitung satu kali per mesin per bulan. Lisensi tambahan untuk aplikasi itu di mesin tersebut, misalnya dari `rdc plan refresh`, tidak dihitung. Perpanjangan yang dilakukan mesin sendiri dan percobaan yang gagal juga tidak dihitung.

## Klaster

Clustering merupakan bagian dari perjanjian Enterprise, dari mitra lokal bersertifikat atau langsung dari Rediacc. Ini bukan opsi swalayan.

1. **Satu node adalah satu mesin.** Klasternya sendiri tidak dihitung, tetapi setiap node yang menjalankan aplikasi dihitung.
2. **Membangun gratis.** Membuat klaster, menggabungkan node, dan menyiapkan control plane tidak memerlukan lisensi. Sebuah node dihitung setelah ada aplikasi ditempatkan di atasnya, dan 7 hari pertamanya gratis seperti mesin lain.
3. **Fork klaster pada node yang sudah ada** tidak menambah mesin. Setiap repositori di klaster hasil fork mendapat lisensinya sendiri saat pertama kali dipakai.
4. **Memperkecil klaster** atau menghancurkannya membebaskan tempat node-nya.
5. **Pertumbuhan tidak menghentikan apa pun.** Klaster dengan node lebih banyak daripada yang dicakup paket tetap berjalan. Pekerjaan baru ditunda seperti dijelaskan di [Melampaui batas](#over-the-limit).

Jumlah mesin untuk klaster disepakati dalam pesanan. Untuk memulai pembicaraan itu, lihat [Kontak](/id/contact).

## Terkait

- [Langganan & Lisensi](/id/docs/subscription-licensing)
- [Perpanjangan lisensi di mesin](/id/docs/subscription-licensing-renewal)
