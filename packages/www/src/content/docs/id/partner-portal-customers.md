---
title: Pelanggan, Transaksi, dan Penawaran Mitra
description: Cara mitra mengelola pelanggan dan lisensi uji coba, mendaftarkan transaksi, dan menyusun penawaran pelanggan.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: id
sourceHash: "8923f161751aa8d1"
---

# Pelanggan, Transaksi, dan Penawaran Mitra

Halaman-halaman di bawah **/account/partner** mencakup pekerjaan komersial mitra: pelanggan, lisensi uji coba, transaksi terdaftar, dan penawaran.

## Pelanggan

Halaman di **/account/partner/customers** menampilkan organisasi yang dikelola mitra, dapat dicari menurut perusahaan atau kontak. Alamat yang diketik tidak membuat akun dan tidak mengirim email. Pelanggan terhubung dengan menerima tautan:

1. Pilih **Tambah pelanggan**, lalu masukkan perusahaan, nama kontak, dan, jika mau, email kontak. Email itu hanya catatan.
2. Salin tautan yang ditampilkan portal dan kirimkan kepada pelanggan. Tautan berlaku satu kali, sampai tanggal yang ditampilkan.
3. Pelanggan membuka tautan, masuk dengan akunnya sendiri, lalu menerima. Hanya pemilik organisasinya yang dapat menerima.

Setelah itu status pelanggan berubah dari menunggu menjadi sudah menerima. Selama pelanggan masih menunggu, **Buat tautan baru** menonaktifkan tautan lama, dan email kontak dapat dicatat atau diperbaiki. Satu pelanggan hanya terhubung dengan satu mitra.

### Membatalkan penerimaan yang keliru

Jika akun yang salah telah menerima, admin mitra membuka halaman pelanggan dan memilih **Akun salah?**. Pelanggan kembali menunggu, tautan lama tidak berfungsi lagi, dan tautan baru dapat dikirim. Portal menolak tindakan ini selama pelanggan memiliki lisensi uji coba aktif (cabut dulu), penawaran yang sudah diterbitkan (arsipkan dulu), atau lisensi berbayar yang sedang berjalan (hubungi dukungan). Dukungan juga menangani pelanggan yang terhubung sebelum ada tautan pelanggan.

## Lisensi uji coba

Halaman pelanggan di **/account/partner/customers/:id** menampilkan detail kontak dan lisensi uji coba. Tindakan di bawah ini memerlukan pelanggan yang sudah menerima.

- **Kirim tautan masuk** mengirim tautan masuk ke email pelanggan.
- **Terbitkan lisensi uji coba** ditujukan untuk pelanggan yang serius mempertimbangkan Enterprise. Lisensi berlaku selama jumlah hari yang dipilih, hingga batas maksimum. Hanya ada satu lisensi uji coba per pelanggan; lisensi yang keliru diterbitkan dapat dicabut dalam 24 jam dan diterbitkan lagi. Mitra memiliki batas jumlah lisensi uji coba yang berjalan bersamaan.
- Setiap lisensi dapat diunduh, dikirim ulang lewat email, atau dicabut. Pencabutan mengakhiri akses pelanggan.

Pelanggan melihat lisensi uji coba mereka di tab Lisensi uji coba yang dijelaskan di [Langganan & Lisensi](/id/docs/subscription-licensing).

## Transaksi

Mendaftarkan transaksi melindungi margin mitra atas suatu peluang selama 90 hari setelah transaksi disetujui. Selama waktu itu, seorang pelanggan hanya dapat memiliki satu pendaftaran yang disetujui, dan pelanggan dikenali dari domain perusahaan. Pendaftaran kedua tetap dapat diajukan. Portal kemudian menyatakan bahwa sudah ada pendaftaran yang disetujui, dan pendaftaran kedua tidak dapat disetujui selama yang pertama masih berlaku.

1. Buka **/account/partner/deals/new**.
2. Pilih pelanggan yang sudah ada atau masukkan pelanggan baru (perusahaan dan domain).
3. Masukkan nilai dan mata uang, perkiraan tanggal penutupan yang cukup jauh, dan keterangan. Perpanjangan tidak dapat didaftarkan sebagai transaksi baru.
4. Ajukan untuk persetujuan.

Daftar di **/account/partner/deals** menampilkan nomor, pelanggan, nilai, status, dan jangka perlindungan, dapat disaring menurut status. Halaman transaksi di **/account/partner/deals/:id** menampilkan keterangan, lini masa status, jangka perlindungan, dan penawaran yang tertaut. Selama transaksi disetujui dan masih dalam jangka perlindungannya, diskon transaksi terdaftar berlaku pada penawaran yang tertaut. **Tandai berhasil** dan **Tandai gagal** hanya berfungsi selama jangka tersebut masih terbuka.

## Penawaran

Halaman di **/account/partner/offers** menampilkan proposal pelanggan beserta nomor penawaran harga, status, dan pembaruan terakhir. **Penawaran baru** meminta nama dan pelanggan. Satu baris dapat dibuka, diduplikat, diarsipkan setelah diterbitkan, atau dihapus selama masih draf.

Penyusun penawaran di **/account/partner/offers/:id** memiliki bagian **Penyiapan**, **Kapasitas**, dan **Pengurangan fitur**, satu bagian untuk setiap layanan (pelatihan, dukungan, migrasi, pemulihan, dan keamanan), **Layanan yang termasuk**, dan **Diskon**, dan `/account/partner/offers/:id/:section` membuka salah satunya. Perubahan disimpan otomatis, dan transaksi terdaftar ditautkan di bagian **Diskon**. **Terbitkan penawaran harga** membekukan satu snapshot, memberi nomor penawaran harga, dan membuat penawaran hanya dapat dibaca.

Proposal di **/account/partner/offers/:id/proposal** adalah tampilan untuk pelanggan. **Unduh PDF** menghasilkan dokumen untuk dikirim.

## Layanan yang termasuk

Transaksi besar mendapat layanan tambahan tanpa biaya: paket keamanan, lebih banyak kursi dalam pelatihan kelompok umum, dan, untuk transaksi terbesar, dukungan 24/7. Bagian **Layanan yang termasuk** pada penyusun menampilkan layanan mana yang dimiliki transaksi itu dan apa yang masih kurang untuk mendapatkan layanan berikutnya. Layanan oleh tim Rediacc dimulai pada tanggal yang disebutkan dalam perjanjian yang telah ditandatangani.

- Layanan ini diberikan secara otomatis. Proposal menyebut masing-masing beserta nilainya menurut harga daftar dan menyatakan siapa yang menyediakannya.
- Ambang batas dihitung dari nilai transaksi menurut harga daftar untuk seluruh jangka waktu. Diskon milik mitra sendiri tidak mengubahnya.
- Rediacc yang membayar dan melaksanakan layanan ini. Mitra tidak membayar apa pun untuknya dan tidak memperoleh apa pun darinya.
- Paket yang lebih besar yang memuat paket yang sudah termasuk hanya dikenai selisihnya. Mitra membeli selisih itu dengan harga beli biasanya.

Mitra yang memiliki sertifikat yang berlaku dapat melaksanakan paket keamanan atau kursi pelatihan untuk Rediacc, dengan imbalan tetap:

1. Terbitkan penawaran harga, buka bagian **Layanan yang termasuk**, lalu pilih **Minta melaksanakannya**. Kedua pihak menyepakatinya untuk setiap pesanan. Rediacc juga dapat meminta mitra. Permintaan itu muncul di halaman **Penawaran**.
2. Setelah kedua pihak sepakat, proposal menyebut mitra sebagai pelaksana atas nama Rediacc. Mitra melaksanakan layanan dalam 90 hari setelah pesanan.
3. Setelah pelanggan mengonfirmasi pelaksanaannya, mitra mengirim fakturnya dan memasukkan nomornya di halaman **Penawaran**. Rediacc membayar dalam 30 hari.

## Terkait

- [Portal Mitra](/id/docs/partner-portal)
- [Administrasi mitra](/id/docs/admin-portal-partners)
