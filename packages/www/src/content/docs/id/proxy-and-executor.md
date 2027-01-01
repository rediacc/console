---
title: Proxy & Eksekutor
description: Cara perintah dari browser dan thin client berjalan melalui layanan perintah yang membuktikan identitasnya sebelum apa pun dikirim kepadanya
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: id
sourceHash: "fdd407b762b26c62"
---

# Proxy & Eksekutor

Secara default, `rdc` berjalan di mesin operator dengan konfigurasi dan kunci SSH miliknya, dan terhubung langsung ke server. Model proxy membaginya menjadi dua: sebuah thin client dan sebuah **layanan perintah** (eksekutor) yang menjalankan pekerjaan. Tombol Jalankan di [konsol web](/id/docs/web-console) dan flag `--proxy` pada CLI sama-sama thin client dan memakai protokol yang sama.

## Maksud perintah

Thin client mengirim pengenal perintah (jalurnya dalam kontrak CLI, misalnya `repo up`) beserta parameternya. Layanan perintah mencari perintah itu dalam kontrak yang sama dan menjalankannya melalui koneksi SSH miliknya sendiri. Keluaran dialirkan kembali ke klien.

Layanan perintah adalah CLI yang dijalankan sebagai server dengan `rdc serve`, dalam salah satu dari dua penempatan:

- **`--mode daemon`** berjalan di host yang dikendalikan organisasi dan mendaftar seperti CLI lainnya (lihat [Pendaftaran dan sinkronisasi](/id/docs/config-storage-sync)). SSH tidak pernah keluar dari jaringan organisasi, dan tidak ada sistem Rediacc yang melihat rahasia. Mode ini memerlukan `REDIACC_TOKEN` yang diisi token akun dengan cakupan `proxy:exec` dan `audit:write`, dibuat oleh pemilik atau admin, dan mendengarkan di `127.0.0.1` kecuali `--host` menentukan lain. Alamat non-loopback ditolak kecuali `--tls-cert` dan `--tls-key` diberikan, dan dalam hal itu daemon melayani HTTPS, sehingga bearer token tidak pernah melintasi jaringan dalam bentuk teks biasa.
- **`--mode container`** berjalan di kontainer yang di-hosting Rediacc di setiap wilayah, terpisah untuk setiap organisasi. Layanan ini tidak menyimpan kunci konfigurasi. Layanan ini membuka bagian-bagian konfigurasi di memori kerjanya selama bekerja: [apa yang dibukanya, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Sesi yang di-hosting

Layanan perintah yang di-hosting tidak pernah menerima kunci organisasi.

1. **Identitas terbukti.** Layanan menandatangani penawaran sesinya, dan browser atau CLI memeriksa tanda tangan itu dengan kunci yang tertanam di klien. Penawaran yang ditulis ulang gagal diperiksa dan tidak ada yang dikirim kepadanya.
2. **Sesi terikat.** Materi yang dikirim untuk satu sesi, organisasi, dan target tidak dapat dibuka di sesi lain.
3. **Kunci untuk bagian-bagian konfigurasi.** Untuk setiap perintah, klien mengirim perintahnya, persetujuannya, dan kunci bagian-bagian konfigurasi yang dibuka layanan untuknya. Layanan memegang bagian-bagian ini sampai perintah berakhir. Obrolan AI, proses terjadwal, dan MCP jarak jauh memiliki [aturannya sendiri](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Keluaran tersegel.** Keluaran dikembalikan dalam keadaan terenkripsi, sehingga server akun dan edge hanya membawa ciphertext.
5. **Batas.** Sesi berakhir setelah 30 menit tidak aktif, paling lama setelah 8 jam, dan saat konfigurasi terkunci di browser.

Sebuah sesi milik satu izin akses dan satu tim. Pengguna di dua tim mendapat dua sesi dengan dua konfigurasi, dan konfigurasi satu tim tidak pernah disajikan kepada tim lain. Izin akses berlaku selama 30 menit sejak pemakaian terakhirnya. Jika eksekutor tidak lagi mengenal sebuah sesi (`EXECUTOR_SESSION_UNKNOWN`, misalnya setelah restart), CLI membuka sesi baru dan mengulang perintah satu kali.

Perintah berbahaya membawa persetujuan yang ditandatangani dengan kunci persetujuan anggota khusus untuk perintah itu, dan layanan menjalankan setiap persetujuan satu kali. Pekerjaan tanpa pengawasan, seperti rutinitas terjadwal dan izin akses agen, menerima mesin dan repositori yang disetujui untuknya, beserta kunci SSH, pengaturan, dan bagian status dari konfigurasi.

## Perubahan konfigurasi

Perintah yang menambahkan repositori ke konfigurasi, seperti `repo create` atau `repo fork`, menyimpan perubahan ke penyimpanan konfigurasi sebelum menyentuh mesin. `repo delete` bekerja di mesin lebih dahulu dan mengubah konfigurasi sesudahnya. Jika perubahan itu tidak dapat disimpan, entrinya tetap ada, dan `rdc repo delete` kedua tanpa `--proxy` menuntaskannya. Layanan yang di-hosting tidak memegang kunci yang dapat menyimpan konfigurasi. Layanan mengembalikan perubahan, lalu browser atau `rdc` memeriksa dan menyimpannya, sebatas yang boleh diubah oleh tim anggota. Perubahan bersamaan dari perangkat lain digabungkan dan dicoba ulang. Perubahan melalui MCP jarak jauh menunggu, tersegel, sampai seseorang menyetujuinya di browser. Jika repositori baru tidak dapat disimpan, perintah berhenti sebelum ada pekerjaan di mesin dan melaporkan `CONFIG_WRITE_UNAVAILABLE` atau `CONFIG_WRITE_FAILED`, sehingga tidak ada volume atau fork tanpa entri konfigurasi. Timeout atau stream yang terputus tidak pernah menghapus entri repositori yang pekerjaannya mungkin masih berjalan. Perintah yang mengubah sesuatu juga gagal dengan `AUDIT_UNAVAILABLE` jika peristiwa auditnya tidak dapat dikirim.

## Apa yang dapat berjalan lewat proxy

Setiap perintah dalam kontrak memiliki flag `proxyCapable`, dan layanan perintah menegakkannya apa pun yang dikirim klien.

| Jenis perintah | Dapat lewat proxy |
|---|:---:|
| Lapisan mesin, non-interaktif (deploy, cadangan, status, log) | Ya |
| Lapisan konfigurasi, ditandai untuk pemakaian jarak jauh dalam kontrak (seperti `config show`, `config set`, `machine add`) | Ya |
| Lapisan konfigurasi, tidak ditandai (seperti `config edit`; konsol web mengirimnya ke editor konfigurasinya) | Tidak |
| Interaktif (terminal, sesi VS Code) | Tidak, karena tidak ada TTY |
| Transfer di sisi klien seperti `rdc repo sync` | Tidak, eksekutor tidak memiliki akses ke file klien |

Konsol web membaca flag yang sama untuk menentukan apakah sebuah perintah mendapat tombol Jalankan.

## Persetujuan passkey dengan `--proxy`

Jika sebuah perintah memerlukan passkey, misalnya perubahan pada aplikasi asli, `rdc --proxy` mencetak tautan halaman persetujuan, kode QR, dan kode pencocokan, lalu menunggu. Halaman itu menampilkan kode pencocokan yang sama; keduanya dibandingkan sebelum konfirmasi. Persetujuan berlaku tepat untuk perintah ini, yang kemudian dijalankan satu kali. Perintah yang mengajukan pertanyaan berakhir tanpa mengubah apa pun. Jawaban ya memulai eksekusi baru dengan persetujuannya sendiri. Sebagian perintah tidak dapat disetujui dengan cara ini dan ditolak, di antaranya perintah yang tidak menyebut server, seperti perintah untuk klaster atau datastore, serta `rdc repo migrate`. Agen AI atau skrip tanpa terminal tidak ditanyai.

## Mesin yang dikenal dan akses

Layanan perintah menolak mesin yang identitas host-nya belum dicatat (`SSH_HOST_KEY_UNPINNED`). Catat sekali dengan `rdc machine scan-keys <machine>`, atau konfirmasi sidik jarinya di konsol web. Pas mesin, pembatasan alamat sumber, dan kesalahannya dibahas di [Akses eksekutor dan pas mesin](/id/docs/proxy-and-executor-access).

## Pekerjaan

Setiap perintah lapisan mesin berjalan sebagai pekerjaan di mesin, sehingga koneksi yang terputus tidak pernah menghentikan pekerjaan. Pekerjaan singkat mengembalikan hasilnya dalam permintaan yang sama, dan yang lebih lama mengembalikan id pekerjaan untuk di-poll atau ditunggu. Lihat [Pekerjaan, tiket, dan polling](/id/docs/proxy-and-executor-jobs).

## Terkait

- [Konsol Web](/id/docs/web-console)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Model Keamanan](/id/docs/security-model)
