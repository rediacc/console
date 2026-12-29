---
title: Detail Proses di Portal
description: Halaman satu proses, dengan status, pelaku, durasi, langkah, dan keluarannya, serta tombol Jalankan lagi dan Jalankan sekarang.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: id
sourceHash: "774576272a299b44"
---

# Detail Proses di Portal

Setiap proses yang tersimpan memiliki halaman di **/account/console/runs/:runId**, yang dibuka dari tautan **Detail proses** pada satu baris di [Proses](/id/docs/portal-runs). Judulnya berbunyi "perintah di mesin", dengan id proses dalam ukuran huruf yang lebih kecil di bawahnya.

## Konfigurasi terkunci

Keluaran proses dienkripsi dengan kunci konfigurasi organisasi. Selama konfigurasi terkunci, halaman hanya menampilkan gembok dan **Buka kunci untuk melihat proses ini**, beserta permintaan buka kunci. Tidak ada informasi proses yang dibaca atau ditampilkan sebelum konfigurasi dibuka kuncinya, karena perintah dan status pun sudah mengungkapkan apa yang dijalankan.

## Informasi

Setelah kunci dibuka, halaman mencantumkan:

- **Status**, sebagai teks dan lencana.
- **Dijalankan oleh**, pengguna yang sedang masuk atau rekan satu tim.
- **Dimulai**, dalam waktu lokal browser.
- **Durasi**, atau **Sedang berlangsung** selama proses masih berjalan.
- **Kode kesalahan**, untuk proses yang gagal.

Di bawah informasi tersebut terdapat kartu proses. Percakapan dan halaman perintah menampilkan proses dengan kartu yang sama.

## Hasil dan keluaran

Kartu ini memiliki dua tab:

- **Proses** menampilkan langkah-langkah, beserta waktu setiap langkah yang melaporkannya, dan hasilnya. Proses yang gagal menjelaskan penyebabnya dan apa yang ditinggalkannya.
- **Keluaran** menampilkan teks sebagaimana dicetak, paling banyak 8 KB terakhir. **Salin** menyalinnya ke papan klip, dan tombolnya bertuliskan **Salin (sebagian)** jika keluarannya lebih panjang.

Keluaran tersimpan dari perintah yang dijalankan asisten dibuka dengan sekali tekan **Tampilkan keluaran**, karena bisa berisi nilai yang disembunyikan dari asisten. Proses yang tidak mencetak apa pun menampilkan **Tidak ada keluaran yang direkam.** Keluaran yang tidak dapat dibuka oleh kunci saat ini menampilkan **Keluaran tidak dapat dibuka.**

## Pekerjaan yang masih berjalan

Proses detached yang masih berjalan mengikuti pekerjaannya di mesin, dan langkah-langkahnya muncul di kartu begitu diterima. Proses yang sudah selesai tidak pernah bertanya ke eksekutor, sehingga mesin yang sudah tidak mengenali pekerjaan itu tidak dapat mengubah jawaban tersimpan menjadi kesalahan.

## Jalankan lagi dan Jalankan sekarang

**Jalankan lagi** mengetikkan baris perintah yang tersimpan ke kotak teks asisten dan tidak menjalankan apa pun, sehingga semua pemeriksaan biasa tetap berlaku saat Enter ditekan. Opsi yang dihapus oleh penyamaran rahasia dibiarkan kosong dan disebutkan di bawah **Masukkan lagi**, dan opsi yang tidak lagi ada di versi ini dibuang dan disebutkan. Tombol ini menunggu sampai proses sudah memberi jawaban, dan dinonaktifkan dengan alasan jika perintahnya sudah tidak ada.

**Jalankan sekarang** hanya muncul bagi pelaku proses, hanya untuk perintah yang tidak destruktif dan tidak memiliki argumen yang disamarkan. Satu klik mengirim argumen yang tersimpan dan membuka halaman proses baru. Proses yang dimulai oleh asisten menawarkan **Buka percakapan** sebagai gantinya.

## Proses yang tidak tersedia

Proses yang dibersihkan setelah 30 hari, tidak pernah ada, atau milik tim yang tidak dapat Anda lihat mendapat satu halaman netral: **Proses ini tidak tersedia. Proses disimpan selama 30 hari.** dengan tautan **Kembali ke Proses**. Jawabannya sama untuk setiap kasus, sehingga tidak mengungkapkan apa pun tentang proses tim lain. Pembacaan yang gagal karena alasan lain menampilkan sebuah kalimat dan **Muat ulang**, yang hanya membaca ulang.
