---
title: Proses di Portal
description: Halaman riwayat Proses, berisi setiap perintah yang dijalankan di mesin organisasi, chip filter, bilah langkah, dan tautan ke detail setiap proses.
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: id
sourceHash: "41c233d3f61b1471"
---

# Proses di Portal

Proses adalah riwayat perintah di **/account/console/runs**. Setiap perintah yang dijalankan eksekutor organisasi meninggalkan satu baris, sehingga Anda tidak perlu memilih mesin di halaman ini. Proses yang gagal dan proses yang langsung selesai tercantum sama seperti yang lain.

## Chip filter

Empat chip mempersempit daftar. Selalu hanya satu yang aktif, dan menggantinya membuat daftar dimulai lagi dari proses terbaru:

- **Milik saya** menampilkan proses yang dimulai oleh pengguna yang sedang masuk. Chip ini terpilih saat halaman dibuka.
- **Tim** menampilkan proses milik tim pengguna.
- **Berjalan** menampilkan proses yang masih berlangsung.
- **Gagal** menampilkan proses yang berakhir dengan kegagalan.

Kotak teks di atas tabel menyaring baris yang sudah dimuat berdasarkan perintah, mesin, atau repositori.

## Daftar proses

Baris diurutkan dari yang terbaru, 25, 50, atau 100 per halaman, dan dijelajahi dengan **Sebelumnya** dan **Berikutnya**. Halaman ini tidak menampilkan jumlah total, karena menghitung semua proses organisasi memerlukan biaya lebih besar daripada manfaatnya. Halaman yang sedang dibuka dibaca ulang setiap beberapa detik, sehingga baris yang berjalan mengikuti eksekutor tanpa perlu memuat ulang.

Setiap baris menampilkan:

- **Perintah**, path perintahnya, misalnya proses `repo up`.
- **Mesin**, mesin tempat perintah dijalankan, kosong untuk proses yang tidak menyebut mesin.
- **Status**, berupa lencana: Berjalan, Terlepas, Berhasil, Peringatan, Gagal, Dibatalkan, atau Hilang. Hilang berarti eksekutor berhenti melaporkan proses tersebut, sehingga hasilnya tidak diketahui.
- **Dimulai**, berupa waktu relatif.
- **Langkah**, bilah bertumpuk untuk proses yang melaporkan langkah beserta waktunya. Membukanya akan menampilkan langkah dari yang paling lambat.
- **Detail proses**, tautan ke [halaman proses itu sendiri](/id/docs/portal-run-detail).

Jika tidak ada proses yang cocok dengan chip dan teks, tabel menyatakannya alih-alih menampilkan baris. Proses disimpan selama 30 hari lalu dihapus, sehingga riwayat yang lebih lama tidak tercantum.
