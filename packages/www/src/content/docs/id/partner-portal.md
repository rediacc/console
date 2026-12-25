---
title: Portal Mitra
description: Halaman mitra reseller, program referal, area agen penjualan, pendapatan, dan papan peringkat.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: id
sourceHash: "4b54a5a125460a9c"
---

# Portal Mitra

Portal mitra adalah bagian portal web untuk anggota program kemitraan Rediacc, di **/account/partner**. Isinya mencakup cara bergabung dengan program, mendapatkan sertifikat, mengelola pelanggan dan lisensi uji coba, serta mendaftarkan transaksi dan menyusun penawaran. Orang yang tergabung dalam program dan juga memiliki akun biasa memilih salah satu saat masuk, dan dapat berpindah dari bilah samping. Akun di luar program melihat pemberitahuan bahwa akses mitra diperlukan. Pelanggan, transaksi, dan penawaran dijelaskan di [Pelanggan, transaksi, dan penawaran mitra](/id/docs/partner-portal-customers).

Program referal dan peran agen penjualan memiliki halaman sendiri di **/account/partner-program**, yang dijelaskan mulai dari [Gabung program referal](#join-the-referral-program). Halaman ini muncul saat program dibuka.

## Gabung program

1. Buka tautan di email undangan. Tautan itu mengarah ke **/account/partner/invite/accept**.
2. Tautan itu memasukkan Anda ke organisasi mitra, lalu melanjutkan ke portal.

Tautan tanpa token, tautan yang kedaluwarsa, atau tautan yang sudah dipakai menampilkan penjelasan. Admin mitra dapat mengirim undangan baru. Undangan ini berlaku untuk program reseller. Program referal diikuti dari dalam portal.

## Dasbor, tim, dan profil

| Halaman | Path | Kegunaan |
|---|---|---|
| Dasbor | `/account/partner` | Kemajuan tingkat beserta syarat tingkat berikutnya, peringatan jika sertifikat berakhir dalam 30 hari, transaksi terbaru, pencapaian, dan runtunan latihan |
| Tim | `/account/partner/team` | Anggota dan undangan yang tertunda. Admin mitra dapat memakai **Undang anggota** dengan email kerja, **Hapus** pada seorang anggota, dan **Batalkan** pada undangan. Anggota lain hanya melihat daftarnya |
| Profil publik | `/account/partner/profile` | Entri di direktori publik Cari mitra. Pencantuman bersifat pilihan. Kolomnya adalah nama tampilan, deskripsi, URL logo, negara, bahasa, dan layanan. **Simpan entri** menyimpannya |
| Perjanjian | `/account/partner/agreement` | Perjanjian reseller dalam bahasa Inggris dan Jerman, untuk dibaca, ditandatangani, dan diunduh. Halaman ini muncul setelah Rediacc membukanya. Hanya pemilik atau admin organisasi yang dapat menandatangani, dan tidak ada yang berhenti tanpa tanda tangan |

Seorang administrator menyetujui setiap entri, dan mengubah kolom publik mana pun membuat entri dikirim lagi untuk disetujui. Hanya admin mitra yang dapat mengedit.

## Dapatkan sertifikat

1. Buka **/account/partner/study**. Tiga jalur (penjualan, teknis, dan clustering) berupa urutan modul.
2. Buka sebuah modul. Pelajarannya berisi aktivitas interaktif, dan **Tandai selesai** terbuka setelah setiap aktivitas dicoba.
3. Jika semua modul dalam satu jalur sudah selesai, **Ikuti ujian** menjadi langkah berikutnya.
4. Buka **/account/partner/exam/:track** dan pilih **Mulai ujian**. Ujian berisi 20 pertanyaan dalam 30 menit. **Kirim ujian** menilainya.
5. Skor 10 atau lebih berarti lulus dan menerbitkan sertifikat standar. Skor 17 atau lebih menerbitkan sertifikat Pro. Jika tidak lulus, tampilan hasil menyarankan modul untuk dipelajari lagi.

Latihan harian di **/account/partner/drill** berupa lima pertanyaan per hari tanpa batas waktu. Jawaban yang salah tidak merugikan apa pun, setiap jawaban menampilkan penjelasan, dan ringkasannya menampilkan runtunan saat ini dan terpanjang.

## Sertifikat

Halaman di **/account/partner/certificates** memuat daftar sertifikat dengan nomor, pemegang, jalur, tanggal, dan status. **Unduh PDF** menyimpan satu sertifikat, dan **Salin tautan verifikasi** memberi tautan yang dapat dibuka siapa saja. Tanggal perpanjangan menjadi dasar peringatan di dasbor.

Halaman publik di **/account/verify** memeriksa nomor sertifikat, dan **/account/verify/:certificateNumber** langsung membuka hasilnya. Tidak perlu masuk. Halaman ini menampilkan pemegang, jalur, program, status, dan tanggal, atau menyatakan bahwa nomor tersebut tidak ditemukan.

## Pembekalan penjualan

Indeks di **/account/partner/enablement** mengumpulkan poin pembicaraan dan panduan: apa itu Rediacc, elevator pitch, kemampuan inti, panduan pertemuan pertama, cara menangani keberatan, posisi terhadap pesaing, pemilih solusi, produk dibandingkan layanan, dan penjelasan harga. Setiap topik terbuka di **/account/partner/enablement/:slug**.

## Gabung program referal

Saat program dibuka, sebuah organisasi dapat menjadi mitra referal di **/account/partner-program/join**. Hanya pemilik atau admin organisasi yang dapat mengajukan permohonan. Halaman ini memandu lima langkah:

1. **Negara**: tempat usaha terdaftar dan dari negara mana pekerjaan sebagai mitra terutama dilakukan, serta jenis usahanya, wiraswasta atau perusahaan. Kedua negara harus sudah dibuka. Halaman memberi tahu jika salah satunya belum, dan saat itu tidak ada yang disimpan. Beberapa negara meminta konfirmasi atau nomor pendaftaran. Halaman menampilkan apa yang berlaku di sana, dan jawabannya menjadi bagian dari perjanjian.
2. **Perusahaan**: nama, situs web, serta nomor PPN atau nomor registrasi.
3. **Penghasilan Anda**: tabel komisi, bonus, batas, dan aturan dalam satu halaman, dengan jumlah yang berlaku.
4. **Aturan**: lima pertanyaan singkat yang dapat dicoba sesering yang diperlukan.
5. **Perjanjian**: nama, jabatan, dan konfirmasi hak untuk menandatangani. Portal dapat meminta pemeriksaan identitas terlebih dahulu.

Perjanjian memiliki teks bahasa Inggris dan Jerman, dan sebuah sakelar menampilkan salah satunya. Keduanya ditandatangani bersama, dan satu PDF memuat keduanya. Teks bahasa Inggris yang berlaku. Jika teks bahasa Jerman lebih menguntungkan bagi mitra, mitra dapat berpegang padanya. Di samping tanda tangan ada satu pertanyaan yang bukan bagian dari perjanjian: apakah [papan peringkat](#leaderboard-and-leaving-it) boleh menampilkan nama. Tidak ada jawaban yang dipilih sebelumnya, dan penandatanganan dapat dilakukan dengan Ya maupun Tidak.

Permohonan dapat tertunda, misalnya karena harus ditinjau oleh seseorang, karena menunggu tempat mitra yang kosong, atau karena pemeriksaan nomor PPN. Halaman menyebutkan alasan dan langkah berikutnya. Permohonan yang ditolak menampilkan apa yang ditulis peninjau dan kapan permohonan baru dapat diajukan. Setelah penandatanganan, halaman sambutan menampilkan tautan dan kode pribadi serta menawarkan perjanjian bertanda tangan. Mitra yang perjanjiannya telah berakhir dapat bergabung lagi dari halaman utama. Pemeriksaan dijalankan lagi, dan jika Rediacc yang mengakhiri perjanjian sebelumnya, atau riwayatnya perlu diperiksa, seseorang memutuskan terlebih dahulu.

## Halaman utama dan tautan referal

Halaman di **/account/partner-program** adalah halaman utama mitra referal. Halaman ini menampilkan tautan dan kode pribadi dengan tombol salin, serta pesan siap pakai yang menyatakan secara terbuka bahwa pengirimnya dibayar. Mitra menyampaikan hal ini di mana pun tautan atau kode dibagikan, dan tidak mengirim email atau menelepon tanpa diminta. Hanya pemilik atau admin organisasi yang melihat halaman ini. Komisi, pemberitahuan, dan aturan pembayaran berasal dari versi perjanjian yang ditandatangani, jadi jumlah baru hanya berlaku bagi mitra setelah tanda tangan baru. Sebuah banner meminta tanda tangan itu, dan salinan bertanda tangan dapat diunduh di sini.

Sebuah usaha dihitung jika mendaftar melalui tautan, atau memasukkan kode di halaman langganannya. Kode diterima dalam jangka waktu yang ditampilkan portal di sana, dihitung sejak pendaftaran pertama perusahaan itu, dan hanya sebelum pembayaran pertamanya. Satu perusahaan dihitung sebagai satu pelanggan, sekalipun memiliki beberapa akun, misalnya dengan pemilik, domain email bisnis, atau nomor PPN yang sama. Jika dua mitra memperkenalkan satu perusahaan, perkenalan yang lebih dulu yang dihitung. Pelanggan melihat pemberitahuan yang menyebutkan nama mitra. Daftar perkenalan menampilkan status dan komisi sejauh ini, tanpa detail pribadi pelanggan.

| Status | Arti |
|---|---|
| Terdaftar | Pelanggan memiliki akun. Belum ada komisi |
| Membeli | Ada pesanan. Komisi mengikuti pembayaran |
| Membayar | Pelanggan membayar bertahap, dan komisi bertambah pada setiap pembayaran |
| Lunas | Pelanggan sudah membayar |
| Tidak dihitung | Tanpa komisi. Barisnya menyebutkan alasan, misalnya mitra lain datang lebih dulu |

Akun mitra yang dijeda atau diakhiri tetap menyimpan daftarnya, dan halaman menjelaskan artinya bagi tautan tersebut.

Beberapa perkenalan tidak dapat menghasilkan komisi, karena mitra juga memiliki kewajiban terhadap pelanggan. Karena itu, sebelum pembayaran pertama, halaman mengajukan beberapa pertanyaan, misalnya apakah mitra memutuskan pembelian untuk pelanggan atau memberinya saran dengan imbalan. Jawaban "ya" bukan berarti ada tuduhan. Seseorang memeriksanya dan berbicara dengan mitra. Jawaban dapat diberikan lagi jika ada yang berubah. Setahun sekali halaman juga menanyakan apakah sebagian besar pendapatan usaha berasal dari Rediacc. Tidak ada komisi yang hilang karena jawaban itu.

## Pendapatan dan laporan

Halaman di **/account/partner-program/earnings** menampilkan apa yang sudah diperoleh, apa yang masuk ke laporan berikutnya, apa yang dipindahkan ke periode berikutnya, dan apa yang sudah dibayar, beserta tanggal laporan berikutnya. Ada satu laporan untuk setiap bulan, dan uangnya datang paling lambat pada hari terakhir bulan berikutnya. Setiap laporan dapat dilihat atau diunduh sebagai PDF, dan koreksi dicantumkan beserta alasannya.

Komisi dihitung dalam dolar AS dan dibayar dalam euro. Laporan memakai kurs terakhir Bank Sentral Eropa sebelum tanggal laporan. Setelah itu, jumlah dalam euro tidak berubah.

Untuk mitra referal, jumlah di bawah pembayaran minimum yang disebutkan di halaman dipindahkan ke periode berikutnya dan tidak hilang. Jumlah itu dibayar setidaknya sekali setahun, bersama laporan bulan Desember, atau bersama laporan berikutnya jika mitra memintanya di halaman. Agen penjualan tidak memiliki jumlah minimum.

Jika pelanggan menerima pengembalian dana, komisi mitra referal bisa menjadi lebih kecil. Untuk satu pelanggan, komisi tidak pernah melebihi persentase tetap dari uang yang tetap diterima Rediacc. Perjanjian menyebutkan persentase ini, dan pengembalian dana yang kecil sering kali tidak mengubah apa pun. Laporan menampilkan apa yang diterima, dikembalikan, dan tetap diterima Rediacc, serta komisi tertinggi yang masih dimungkinkan setelah itu. Komisi agen penjualan hanya berkurang jika alasan pengembalian dana bukan berasal dari Rediacc.

Setiap laporan sekaligus menjadi faktur, kecuali mitra memilih di halaman Pendapatan untuk mengirim faktur sendiri. Mulai laporan berikutnya, mitra lalu mengirim faktur dalam bentuk PDF ke contact@rediacc.com dan memasukkan nomornya di halaman laporan. Pembayaran menunggu nomor itu.

**Ada yang salah** pada sebuah laporan mengirim pesan singkat kepada seseorang, sampai tanggal yang ditampilkan di sana, juga setelah pembayaran. Tindakan ini tidak menghentikan pembayaran jumlah pada laporan. Hanya bagian yang ditanyakan yang menunggu jawaban.

**Ajukan keberatan** atas faktur adalah hal lain, dan jumlah yang salah tidak memerlukannya. Undang-undang mengizinkan mitra mengajukan keberatan atas laporan sebagai faktur. Dokumen itu lalu langsung tidak lagi berlaku sebagai faktur, dan halaman tidak dapat membatalkan hal ini. Jumlahnya tetap dibayar. Mitra membuat faktur sendiri dan memasukkan nomornya di halaman laporan.

## Detail pajak dan pembayaran

Sebuah kartu di halaman Pendapatan menyimpan nama resmi, alamat dan negara, nomor PPN atau nomor pajak, apakah PPN dikenakan, pemilik rekening, IBAN, dan BIC opsional. Pembayaran memerlukan detail ini lengkap. Saat detail disimpan, portal meminta pemeriksaan identitas. Sesudahnya hanya empat karakter terakhir nomor pajak dan IBAN yang ditampilkan, dan kolom yang dibiarkan kosong mempertahankan nilai tersimpan. Setiap perubahan rekening bank atau pemiliknya juga mengirim email kepada pemilik dan admin organisasi.

Rekening bank harus atas nama mitra sendiri atau nama perusahaannya. Rekening atas nama lain diperiksa dulu oleh seseorang di Rediacc, dan mitra menerima email. Uangnya tetap milik mitra. Pembayaran pertama ke rekening baru menunggu paling sedikit dua dan paling lama tujuh hari, dan Rediacc menelepon mitra sebelum uang dikirim. Ini melindungi uang mitra.

## Kalkulator

Halaman di **/account/partner-program/calculator** menampilkan berapa penghasilan dari sebuah pesanan. Masukannya adalah paket, jumlah lisensi, penagihan bulanan atau tahunan, dan diskon opsional. Hasilnya memberi harga untuk tahun pertama, komisinya, dan jumlah tertinggi yang dapat dihasilkan pesanan itu. Mitra referal juga melihat tahapan bonus. Mitra dengan kedua peran memilih mana yang ditampilkan. Reseller menentukan harga penawarannya sendiri di penyusun penawaran. Mitra yang sudah menandatangani melihat jumlah dari versi perjanjian yang ditandatangani. Pesanan besar dari pelanggan yang diperkenalkan dijual langsung oleh Rediacc dan menghasilkan komisi tertinggi, kecuali seorang reseller telah mendaftarkan pelanggan itu lebih dulu.

## Agen penjualan

Agen penjualan bergabung melalui undangan. Halaman di **/account/partner-program/agent** menampilkan langkah saat ini:

1. **Ajukan permohonan** dengan jumlah karyawan dan tempat hal itu dapat diperiksa, jalur masuk (mitra referal yang pelanggannya sudah membayar, atau perusahaan yang sudah mapan), kedua negara beserta pertanyaannya, detail perusahaan, beberapa pertanyaan tentang pengalaman, dan referensi. Agen adalah perusahaan dengan sedikitnya 3 karyawan. Usaha yang lebih kecil melihat jalan menuju program referal, dan tidak ada yang disimpan. Seseorang membaca setiap permohonan.
2. Ikuti [wawancara](#agent-interview).
3. Terima undangan sebelum tanggal yang ditampilkan, dengan membaca dan menandatangani perjanjian. Rediacc lalu ikut menandatangani, dan PDF dapat diunduh. Dua bahasa dan pertanyaan tentang nama bekerja seperti di [program referal](#join-the-referral-program).

Agen yang aktif mendapati kartu berisi tautan dan kode pribadi, pendapatan, tautan ke laporan dan kalkulator, daftar pelanggan, materi yang perlu dibaca sebelum berbicara dengan pelanggan, dan perjanjian. Salinan bertanda tangan dapat diunduh. Setahun sekali, pernyataan singkat menegaskan bahwa pekerjaannya tetap independen. Versi baru perjanjian ditampilkan untuk dibaca dan ditandatangani.

Kadang pelanggan datang berkat pekerjaan agen, tetapi tanpa tautan atau kode, atau ada pihak lain yang juga terlibat. Agen dapat melaporkan pelanggan ini di halaman yang sama, juga setelah perjanjian berakhir. Halaman meminta nama, alamat email akun, hari kontak pertama, dan apa yang dilakukan agen. Agen memberi tahu kontak di pihak pelanggan sebelum mengirim laporan. Seseorang memutuskan dan memberikan alasannya. Jika mitra lain yang memiliki pelanggan itu, agen dapat memperoleh bagian.

## Wawancara agen

Halaman di **/account/partner-program/interview** ditujukan bagi calon yang diundang, dan halaman agen menautkan ke sana. Halaman sambutan menjelaskan apa yang terjadi, dan teks persetujuan muncul sebelum pertanyaan apa pun. Jawaban dapat diucapkan atau ditulis. Kedua cara memakai pertanyaan yang sama dan bernilai sama.

Dalam percakapan lisan, sebuah AI yang berbicara dengan calon, bukan manusia. Uji mikrofon dilakukan lebih dulu, dan percakapan dapat dihentikan kapan saja lalu dilanjutkan secara tertulis. Draf tertulis disimpan sambil diketik, dan jawaban yang sudah dikirim tidak dapat diubah.

Seseorang membaca jawaban dan memutuskan. Tidak ada skor. Jawaban disimpan sebagai teks sampai tanggal yang ditampilkan di halaman, dan suaranya tidak disimpan. Halaman yang sama mengunduh atau menghapusnya. Jika permohonan belum diputuskan, permohonan kembali ke seseorang, yang dapat mengundang calon ke wawancara baru. Setelah percakapan lisan, calon dapat membaca teks tertulisnya dan menyampaikan apa yang salah di dalamnya, sampai keputusan diambil.

## Pemberitahuan pengakhiran

Setiap pihak dapat mengakhiri perjanjian yang sudah ditandatangani. Pemilik atau admin menyampaikan pemberitahuan di portal dengan **Akhiri**, di halaman utama referal atau halaman agen. Portal lebih dulu menampilkan tanggal berakhir dan dapat meminta pemeriksaan identitas. Pemberitahuan lewat surat atau email juga berlaku, dan seseorang di Rediacc mencatatnya. Sampai tanggal berakhir, semuanya berjalan seperti sebelumnya. Jangka waktu pemberitahuan dan aturan untuk masa setelah berakhir ada di perjanjian, yang tetap tersedia sebagai PDF. Agen penjualan yang menyampaikan pemberitahuan bisa kehilangan pembayaran pada akhir perjanjian, jadi bagian perjanjian tentang hal itu sebaiknya dibaca dulu.

Setelah berakhir, tautan dan kode tidak menghitung pelanggan baru, daftar perkenalan tetap terlihat, dan komisi yang sudah diperoleh tetap berlaku. Mitra dapat bergabung kembali di kemudian hari, dan kadang seseorang memutuskan terlebih dahulu.

Akun tidak dapat ditutup selama masih memegang perjanjian, masih memiliki uang yang belum dibayarkan kepadanya, atau masih dapat memperoleh komisi dari pelanggan yang diperkenalkan. Setelah perjanjian referal berakhir, pemilik dapat menunggu komisi tersebut, atau melepaskannya dan langsung menutup akun. Pelepasan tidak dapat dibatalkan. Komisi agen penjualan tidak dapat dilepaskan, jadi akun itu tetap terbuka sampai tidak ada lagi komisi yang mungkin datang.

## Papan peringkat dan cara keluar

Halaman di **/account/partner-program/leaderboard** menampilkan kemajuan pribadi dan lencana. Jika cukup banyak mitra ikut serta, halaman menambahkan perbandingan, lalu pencapaian bersama, dan kemudian sepuluh mitra teratas, masing-masing dengan rentang jumlah pelanggan. Nama hanya tampil jika mitra menjawab ya. Semua yang lain tampil sebagai "Mitra". Daftar ini baru dimulai setelah pemberitahuan sebelumnya disertai pratinjau. Halaman tidak pernah menampilkan uang atau siapa pelanggannya.

Pertanyaan tentang nama muncul saat penandatanganan. Mitra memilih nama yang ditampilkan, dan nama itu boleh berbeda dari nama usaha. Jawaban dapat diubah di halaman ini kapan saja dengan satu klik, dan tidak mengubah apa pun pada perjanjian atau penghasilan. Seseorang di Rediacc dapat menarik sebuah nama, misalnya jika nama itu milik usaha lain. Halaman lalu menampilkan alasannya, dan mitra dapat memilih nama lain.

**Keluar dari papan peringkat** menghapus mitra dari apa yang dilihat orang lain, seketika dan kapan saja. Perjanjian dan komisi tetap sama, dan **Kembali bergabung** memasukkannya lagi.

## Obrolan mitra

Di halaman **/account/partner-program/chat**, sebuah AI menjawab pertanyaan tentang produk dan program kemitraan dari dokumentasi publik dan panduan penjualan, dengan tautan ke sumbernya. AI bisa salah, jadi halaman yang ditautkan sebaiknya diperiksa. Hasil terbaik diperoleh jika pertanyaan diajukan dalam bahasa Inggris. Nama pelanggan dan rahasia tidak boleh dimasukkan ke obrolan, dan halaman menjelaskan bagaimana teksnya ditangani. Obrolan ini untuk mitra aktif.

## Ajak Teman, dapat hadiah

Halaman di **/account/refer** ditujukan bagi pelanggan bisnis. Mitra aktif membagikan tautan mitra sebagai gantinya. Halaman ini dijelaskan di [Langganan & Lisensi](/id/docs/subscription-licensing#refer-and-earn).

## Terkait

- [Pelanggan, transaksi, dan penawaran mitra](/id/docs/partner-portal-customers)
- [Administrasi mitra](/id/docs/admin-portal-partners)
- [Langganan & Lisensi](/id/docs/subscription-licensing)
