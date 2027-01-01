---
title: "Kepatuhan GDPR"
description: "Bagaimana arsitektur self-hosted Rediacc dipetakan ke persyaratan GDPR untuk perlindungan data dan privasi."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: id
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

General Data Protection Regulation (GDPR) mengatur cara Data Pribadi individu di Uni Eropa dikumpulkan, diproses, dan disimpan. Teks lengkap: [Regulation (EU) 2016/679](https://gdpr-info.eu/).

Rediacc bersifat self-hosted, sehingga data repositori tetap berada di mesin pelanggan dan pelanggan yang menentukan isinya. Halaman ini memetakan pasal yang relevan ke perilaku produk. Tanggung jawab hukum tetap berada pada pengendali.

## Pemetaan pasal

| Pasal | Persyaratan | Kemampuan Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), prinsip | Minimisasi, integritas, kerahasiaan | Fork dibuat di mesin yang sama tanpa transfer jaringan. Setiap repositori dienkripsi saat tersimpan dengan kuncinya sendiri. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), penghapusan | Menghapus Data Pribadi atas permintaan | `rdc repo delete` menghentikan aplikasi, dan mesinnya menghapus disk setelah setidaknya 7 hari, atau langsung bila seseorang menambahkan `--now`. Lihat Penghapusan di bawah. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), sejak perancangan | Privasi secara default | Enkripsi selalu aktif. Repositori saling terisolasi. Penyimpanan konfigurasi dienkripsi di sisi klien. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), prosesor | Pemrosesan oleh pihak ketiga | Fork dan klon tetap berada di mesin pelanggan. Cadangan dikirim ke tujuan yang dipilih pelanggan; penyimpanan yang di-hosting Rediacc berjalan di Cloudflare, perusahaan AS, dan menerima cadangan dalam keadaan terenkripsi. Rediacc adalah prosesor untuk apa yang dibaca layanan perintah yang di-hosting dan obrolan AI. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), catatan | Catatan pemrosesan | Log audit mencakup autentikasi, token API, operasi penyimpanan konfigurasi, lisensi, dan operasi mesin, dengan ekspor JSON dari halaman aktivitas portal. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), keamanan | Tindakan teknis yang sesuai | Enkripsi saat tersimpan, isolasi per repositori, akses mesin hanya lewat SSH, token API dengan cakupan terbatas, dan autentikasi dua faktor opsional. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), pemberitahuan pelanggaran | Pemberitahuan dalam 72 jam | Penghitung waktu insiden menghitung 72 jam sejak diketahui, dan laporan bertahap memetakan field-nya ke Art. 33(3). |

## Penghapusan

Sebuah permintaan biasanya menyangkut satu orang. Hapus catatan orang tersebut di dalam aplikasi itu sendiri. Salinan yang dibuat sebelumnya masih memuatnya: fork, cadangan, dan disk yang tercantum di bawah.

`rdc repo delete` menghentikan aplikasi, dan mesinnya menyimpan volume terenkripsi selama setidaknya 7 hari, sehingga kesalahan dapat dibatalkan. Untuk menghapus aplikasi tanpa masa tunggu ini, seseorang menjalankan `rdc repo delete <repo>@<machine> --now` di terminal. Perintah yang sama mengakhiri masa tunggu aplikasi yang sudah dihapus. Volume sebuah fork langsung dihapus.

Hal-hal berikut tetap ada setelah volume hilang kecuali ditangani:

- **Cadangan cloud** kedaluwarsa beberapa waktu setelah penghapusan, jika seseorang menyetujui penghapusan itu. Setelah penghapusan tanpa persetujuan tersebut, misalnya oleh skrip atau AI, cadangan tidak pernah hilang dengan sendirinya: cadangan tetap ada sampai seseorang menghapusnya dengan `rdc backup purge`. Seseorang menambahkan `--now --purge-backups` agar dihapus lebih cepat: penghapusan dimulai saat [masa tunggu penghapusan](/id/docs/backup-restore-retention#delayed-destruction) yang berlaku untuk akun berakhir, secara default setelah 7 hari. Dengan masa tunggu 0, penghapusan langsung dimulai.
- **Entri konfigurasi.** Entri konfigurasi dari aplikasi atau fork yang dihapus tetap ada, beserta kunci disk yang membuka cadangannya, sampai dibersihkan, misalnya dengan `rdc repo admin archive purge <name>`. Setelah `--now`, perintah tersebut juga menunjukkan cara menghapus kuncinya.
- **Disk lama setelah pemindahan.** `rdc repo migrate` meninggalkan disk lama di mesin lama selama setidaknya 7 hari, dan dengan `--keep-source` sampai seseorang menghapusnya. `rdc repo deleted list` menampilkan setiap disk yang disimpan, beserta waktu paling awal penghapusannya.
- **Salinan yang disisihkan.** Salinan yang [disisihkan](/id/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) oleh push atau pull tetap ada sampai seseorang menghapusnya.

Salinan di mesin lain, cadangan di tujuan lain, dan hasil ekspor tetap harus dihapus sendiri oleh pelanggan.

## Pemberitahuan pelanggaran

Pada paket berbayar, Incident Response memulai penghitung waktu 24 jam dan 72 jam saat insiden dinyatakan. Jangka satu bulan untuk laporan akhir dihitung sejak pemberitahuan. Catatan aliran jaringan untuk repositori yang dipilih direncanakan dan belum tersedia pada akun yang di-hosting Rediacc. Catatan itu menunjukkan volume dan tujuan, bukan isinya. Apakah suatu pelanggaran wajib diberitahukan, dan apa yang dilaporkan, tetap menjadi penilaian pengendali. Lihat [Laporan Insiden](/id/docs/incident-reports).

## Salinan non-produksi

Fork dari produksi membawa data produksi. Hook `up()` pada Rediaccfile dapat menjalankan skrip sanitasi setelah fork, misalnya menghapus Data Pribadi dari database dan token dari sesi, sehingga salinan pengembangan menyimpan struktur tanpa identitas. Rediacc tidak menjalankan skrip seperti itu secara otomatis; skrip tersebut dibuat oleh pelanggan sendiri.

## Pengendali dan prosesor

Untuk data repositori, pelanggan adalah pengendali sekaligus prosesor. Untuk apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI dari repositori, Rediacc adalah prosesor. Jika organisasi telah menyetujui teks tentang Rediacc AI, Anthropic Ireland, Limited menjawab obrolan sebagai subprosesor Rediacc, dan Cloudflare, Inc. meneruskannya. Rediacc mengoperasikan layanan akun, yang memproses data akun seperti email anggota, catatan lisensi, dan peristiwa audit, serta menyimpan konfigurasi dan cadangan yang di-hosting dan dienkripsi dengan kunci yang dipegang pelanggan. Layanan ini berjalan di Cloudflare, perusahaan AS, kecuali pelanggan menjalankannya di server sendiri. Pilihan wilayah bersifat permanen: lihat [Wilayah Data](/id/docs/data-regions).

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Kedaulatan Data](/id/docs/legal-data-sovereignty)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
