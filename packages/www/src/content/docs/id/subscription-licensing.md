---
title: "Langganan & Lisensi"
description: "Bagaimana paket, mesin, dan lisensi repositori saling terkait, serta cara memeriksa dan menyegarkan lisensi dari CLI."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: id
sourceHash: "bbce4734116655b2"
---

# Langganan & Lisensi

Lisensi menentukan berapa banyak mesin yang dicakup sebuah langganan dan apakah repositori boleh dibuat, diubah ukurannya, atau dicadangkan. Tiga bagian bekerja sama. Server akun menandatangani lisensi dan melacak pemakaian. `rdc` di workstation meminta lisensi dan memasangnya di mesin melalui SSH. Agen Rediacc di setiap mesin memvalidasi lisensi terpasang secara lokal, tanpa memanggil server akun.

## Dua jenis batas

- **Lisensi** mencakup mesin: setiap lisensi mencakup hingga 5 mesin pada saat yang sama. Mesin baru gratis selama 7 hari pertama. Lihat [Mesin dan klaster](/id/docs/subscription-licensing-slots).
- **Lisensi repositori** adalah file bertanda tangan yang mengotorisasi satu repositori di satu mesin. File ini memuat batas paket dan tanggal kedaluwarsa. Lihat [Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations).

Batas paket berasal dari satu tabel di modul bersama (shared package), dan sebuah pengujian menjaga agar sel lisensi dan tim di [halaman harga](/id/pricing) sesuai dengan tabel itu. Enterprise dijual oleh mitra bersertifikat di negara pelanggan, atau langsung oleh Rediacc.

| Paket | Lisensi | Mesin | Ukuran repositori (GB) | Penyiapan per bulan | Pengguna | Repositori | CPU per mesin |
|---|---|---|---|---|---|---|---|
| Lisensi gratis | 1 | Berapa pun | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 sampai {{limit:PROFESSIONAL.floatingMax}} | 5 per lisensi | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per lisensi | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 sampai {{limit:BUSINESS.floatingMax}} | 5 per lisensi | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per lisensi | Tanpa batas | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ke atas | 5 per lisensi | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per lisensi | Tanpa batas | Tanpa batas | Tanpa batas |

Ukuran repositori dan penyiapan per bulan untuk Enterprise adalah nilai default yang dapat dinaikkan oleh penawaran harga Enterprise. Harga ada di [halaman harga](/id/pricing).

## Bagaimana perintah repositori dilisensikan

1. Masuk dengan `rdc auth login`.
2. Jalankan perintah repositori seperti `rdc repo create` atau `rdc repo up`.
3. Jika lisensi yang diperlukan tidak ada atau kedaluwarsa, `rdc` meminta lisensi baru dari server akun.
4. `rdc` menulis lisensi bertanda tangan ke mesin, yang memvalidasinya secara lokal sebelum operasi dilanjutkan.

Jika operasi berlisensi pertama tidak menemukan lisensi, proses otorisasi dimulai di terminal interaktif: CLI mencetak sebuah URL, mencoba membuka browser, dan mencoba sekali lagi setelah disetujui. Lingkungan non-interaktif tidak pernah menunggu browser. Lingkungan tersebut memerlukan token dengan cakupan terbatas:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Mengatur `REDIACC_TOKEN` dan `REDIACC_ACCOUNT_SERVER` di lingkungan juga bisa. Batasi cakupan token pada operasi yang diperlukan otomatisasi. Lihat [CLI dan agen server](/id/docs/cli-and-server-agent) untuk pembagian antara workstation dan server.

<a id="license-check"></a>

## Yang dikirim saat pemeriksaan lisensi

`rdc` meminta lisensi ke server akun saat sebuah aplikasi dibuat, disalin, dipindahkan, atau dipulihkan. Mesin memperpanjangnya sendiri, kira-kira setiap 30 hari, atau kira-kira setiap 4 hari untuk salinan. Lisensi tanpa akun diperpanjang setiap 48 jam. Aplikasi yang sudah berjalan tidak pernah memerlukan kontak ini.

| Dikirim | Tujuan | Disimpan |
|---|---|---|
| Kode mesin: hash dari ID perangkat keras, ID sistem, dan alamat kartu jaringan | Mengikat lisensi ke mesin dan menghitung mesin | 13 bulan setelah pemakaian terakhir |
| Jumlah CPU | Memeriksa ukuran mesin menurut paket | 400 hari |
| ID aplikasi dan aslinya, apakah itu asli atau salinan, dan ukuran yang diminta | Menerbitkan lisensi yang tepat | Dalam riwayat lisensi 13 bulan setelah lisensi terakhir aplikasi, atau selama riwayat itu ada jika tidak ada organisasi yang tercatat untuk aplikasi. Selebihnya 400 hari |
| ID aplikasi, disimpan bersama organisasi pemiliknya | Memulihkan data milik pelanggan kapan saja, dan melindungi dari penyalahgunaan | Selama akun ada, lalu checksum ID tanpa akun selama 24 bulan. Dengan lisensi gratis, ID disimpan tanpa batas waktu: satu lisensi seperti itu per aplikasi |
| ID penyimpanan | Mengikat lisensi ke penyimpanan itu | 400 hari |
| Untuk aplikasi yang bukan satu disk terenkripsi, seperti Kubernetes: tipe, ukuran, waktu perubahan, dan hak akses penyimpanan. Untuk aplikasi lainnya, ID disk terenkripsi | Mengetahui jika lisensi dipakai di tempat lain | Tidak disimpan |
| Akun yang sedang masuk | Mengetahui siapa yang meminta | 400 hari |
| Apakah pekerjaannya baru atau pemulihan, dan dari aplikasi mana | Pemulihan tidak pernah menunggu | Tidak disimpan |
| Apakah `rdc` berjalan untuk agen AI | Mesin dicatat sebagai milik agen | Selama mesin ada |
| Saat perpanjangan, lisensi saat ini atau tanggal-tanggalnya | Membuktikan perpanjangan dan melewati yang belum waktunya | Tidak disimpan |
| Versi `rdc` | Menolak versi yang sudah usang | Tidak disimpan. Dengan lisensi gratis 3 tahun, bersama persetujuannya |
| Hanya untuk lisensi gratis, persetujuan atas Ketentuan Layanan dan pernyataan tentang negara yang ditutup | Bukti | Persetujuan 3 tahun, pernyataan 5 tahun sejak akhir tahun pembuatannya |

Alamat IP tidak disimpan bersama lisensi. Untuk lisensi gratis, hash berkunci dari alamat itu disimpan selama 72 jam. Negara asal alamat menentukan apakah lisensi baru dimungkinkan di sana. Kami menyimpan negara itu selama pernyataan tersebut disimpan. Lihat [Negara yang ditutup](/id/docs/installation#closed-countries).

Permintaan lisensi tidak memuat nama mesin dan aplikasi maupun isi file. Secara terpisah, `rdc` menulis [log aktivitas](/id/docs/account-security-activity) organisasi: nama mesin dan aplikasi, perintah, hasilnya, dan teks kesalahan, disimpan selama tiga bulan. Dengan [server akun sendiri](/id/docs/on-premise), mesin hanya berkomunikasi dengan server tersebut.

## Bagaimana paket berbayar dimulai, diperpanjang, dan berakhir

Paket berbayar langsung dimulai dan ditagih dengan faktur. Pembayaran jatuh tempo dalam 14 hari, dan akun yang fakturnya masih belum dibayar sekitar 7 hari setelah itu kembali ke paket yang sudah dibayar sebelumnya, atau jika tidak ada, ke paket gratis. Lisensi pertama sebuah bisnis yang memesan satu tahun di portal akun dan belum pernah membayar faktur kepada kami dimulai dengan tanggal berakhir yang lebih awal, yang disebutkan di halaman pesanan. Pembayaran memberinya masa penuh sejak hari pertama. Tidak ada uji coba untuk paket berbayar. Mitra Rediacc bersertifikat dapat menerbitkan lisensi uji coba kepada pelanggan yang serius mempertimbangkan Enterprise: paling lama 30 hari di paling banyak 10 mesin, satu kali per pelanggan.

Paket bulanan diperpanjang dengan faktur. Faktur untuk bulan berikutnya terbit 14 hari sebelum bulan yang sudah dibayar berakhir dan jatuh tempo pada hari terakhir bulan itu. Pemilik dan admin menerima pengingat lewat email. Mulai tanggal jatuh tempo, portal juga menampilkan kepada mereka apa yang masih terutang, detail bank, dan hari ketika paket akan berubah.

Paket tahunan milik bisnis juga diperpanjang dengan faktur. Email 60 hari sebelumnya menyebutkan harga tahun berikutnya. Faktur terbit 30 hari sebelum tahun yang sudah dibayar berakhir dan jatuh tempo pada hari terakhir tahun itu. Paket tahunan milik perorangan berakhir setelah satu tahunnya: email dikirim kira-kira satu bulan sebelumnya, dan sejak saat itu paket yang sama dapat dipesan lagi tanpa kehilangan hari yang sudah dibayar.

Ketika Ketentuan Layanan berubah, paket berbayar tetap berjalan dengan versi yang telah disetujui, sampai periode yang dibayar berakhir. Periode berikutnya baru ditagih setelah pemilik atau admin menyetujui versi baru.

Paket Free (akun terdaftar tanpa biaya) adalah titik awal setiap akun baru, dan menjadi dasar yang selalu tersedia. Akun kembali ke paket ini ketika langganan berbayar berakhir, karena diakhiri atau karena faktur tidak dibayar. Repositori yang berjalan tetap berfungsi setelah langganan berakhir. Lihat [Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations) untuk mengetahui apa yang berhenti dan kapan.

Kanal Edge dan Stable memiliki akun, paket, dan batas yang sama. Lihat [Kanal Rilis](/id/docs/release-channels).

## Pesanan, harga, dan PPN

Halaman pemesanan menanyakan siapa yang memesan: bisnis, badan publik atau organisasi lain, atau perorangan. Di atas tombol pesan, halaman ini menampilkan paket, jumlah lisensi, periode penagihan, harga, PPN, dan kapan paket diperpanjang atau berakhir. Negara penagihan menentukan mata uang: euro di Uni Eropa, Islandia, Liechtenstein, Norwegia, Swiss, Britania Raya, Andorra, Monako, San Marino, dan Vatikan, dolar AS di tempat lain. Jika suatu negara memiliki lebih dari satu mata uang, halaman pemesanan dan menu **Lokasi dan bahasa** menyediakan pilihannya. Harga kemudian diambil dari daftar mata uang tersebut, dan PPN dari negara penagihan. Periode yang sudah dibayar tetap memakai mata uangnya. Faktur dibayar dengan transfer bank.

| Siapa yang memesan | Harga yang ditampilkan | PPN pada faktur |
|---|---|---|
| Bisnis di negara Uni Eropa lain, nomor PPN terkonfirmasi | Tanpa PPN | Tidak ada, bisnis melaporkannya sendiri (reverse charge) |
| Bisnis di luar Uni Eropa | Tanpa PPN | Tidak ada, kecuali hukum negara atau negara bagian tersebut mewajibkan pajak; ditampilkan sebelum pemesanan |
| Bisnis lainnya | Tanpa PPN | Ditambahkan, dan ditampilkan sebelum pemesanan |
| Perorangan di Uni Eropa | Harga total dengan PPN | Sudah termasuk, dan ditampilkan pada faktur |
| Perorangan di luar Uni Eropa | Harga total | Pajak negara tersebut, jika terutang, dan ditampilkan pada faktur |

Pelanggan perorangan dapat memesan Professional dan Business, per bulan atau per tahun. Halaman [Di mana Rediacc tersedia](/id/availability) menampilkan untuk setiap negara apa yang dapat dipesan oleh perusahaan dan pelanggan perorangan, dan mengapa sesuatu belum dimungkinkan. Enterprise, penawaran harga, kredit AI, Kebijakan Pemeliharaan, dan layanan berbayar hanya untuk bisnis dan organisasi lain. [Halaman harga](/id/pricing) menampilkan harga total untuk setiap negara Uni Eropa di bawah **Perorangan (dengan PPN)**. Harga untuk bisnis di halaman tersebut belum termasuk PPN.

Penambahan lisensi, atau perpindahan dari Professional ke Business, langsung berlaku. Hanya selisih untuk sisa hari periode yang dibayar yang ditagih, dan akhir periode tetap sama. Jika faktur itu tidak dibayar, hanya perubahannya yang dibatalkan dan paket berbayar tetap berlanjut. Perpindahan dari penagihan bulanan ke tahunan memulai periode baru, dan hari yang belum terpakai dari bulan yang sudah dibayar dipotong dari faktur baru. Pengurangan lisensi dimungkinkan mulai periode berikutnya, melalui dukungan.

## Mengakhiri dan membatalkan

Paket berbayar dapat diakhiri kapan saja. Paket tetap berjalan sampai akhir periode yang sudah dibayar, dan tidak ada faktur lagi yang diterbitkan. Ada tiga cara:

1. Pemilik mengakhirinya di halaman langganan portal (**/account/subscription**). Sampai hari terakhir, pengakhiran tersebut dapat ditarik kembali di sana.
2. Halaman [Akhiri perjanjian di sini](/id/cancel-contract) dapat dipakai tanpa masuk. Setiap halaman situs web menautkannya di bagian bawah.
3. Email ke [contact@rediacc.com](mailto:contact@rediacc.com).

Portal dan halaman tersebut langsung mengonfirmasi penerimaannya lewat email, dengan tanggal dan waktu. Setelah pernyataan dibuat di halaman tersebut, pemilik akun juga menerima email berisi tombol untuk melaksanakannya. Jika tombol itu tidak dipakai, seseorang akan melaksanakannya, dan pernyataan tersebut terhitung sejak saat diterima.

Perorangan juga dapat membatalkan pesanan dalam 14 hari, tanpa alasan, di portal atau di halaman [Batalkan perjanjian](/id/withdraw-contract). Uang yang sudah dibayarkan dikembalikan melalui transfer bank dalam 14 hari. Hari pemakaian hanya ditagih jika saat memesan pelanggan meminta agar layanan dimulai sebelum 14 hari tersebut berakhir. Akun kemudian kembali ke paket yang dimilikinya sebelum pesanan. Setelah pembatalan, paket berikutnya milik orang yang sama dimulai ketika pembayarannya telah diterima.

## Memeriksa dan menyegarkan lisensi

Tampilkan status langganan, atau status satu mesin:

```bash
rdc plan status
rdc plan status -m <machine>
```

Segarkan lisensi satu repositori di sebuah mesin:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

Ref `--repo` harus dapat di-resolve dalam konfigurasi `rdc` lokal. Repositori yang ditemukan di mesin tetapi tidak ada di konfigurasi dilaporkan sebagai kegagalan. Untuk detail lisensi terpasang, termasuk status perpanjangan, jalankan `rdc machine status <machine> --licenses`.

## Lisensi uji coba

Tab Lisensi uji coba di pengaturan akun (**/account/eval-licenses**) mencantumkan lisensi uji coba yang diterbitkan untuk organisasi, biasanya oleh mitra Rediacc yang menjalankan proof of concept. Setiap baris menampilkan edisi, tanggal terbit, masa berlaku beserta sisa hari, dan status. **Unduh** menyimpan file lisensi dari lisensi uji coba yang aktif dan dinonaktifkan setelah kedaluwarsa. Setelah kedaluwarsa, lisensi langsung tidak berlaku. Peringatan email mengikuti preferensi untuk kedaluwarsa lisensi uji coba di [Pemberitahuan Portal dan Notifikasi Email](/id/docs/portal-notifications).

## Ajak Teman, dapat hadiah

Ketika program dibuka, pelanggan bisnis menemukan **/account/refer** di portal. Halaman itu memuat tautan pribadi dan teks singkat untuk dibagikan. Halaman tersebut menyebutkan hadiahnya, yaitu potongan uang dari faktur atau tambahan repositori, dan teman yang diajak juga bisa mendapat hadiah. Aturan di halaman itu menyatakan kapan hadiah diberikan dan apakah ada batasnya. Tidak ada hadiah untuk akun atau perusahaan milik pelanggan sendiri, atau untuk teman yang diperkenalkan oleh mitra Rediacc. Teman baru mungkin diperiksa oleh seseorang terlebih dahulu.

Potongan uang dari faktur bekerja dengan dua cara. Bagi teman yang diajak, potongan itu adalah diskon dan menurunkan harga sebelum PPN. Bagi pelanggan yang membagikan tautan, potongan itu adalah hadiah: PPN dihitung atas harga penuh, dan hadiah dikurangkan dari total. Faktur menampilkannya di bawah total. Hadiah ini berupa jumlah dalam dolar AS. Faktur dalam euro menampilkan nilai yang sama dalam euro, dengan kurs dari daftar harga euro. Jika nilai faktur lebih kecil, sisanya hangus.

Pelanggan yang mengetahui Rediacc dari seorang mitra dapat memasukkan kode mitra di halaman langganan. Jangka waktu yang ditampilkan di sana dihitung sejak pendaftaran pertama perusahaan, bukan setiap akun. Kode ini bukan kode diskon.

## Terkait

- [Mesin dan klaster](/id/docs/subscription-licensing-slots)
- [Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations)
- [Perpanjangan lisensi di mesin](/id/docs/subscription-licensing-renewal)
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Instalasi On-Premise](/id/docs/on-premise)
