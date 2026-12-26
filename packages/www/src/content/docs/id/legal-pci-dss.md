---
title: "Kepatuhan PCI DSS"
description: "Bagaimana enkripsi, isolasi per repositori, dan log audit Rediacc dipetakan ke persyaratan PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: id
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 berlaku bagi setiap organisasi yang menyimpan, memproses, atau mengirimkan data pemegang kartu. Referensi: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc adalah perangkat infrastruktur dan bukan layanan bersertifikat PCI. Isolasi repositori dan enkripsinya dapat mempersempit sistem yang menyimpan data pemegang kartu. Penetapan cakupan, pembuktian, dan asesmen tetap menjadi pekerjaan organisasi bersama asesornya.

## Pemetaan Persyaratan

| Persyaratan | Kemampuan Rediacc |
|-------------|--------------------|
| Req 1, kontrol keamanan jaringan | Setiap repositori berjalan di daemon Docker dan jaringannya sendiri, dan kontainer dari repositori yang berbeda tidak berkomunikasi. |
| Req 2, konfigurasi aman | Hook siklus hidup Rediaccfile membuat konfigurasi dapat direproduksi. Kredensial enkripsi bersifat acak. |
| Req 3, lindungi data akun tersimpan | Setiap repositori dienkripsi saat disimpan dengan kuncinya sendiri. |
| Req 4, lindungi data saat transit | Operasi jarak jauh berjalan melalui SSH, dan pencadangan mentransfer volume terenkripsi. |
| Req 6, pengembangan aman | Fork memberi lingkungan uji tanpa koneksi ke produksi. Fork tetap menyimpan data produksi, jadi bersihkan datanya atau perlakukan fork itu sebagai bagian dari cakupan. |
| Req 7, batasi akses | Akses ke satu repositori tidak memberi akses ke repositori lain. Autentikasi kunci SSH. |
| Req 8, identifikasi dan autentikasi | Kunci SSH, token API terbatas cakupan dengan pengikatan IP, autentikasi dua faktor opsional. |
| Req 9, akses fisik | Pelanggan mengendalikan mesin. Volume terenkripsi tidak dapat dibaca tanpa kredensial. |
| Req 10, catat dan pantau | Log audit mencatat autentikasi, token API, penyimpanan konfigurasi, lisensi, dan operasi mesin, dapat difilter menurut pengguna, tim, jenis, dan tanggal, dengan ekspor JSON. |
| Req 12.8, penyedia pihak ketiga | Rediacc tidak memproses data repositori, kecuali cadangan yang di-hosting, yang disimpannya dalam keadaan terenkripsi, serta apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI ketika organisasi menggunakannya. |

## Segmentasi Jaringan

Isolasi adalah default untuk setiap repositori, bukan kumpulan aturan firewall yang harus dikelola. Repositori pemrosesan pembayaran memiliki daemon Docker dan jaringan sendiri, terpisah dari aplikasi lain di mesin yang sama.

Apakah segmentasi ini memenuhi Req 1 untuk lingkungan data pemegang kartu tertentu adalah keputusan asesor. Kontrol tingkat host, firewall mesin itu sendiri, dan akses ke mesin berada di luar batas repositori.

## Cakupan

Hosting sendiri dapat mengurangi cakupan dengan cara berikut:

- Tidak ada penyedia cloud yang berada dalam aliran data pemegang kartu melalui Rediacc.
- Kredensial enkripsi disimpan di konfigurasi pelanggan.
- Pelanggan mengelola keamanan fisik.

Layanan akun Rediacc menangani data akun dan lisensi, bukan isi repositori. Jangan masukkan data pemegang kartu ke entri penyimpanan konfigurasi, nama repositori, dan tag.

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Arsitektur](/id/docs/architecture)
- [Keamanan Akun](/id/docs/account-security)
