---
title: Konsol Web
description: Jalankan seluruh CLI rdc dari browser dengan formulir, pemilih sumber daya, persetujuan, dan riwayat proses
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: id
sourceHash: "ce58fbd1a08359b1"
---

# Konsol Web

Konsol web adalah antarmuka browser untuk CLI `rdc` di `/account/console`. Konsol ini dihasilkan dari kontrak CLI, sehingga setiap perintah memiliki formulir dengan validasi dan pemilih sumber daya, dan perintah baru muncul secara otomatis. Setiap perintah yang dapat [dijalankan melalui proxy](/id/docs/proxy-and-executor#what-can-run-through-a-proxy) juga memiliki tombol Jalankan.

Konsol adalah fitur berbayar, disembunyikan pada paket Free, dan dibatasi berdasarkan peran sehingga admin organisasi mengendalikan siapa yang melihatnya.

## Membuka kunci konfigurasi

Konsol membaca mesin, repositori, dan sumber daya lain dari [penyimpanan konfigurasi](/id/docs/config-storage) terenkripsi dan mendekripsinya di browser.

- Saat **terkunci**, katalog perintah dan semua formulir dapat dijelajahi.
- Saat **terbuka**, perintah dapat dijalankan dan pemilih terisi dari konfigurasi. Buka kunci dengan kunci pembuka atau kode pemulihan.

Satu kali membuka kunci berlaku untuk semua tab yang terbuka, dan memuat ulang halaman tidak mengunci kembali. Rahasia tampil tersamar, dan hanya satu nilai pada satu waktu yang ditampilkan selama 2 menit. Konfigurasi terkunci saat Anda menguncinya, saat Anda keluar, atau setelah tidak aktif selama waktu yang dipilih anggota (5 menit hingga 4 jam, default 30 menit), dengan batas maksimum dari organisasi. Jika sebuah tim memiliki beberapa konfigurasi, konsol membuka konfigurasi default tim. Lihat [Konfigurasi per tim](/id/docs/config-storage#configs-per-team).

## Menjalankan perintah

1. Cari perintah di katalog atau dengan palet perintah (Cmd-K atau Ctrl-K).
2. Isi formulir. Pemilih menampilkan daftar mesin, repositori, datastore, penyimpanan, klaster, penyedia cloud, dan strategi pencadangan, dan nilai yang diketik manual juga diterima.
3. Klik **Jalankan**. Perintah dan kunci bagian-bagian konfigurasi yang dibuka layanan untuknya dikirim ke layanan perintah dalam keadaan terenkripsi, dan keluaran dialirkan kembali. Lihat [apa yang dibuka layanan perintah yang di-hosting, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Salin baris perintah CLI setara yang ditampilkan di formulir ke terminal atau skrip.

Pemilih saling menyaring: memilih mesin akan mempersempit pemilih repositori ke mesin itu, dan penyusun ref membentuk `name:tag@machine`. Sebagian pemilih menjalankan perintah secara langsung, misalnya kontainer di sebuah mesin.

Banyak perintah yang mengubah konfigurasi, seperti `config set` atau `machine add`, juga dijalankan di layanan perintah. Layanan mengembalikan perubahan, lalu browser memeriksa dan menyimpannya. Perintah yang tidak dapat dijalankan di sana, seperti `config edit`, diarahkan ke editor konfigurasi di konsol, tempat perubahan dienkripsi dan di-push. Lihat [Proxy & Eksekutor](/id/docs/proxy-and-executor) untuk mengetahui perintah mana yang dijalankan dari jarak jauh.

## Persetujuan

Perintah berbahaya mengubah atau menghapus data di mesin atau repositori dan memerlukan persetujuan.

- **Mode aman (default).** Konsol menampilkan perintah lengkap dan meminta satu ketukan kunci persetujuan, berlaku untuk perintah itu satu kali.
- **Izin Berbahaya.** Jika organisasi mengaktifkannya, anggota menyalakannya selama 15 menit hingga 8 jam. Banner menampilkan waktu berakhirnya, dan izin ini berakhir lebih awal saat konfigurasi terkunci.
- **Tidak tercakup.** Repositori grand dan penghapusan seluruh repositori tetap meminta persetujuan meskipun Izin Berbahaya sedang aktif, dan Izin Berbahaya tidak mencakup perintah yang diusulkan AI. AI bertanya kepada anggota sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan.

Secara default, passkey pembuka kunci juga memberi persetujuan. Lihat [Kunci pembuka dan kunci persetujuan](/id/docs/config-storage#unlock-keys-and-approval-keys).

## Menambahkan mesin

Layanan perintah hanya terhubung ke mesin yang identitas host-nya sudah dicatat. Untuk mesin baru, konsol menampilkan sidik jarinya, dan admin mengonfirmasinya satu kali. Kunci host yang berubah ditolak sampai admin mengonfirmasi yang baru.

## Navigasi

- **Halaman sumber daya** menampilkan daftar mesin, repositori, dan pekerjaan, dengan perintah yang terpasang sebagai tindakan.
- **Riwayat proses** menyimpan proses sebelumnya per sesi, untuk meninjau keluaran dan menjalankan ulang dengan parameter yang sama.

## Terkait

- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Proxy & Eksekutor](/id/docs/proxy-and-executor)
- [Model Keamanan](/id/docs/security-model)
