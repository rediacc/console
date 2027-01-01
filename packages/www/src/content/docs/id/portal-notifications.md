---
title: Pemberitahuan Portal dan Notifikasi Email
description: Halaman Pemberitahuan untuk peringatan lisensi, cadangan, dan akun, serta halaman Notifikasi yang menentukan email apa saja yang dikirim portal.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: id
sourceHash: "bb35d442e0f794b3"
---

# Pemberitahuan Portal dan Notifikasi Email

Portal melaporkan kejadian di dua tempat. Pemberitahuan adalah daftar peringatan lisensi, cadangan, dan akun di dalam portal. Halaman Notifikasi menentukan kejadian mana yang juga dikirim lewat email.

## Pemberitahuan

Halaman Pemberitahuan di **/account/notices** berguna untuk mengetahui apa yang perlu diperhatikan tanpa menunggu email: lisensi yang mendekati batas waktu penyegaran, cadangan yang gagal, sertifikat yang akan kedaluwarsa. Pemberitahuan disimpan selama 180 hari. Lonceng di header portal menampilkan jumlah yang belum dibaca dan membuka beberapa pemberitahuan terbaru, dan Lihat semua membuka halaman lengkap.

Tindakan utama:

- **Tandai dibaca** menghapus status belum dibaca dari satu pemberitahuan. **Tandai semua dibaca** di lonceng menghapusnya dari semua pemberitahuan.
- **Abaikan** menghapus pemberitahuan dari daftar.
- **Tampilkan detail** membuka pemberitahuan yang mengelompokkan beberapa repositori atau lisensi. Nama repositori muncul setelah penyimpanan konfigurasi dibuka, dan sebelum itu setiap item menampilkan 8 karakter pertama GUID-nya.
- **Buka lini masa** muncul pada pemberitahuan anomali forensik dan langsung menuju lini masa repositori yang terdampak.
- **Berikutnya** menampilkan riwayat yang lebih lama.

Pemberitahuan lisensi mencantumkan setiap lisensi beserta tanggal batas penyegaran dan tanggal kedaluwarsa penuh. `rdc plan status` menampilkan perintah yang tepat untuk memperpanjang setiap lisensi. Lisensi yang repositorinya sudah tidak ada dihapus dengan `rdc plan retire <guid>` atau dengan Abaikan di halaman Paket.

### Popup

Pemberitahuan baru juga muncul sebagai popup di kanan bawah portal, hanya di satu tab browser setiap kali. Pemberitahuan yang sudah ada sebelum kunjungan pertama di suatu browser tidak muncul sebagai popup.

- **Tandai sudah dibaca** menghapus status belum dibaca dan mengurangi angka di lonceng.
- **Tutup** menyembunyikan popup dan membiarkan pemberitahuan tetap belum dibaca.
- Popup info dan peringatan hilang setelah 10 detik, dan hitungannya berhenti saat kursor berada di atasnya atau saat difokuskan. Popup kritis tetap tampil sampai ditindaklanjuti.
- Paling banyak tiga popup tampil sekaligus, dan `+N more` membuka lonceng.

Sakelar **Tampilkan pemberitahuan baru sebagai popup** di bagian **Di portal** pada halaman Notifikasi mematikan popup. Lonceng tidak berubah.

## Notifikasi

Halaman Notifikasi di **/account/notifications** berguna untuk memilih email apa saja yang dikirim portal. Preferensi berlaku per anggota, dan setiap sakelar langsung berlaku.

Halaman ini memiliki tiga kelompok:

- **Keamanan.** Perubahan kata sandi, email, dan dua faktor selalu dikirim dan bertanda Wajib. Masuk dari perangkat baru, persetujuan perangkat CLI, pembuatan token API, penguncian akibat gagal masuk, dan sesi yang dicabut dapat dimatikan.
- **Organisasi & Produk.** Undangan yang diterima, perubahan peran dan tim, pengingat penyegaran dan kedaluwarsa repositori, pengingat perpanjangan lisensi, kondisi cadangan, kedaluwarsa sertifikat, lisensi uji coba, dan sertifikat delegasi, serta peringatan anomali forensik. Suatu kejadian hanya dikirim jika peran anggota membuatnya relevan.
- **Buletin.** Berlangganan atau Berhenti langganan mengatur email pembaruan produk dan buletin, terpisah dari email akun di atas.
