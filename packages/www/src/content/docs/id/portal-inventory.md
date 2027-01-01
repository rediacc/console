---
title: Inventaris Portal
description: "Lihat sekilas apakah setiap server sehat: satu kartu status per mesin, serta pemakaian penyimpanan cadangan, mesin, dan kredit AI."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: id
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventaris Portal

Inventaris adalah beranda portal di **/account/dashboard**. Halaman ini menjawab dua pertanyaan dalam sekali lihat: seberapa banyak paket yang terpakai, dan apakah setiap mesin sehat.

## Baris penggunaan
Baris di atas kartu berisi tiga petak, dengan urutan berikut:

- **Penyimpanan cadangan** menampilkan ruang cadangan yang di-hosting yang terpakai dari kuota paket. Jika mesin melaporkan cadangan gagal dalam 24 jam terakhir, petak ini menambahkan jumlahnya dan berapa mesin yang menjawab.
- **Mesin** menampilkan jumlah mesin yang masuk hitungan dari jumlah yang dicakup paket, dan berapa yang baru. Mesin baru mulai dihitung setelah 7 hari.
- **Kredit AI** menampilkan sisa kredit, atau `Memakai penyedia Anda sendiri` jika organisasi menjalankan penyedia modelnya sendiri.

Setiap petak terisi begitu jawabannya sendiri tiba, sehingga jawaban yang lambat tidak pernah menghambat petak lain.

## Kartu mesin
Di bawah baris tersebut, setiap mesin dalam konfigurasi yang kuncinya terbuka mendapat satu kartu. Kartu yang online menampilkan:

- Meter **Datastore**, **Memori**, dan **Kontainer**.
- Sistem operasi, jumlah vCPU, dan uptime.
- Repositori yang dikelompokkan menurut keadaan: berjalan, terpasang, atau berhenti.
- **Cadangan**, berupa jumlah repositori yang dicadangkan dan diverifikasi, usia proses terakhir, dan peringatan jika repositori yang berjalan tidak memiliki cadangan.
- Chip untuk sertifikat dan tanggal kedaluwarsa terdekatnya, scrub penyimpanan terakhir, dan lisensi yang valid.

Mesin yang tidak menjawab menampilkan kartu Offline dengan petunjuk untuk memeriksa apakah mesin menyala dan dapat dijangkau. Tombol segarkan pada kartu hanya membaca ulang mesin tersebut. **Lihat mesin** membuka halaman mesin itu sendiri.

Kartu memerlukan konfigurasi yang kuncinya terbuka. Selama terkunci, halaman menampilkan pemberitahuan terkunci. Jika paket tidak mencakup konsol web, halaman menampilkan tautan ke paket, dan jika konfigurasi yang terbuka tidak berisi mesin, halaman menyatakannya.

## Halaman mesin atau repositori

Kedua halaman diawali dengan kondisi saat ini. Angkanya berasal dari mesin itu sendiri, beberapa detik setelah halaman dibuka.

Di bawahnya ada hal yang paling sering dilakukan, seperti salinan, cadangan dengan uji coba, atau melihat log. Mesin atau repositori ini sudah terisi. Lalu halaman mesin menampilkan daftar repositorinya, dan halaman repositori menampilkan proses terakhirnya. Daftar lengkap perintah dibuka dari satu baris di bawahnya.

**Nama tanpa aplikasi** mendaftar repositori yang tercantum di pengaturan untuk sebuah mesin tetapi tidak ada di mesin itu. **Hapus nama** memeriksa mesin sekali lagi dan bertanya sebelum mengubah apa pun.

## Minta tambahan
Setiap petak penggunaan memiliki tombol **Minta tambahan** untuk administrator organisasi. Tombol ini membuka dialog yang menanyakan jumlah yang diinginkan dan catatan opsional. Setelah permintaan dikirim, petak menampilkan jumlah yang menunggu sebagai pengganti tombol. Hanya satu permintaan per jenis yang dapat terbuka pada satu waktu.
