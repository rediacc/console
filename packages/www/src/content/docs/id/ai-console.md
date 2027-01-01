---
title: AI di Portal Web
description: "Obrolan AI di portal: apa yang bisa dilakukan, kapan bertanya sebelum mengubah sesuatu dan kapan tidak, penyedia AI, serta pemakaian dan kredit."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: id
sourceHash: "e12403391693ffdb"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Portal web memiliki tiga halaman AI: obrolan asisten, daftar penyedia yang dipakai obrolan, dan halaman yang melaporkan pemakaian model serta saldo kredit Rediacc AI. Obrolan membaca profil AI-nya dari konfigurasi terenkripsi, jadi pengiriman dinonaktifkan selama konfigurasi terkunci ([Penyimpanan Konfigurasi](/id/docs/config-storage)).

**Apakah obrolan mengubah sesuatu tanpa bertanya?** Untuk beberapa hal, ya. Obrolan bertanya sebelum beberapa langkah dan membuat perubahan lain tanpa bertanya, seperti snapshot cadangan, fork, dan perubahan di dalam fork. Aturannya ada di [Obrolan Asisten](#assistant-chat).

## Obrolan Asisten

Obrolan di **/account/console/ai** adalah percakapan dengan model yang dapat membaca dan mengoperasikan infrastruktur organisasi melalui perintah yang sama dengan [konsol web](/id/docs/web-console). Asisten menjawab pertanyaan seperti repositori mana yang berjalan, kapan setiap cadangan terakhir dibuat, atau apakah ada yang tidak sehat, lalu bertindak berdasarkan jawabannya.

1. Buka obrolan dan ketik pertanyaan atau instruksi. Tombol Hentikan mengakhiri balasan yang masih ditulis. [Perintah](#commands-in-the-text-box) masuk ke kotak yang sama.
2. Agar tidak perlu menyebut sumber daya, buka obrolan dari halaman mesin atau repositori. Sumber daya itu lalu dilampirkan sebagai konteks.
3. Jika perlu, pilih model dan tingkat usaha. Keduanya mengikuti profil penyedia secara default dan berlaku untuk pesan berikutnya.
4. Periksa setiap perintah yang ditahan obrolan untuk disetujui. Obrolan menampilkan perintah lengkapnya, dan satu persetujuan menjalankan perintah itu satu kali. Beberapa persetujuan memerlukan ketukan passkey. Izin Berbahaya tidak mencakup perintah yang diusulkan AI ([Persetujuan](/id/docs/config-storage#approvals)).

AI bisa keliru. AI bertanya sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan: AI membaca log dan file, mengambil snapshot cadangan, membuat fork, dan melakukan perubahan di fork yang dapat dibatalkan. Perintah shell yang diizinkan di sebuah fork dapat menghapus file di sana. Siapkan cadangan yang sudah diuji sebelum memulai.

Pesan yang diedit menyimpan versi sebelumnya, dan panah versi berpindah antarcabang. Percakapan diurutkan menurut pemakaian terakhir dan dapat disematkan, dibuka kembali, atau dihapus. Untuk membuka percakapan tersimpan, kunci konfigurasi harus terbuka. Penghitung token di samping balasan menampilkan token masukan dan keluaran, dan penanda kredit menampilkan saldo jika Rediacc AI adalah penyedianya.

## Perintah di kotak teks

Kotak teks obrolan menerima perintah selain kata-kata. Perintah langsung dijalankan, dan tidak ada model yang ditanya. Ini juga berfungsi di tempat yang belum memiliki penyedia AI.

1. Ketik `rdc` dan spasi. Kotak berubah menjadi baris perintah dengan saran. Atau ketik `/` untuk membuka menu berisi hal yang bisa dilakukan obrolan, seperti perintah, resep, proses, obrolan baru, dan bantuan. Jika terus mengetik, perintah yang cocok juga ditemukan.
2. Tekan Enter untuk menjalankan baris. Perintah yang memerlukan persetujuan bertanya terlebih dahulu, seperti di mana pun di konsol. Baris yang kurang sesuatu tidak dijalankan, dan **Isi sebagai formulir** membuka formulirnya di tempat.
3. Tempel beberapa baris yang masing-masing diawali `rdc` untuk mendapatkan satu daftar. Daftar itu menampilkan setiap langkah dan apa yang menghalangi sebelum yang pertama dijalankan, dan yang pertama gagal menghentikan sisanya.
4. Tekan panah atas di kotak kosong untuk memunculkan kembali perintah terakhir.

Perintah yang dikenal tanpa `rdc` hanya ditawarkan sebagai perintah. Enter mengirimnya ke asisten sebagai kata-kata. **Tanya asisten saja** melakukan hal yang sama dengan baris yang diawali `rdc`.

**Apakah asisten membaca perintah ini?** Bersama pesan berikutnya, ya: perintah dan hingga 4.000 karakter keluarannya dikirim ke penyedia AI. Setiap perintah menyatakannya, dan satu tekanan merahasiakannya dari asisten. **Rahasiakan perintah saya dari asisten** di menu pengaturan obrolan melakukan ini untuk semua perintah satu orang. Pemilik dan admin dapat melakukannya untuk semua anggota di halaman penyedia AI.

Perintah yang dijalankan saat tidak ada percakapan terbuka berada di bawah **Perintah saya**. Asisten tidak pernah membacanya.

**Apa yang sedang berjalan?** Selama sebuah perintah berjalan, gagal tanpa sempat dilihat, atau menunggu jawaban, sebuah tanda kecil di samping tombol kirim memberitahukannya. Menekan tanda itu, atau mengetik `/runs` di kotak kosong, membuka daftar singkat di atas kotak, dan dari situ setiap proses bisa dibuka. Di halaman lain, tanda itu berada di samping tombol asisten. Semua proses dari 30 hari terakhir ada di [Proses](/id/docs/portal-runs).

## Pengaturan Portal di Obrolan

Obrolan dapat membantu soal portal itu sendiri. Obrolan menjawab dengan tombol dan kartu yang digambar oleh halaman, dan tidak ada yang terbuka atau berubah sebelum diklik.

1. **Temukan pengaturan.** Tanyakan di mana letak suatu pengaturan, misalnya “Di mana saya menambahkan anggota?”. Jawabannya berisi tombol **Tunjukkan** yang membuka halaman dan membingkai pengaturan itu sejenak. Jika suatu peran tidak dapat membuka halaman, obrolan menyebutkan siapa yang bisa.
2. **Dapatkan tips keamanan.** Tanyakan “Apa yang akan membuat kami lebih aman?”. Pemilik dan admin melihat paling banyak tiga poin terbuka dari [daftar periksa keamanan](/id/docs/organization-security), masing-masing dengan tombol ke halamannya. Browser yang membuat daftar ini, dan AI tidak melihatnya.
3. **Ubah pengaturan pribadi.** Mintalah bahasa portal lain, tampilan gelap atau terang, atau agar pemberitahuan popup diaktifkan atau dinonaktifkan. Sebuah kartu menampilkan nilai lama dan nilai baru. **Ubah** menerapkannya, dan **Urungkan** mengembalikan nilai lama.
4. **Perketat sebuah aturan.** Pemilik dan admin dapat mewajibkan autentikasi dua faktor untuk semua orang, atau menetapkan waktu tidak aktif yang lebih singkat. Kartu menyebutkan lebih dulu siapa yang terkena aturan, dan setiap perubahan memerlukan passkey. Aturan hanya dapat dilonggarkan di halamannya sendiri.

Obrolan tidak mengubah anggota, peran, paket, pembayaran, kata sandi, atau brankas. Obrolan menyebutkan halaman tempat seseorang melakukannya. Jangan mengetik kata sandi, kunci, atau kode pemulihan di obrolan, karena obrolan disimpan.

## Penyedia AI

Daftar di **/account/console/ai-providers** menentukan model mana yang dapat dipakai asisten. Penyedia adalah sebuah profil: preset (seperti Anthropic atau endpoint kustom), base URL, model, ukuran keluaran maksimum, dan tingkat usaha default opsional. Kunci ditulis ke konfigurasi terenkripsi, dan server akun menyimpannya hanya dalam bentuk terenkripsi. Untuk obrolan, layanan perintah yang di-hosting hanya membuka kunci penyedia yang sedang dipakai, di memori kerjanya ([apa yang dibukanya, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Dengan layanan perintah yang di-hosting sendiri, Rediacc tidak dapat membukanya.

1. Pilih **Tambahkan penyedia**, isi profil, lalu simpan. Tombol Edit mengubah profil yang sudah ada, dan kunci yang dikosongkan mempertahankan kunci tersimpan.
2. Pilih **Uji**. Panggilan nyata harus memakai alat uji dan menjawab. Hasilnya menampilkan lulus atau gagal beserta alasannya, status HTTP, latensi, dan kemampuan yang teramati (streaming, alat).
3. Pilih **Jadikan default** untuk menetapkan profil awal asisten. **Hapus** menghapusnya dari konfigurasi.

Penyedia terbatas pada satu konfigurasi. Penyedia organisasi berlaku untuk setiap tim yang tidak memiliki penyedia sendiri, dan penyedia tim didahulukan untuk tim tersebut. Pemilik dan admin mengelola penyedia organisasi, dan admin tim mengelola penyedia timnya. Blok kebijakan model di halaman yang sama membatasi model mana yang boleh dipakai anggota.

Pada setiap pesan, asisten mengirim kepada model bahasa portal dan peran orang yang menulis. Pemilik atau admin dapat mengaktifkan agar nama orang itu, nama timnya, dan nama organisasi juga dikirim. Pada awalnya ini nonaktif. Mengaktifkannya memerlukan passkey. Alamat email tidak ditambahkan. Model dapat mengulang detail ini dalam jawaban, dan jawaban disimpan bersama obrolan.

## Rediacc AI

Rediacc AI direncanakan untuk paket Enterprise dan belum tersedia. Dengannya, organisasi tidak memerlukan kunci penyedia sendiri. Rediacc memilih modelnya, dan pemanggilan dibayar dengan kredit. Layanan ini akan ditawarkan dengan paket Enterprise, di negara-negara yang diizinkan oleh penyedia model.

1. Jika sudah tersedia, pemilik atau administrator membuka **/account/ai-credits** dan menyetujui teks tentang Rediacc AI untuk organisasi. Anggota dapat membaca teks itu.
2. Persetujuan dapat ditarik di halaman yang sama atau lewat email ke [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI lalu berhenti untuk organisasi tersebut.

Anthropic Ireland, Limited menjawab obrolan, dan Cloudflare, Inc. meneruskannya. Keduanya adalah subprosesor Rediacc, dan [Perjanjian Pemrosesan Data](/id/data-processing-agreement) menyebutkan nama mereka. Rahasia yang dikenali disamarkan lebih dulu; rahasia yang tidak dikenali dan data pribadi tidak disamarkan. Rahasia dengan kurang dari enam karakter tidak selalu disamarkan. Jangan gunakan Rediacc AI dengan kategori khusus data pribadi (misalnya data kesehatan) atau informasi yang tunduk pada rahasia profesi. [Kebijakan Privasi](/id/privacy-policy) menyebutkan berapa lama teks dan catatan disimpan.

## Pemakaian dan Kredit AI

Halaman di **/account/ai-credits**, yang ditampilkan sebagai tab AI di pengaturan akun, melaporkan pemakaian model dan saldo kredit Rediacc AI.

1. Pilih periode. Periode ini menentukan rentang untuk setiap tabel.
2. Baca pemakaian menurut hari, model, dan anggota: panggilan, panggilan gagal, serta token masukan, keluaran, dan token masukan dari cache. Pemilik dan admin melihat setiap anggota, dan anggota hanya melihat miliknya sendiri.
3. Pilih **Ekspor CSV** untuk mengunduh periode tersebut.

Pada paket yang menyertakan Rediacc AI, lot kredit menampilkan apa yang diberikan, kapan masing-masing berakhir, dan statusnya (aktif, kedaluwarsa, atau dananya dikembalikan). Saldo yang rendah ditandai, dan kredit ditambahkan melalui dukungan. Halaman memberi tahu jika Rediacc AI dimatikan untuk organisasi atau dijeda untuk semua orang. Pemakaian dengan kunci penyedia milik organisasi juga muncul di sini.

## Terkait

- [Operasi Agentik](/id/docs/agentic-operations)
- [Konsol web](/id/docs/web-console)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
