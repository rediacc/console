---
title: "Model Keamanan: Konsol, Mesin, dan Browser"
description: "Bagaimana layanan perintah, pas mesin, dan browser melindungi rahasia, dan apa yang tidak dapat dicegah desain apa pun."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: id
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model keamanan: konsol, mesin, dan browser

Halaman ini membahas apa yang melindungi perintah yang dijalankan dari konsol web, bagaimana orang menjangkau mesin, dan apa yang dijaga browser. Model yang lebih luas ada di [Model Keamanan](/id/docs/security-model).

## Layanan perintah

Layanan perintah menjalankan perintah untuk [konsol web](/id/docs/web-console) ([Proxy & Eksekutor](/id/docs/proxy-and-executor)).

- Browser memverifikasi kunci bertanda tangan milik layanan, yang dipatok (pinned) di aplikasi web dan CLI, sebelum menyegel apa pun untuknya.
- Apa yang disegel browser terikat pada sesi, organisasi, dan target.
- Sesi berakhir setelah 30 menit tidak aktif dan paling lama 8 jam.
- Setiap perintah dan keluarannya berpindah dalam keadaan tersegel antara browser dan layanan perintah, sehingga server akun di antara keduanya hanya membawa ciphertext.
- [Bagian berikutnya](#what-the-hosted-command-service-opens-and-for-how-long) menyebutkan apa yang dibuka layanan perintah yang di-hosting.
- Mesin tanpa identitas host yang tercatat ditolak sampai admin mencatatnya satu kali: pindai, lalu konfirmasi.

## Apa yang dibuka layanan perintah yang di-hosting, dan berapa lama

Konfigurasi disimpan dalam keadaan terenkripsi, dalam bagian-bagian terpisah. Browser atau `rdc` memberikan kepada layanan perintah yang di-hosting kunci bagian-bagian yang dibuka oleh suatu kegiatan, tersegel untuk layanan itu. Layanan membuka bagian-bagian ini di memori kerjanya. Selama terbuka, bagian-bagian itu dapat dibaca di dalam layanan. Layanan perintah yang di-hosting tidak pernah menerima kunci organisasi.

| Kegiatan | Apa yang dibuka layanan | Sampai kapan |
|---|---|---|
| Perintah pada mesin atau repositori | Mesin atau repositori itu beserta yang menjadi dependensinya, dengan kredensial dan rahasia repositori yang ada di antaranya. Selalu juga bagian dasar: entri akun, nilai default, kunci SSH konfigurasi, pengaturan infrastruktur, dan bagian status (id jaringan, dan dapat berisi data sertifikat), serta daftar salinan yang ditinggalkan rdc di mesin | Sampai perintah berakhir, begitu juga setiap pekerjaan yang kemajuannya diikuti perintah itu |
| Perintah yang tidak menyebut mesin atau repositori, seperti `repo list` atas semua mesin | Semua mesin, semua repositori beserta rahasianya, datastore, klaster, rencana pencadangan, token penyedia cloud, dan bagian dasar. Tidak termasuk token DNS Cloudflare dan tidak termasuk kunci penyedia AI | Sampai saat yang sama |
| Perintah pada konfigurasi itu sendiri, seperti `config show` atau `config set` | Seluruh konfigurasi, termasuk kunci semua penyedia AI. Beberapa dari perintah ini membuka lebih sedikit. `backup store key set` dan `backup store key remove` hanya membuka kunci penyimpanan cadangan yang disebutnya | Sampai saat yang sama |
| Obrolan AI | Seluruh konfigurasi yang dipakai obrolan: kunci SSH, kredensial dan rahasia semua repositori, token penyedia cloud, dan token DNS Cloudflare. Catatan repositori terhapus tetap berada di browser. Begitu juga kunci yang dapat menghapus di penyimpanan cadangan milik pelanggan sendiri. Dari kunci penyedia AI hanya yang sedang dipakai, dan tidak satu pun untuk model yang disediakan Rediacc | Sampai jawaban berakhir, begitu juga setiap pekerjaan dan tugas latar belakang yang dimulainya |
| Pengujian, daftar model, dan input suara dari sebuah penyedia AI | Hanya penyedia ini: kunci, alamat, dan pengaturannya | Sampai jawaban berakhir |
| Proses terjadwal, jendela waktu tanpa pengawasan, atau kunci mesin | Mesin dan repositori yang disetujui serta bagian dasar. Tanpa token penyedia cloud dan tanpa kunci penyedia AI | Sampai proses berakhir. Tugas yang sedang berjalan dapat berlanjut setelah jendela waktu jika orang yang membuka jendela memilih demikian, tetapi tidak pernah setelah persetujuan kedaluwarsa |
| AI yang terhubung melalui MCP jarak jauh | Mesin dan repositori dari izin akses beserta rahasianya (semuanya, jika izin akses tidak menetapkan batas) serta bagian dasar. Tanpa token penyedia cloud dan tanpa kunci penyedia AI | Sampai izin akses berakhir, versi yang lebih baru menggantikannya, atau layanan tertidur. Bagian-bagian itu tetap terbuka di antara panggilan |
| Layanan perintah yang di-hosting sendiri, atau `rdc` tanpa `--proxy` | Layanan perintah yang di-hosting tidak dipakai dan tidak membuka apa pun. Rediacc tidak menerima kunci atau rahasia konfigurasi yang dapat dibaca | Tidak berlaku |

- Beberapa perintah membuka lebih dari mesin, datastore, atau klaster yang disebutnya, karena perintah itu membandingkannya dengan bagian konfigurasi lainnya:
  - Semua repositori beserta rahasianya: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Repositori terhapus yang masih disimpan: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, dan `repo undelete`, yang mengembalikan salah satunya
  - Semua mesin: `cluster create`, `cluster scale`, `cluster destroy`
  - Semua datastore: `datastore delete`, `config reconcile`, `cluster destroy`
  - Token DNS Cloudflare: `cluster create`, `cluster destroy`, `machine infra push`
- Layanan juga menerima kunci yang membuka kebijakan konfigurasi dan kebijakan organisasi, serta satu kunci yang memeriksa langkah mana yang sudah disetujui. Tidak satu pun membuka bagian lain dari konfigurasi.
- Layanan tidak memegang kunci yang dapat menyimpan konfigurasi. Layanan mengembalikan setiap perubahan, lalu browser atau `rdc` memeriksa dan menyimpannya. Perubahan melalui MCP jarak jauh menunggu, tersegel, sampai seseorang menyetujuinya di browser.
- Repositori yang dibuat melalui layanan perintah yang di-hosting mendapat kuncinya di sana; layanan mengembalikannya dalam keadaan tersegel dan tidak menyimpan salinan.
- Obrolan AI yang menunggu persetujuan tidak memegang apa pun, kecuali pekerjaan yang dimulainya masih berjalan. Tugas latar belakang yang menunggu memegang konfigurasi sampai tugas itu berakhir.
- Obrolan sebuah tim tidak membuka konfigurasi organisasi bersama, kecuali satu penyedia AI yang dipakai obrolan darinya.
- Setelah waktu dalam tabel, tidak ada lagi yang memakai bagian-bagian yang dibuka. Memori tidak ditimpa pada saat itu.
- Beberapa perintah menulis satu kunci SSH ke file sementara saat terhubung dan menghapusnya sesudahnya.
- Tidak ada kontainer yang melayani dua organisasi.
- Persetujuan untuk proses terjadwal tersimpan tersegel di server akun sampai kedaluwarsa.
- Dengan `--proxy`, `rdc` bekerja melalui layanan perintah yang ditunjuknya, baik yang di-hosting maupun yang di-hosting sendiri.

Bagian ini tentang konfigurasi. [Kebijakan Privasi](/id/privacy-policy) menyebutkan obrolan, hasil perintah, dan laporan aktivitas mana yang diproses Rediacc.

## Akses mesin

Orang menjangkau mesin dengan pas mesin berumur pendek: sertifikat SSH yang berlaku sekitar 8 jam, diterbitkan di bawah otoritas yang dipegang admin. Anggota yang dihapus kehilangan akses mesin saat pas berakhir, atau langsung lewat pemutusan darurat.

## Di browser

- Kunci organisasi tetap berada di dalam satu background worker dan tidak dapat diekspor.
- Halaman menampilkan rahasia dalam bentuk tersamar dan menampilkan nilainya satu per satu, masing-masing selama 2 menit.
- Content security policy yang ketat hanya mengizinkan skrip dari origin aplikasi web itu sendiri.

## Apa yang tidak dapat dicegah desain apa pun

- Developer tools pada browser milik seseorang yang sudah terbuka kuncinya.
- Skrip yang berjalan di halaman saat kuncinya terbuka.
- Aplikasi web berbahaya yang disajikan server tak tepercaya.
- Ekstensi browser yang memiliki akses ke halaman.

## Terkait

- [Model Keamanan](/id/docs/security-model)
- [Konsol Web](/id/docs/web-console)
- [Proxy & Eksekutor](/id/docs/proxy-and-executor)
