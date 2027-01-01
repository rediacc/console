---
title: Model Keamanan
description: Siapa dapat melihat apa di penyimpanan konfigurasi, cakupan kunci, cara perintah berbahaya disetujui, dan apa yang dapat dipulihkan.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: id
sourceHash: "3b5fc7f8d9da3501"
---

# Model keamanan

Halaman ini menjelaskan apa yang dilindungi penyimpanan konfigurasi, kunci mana membuka apa, cara perintah berbahaya disetujui, dan apa yang dapat dipulihkan. Untuk penyiapan, lihat [Penyimpanan Konfigurasi](/id/docs/config-storage); untuk sesi dan token, lihat [Keamanan Akun & API](/id/docs/account-security).

## Aturannya

Satu kunci organisasi mengenkripsi konfigurasi semua tim, atau satu kunci per tim bila [isolasi tim](/id/docs/config-storage#team-isolation) aktif. Server hanya menyimpan ciphertext. Server tidak pernah memegang satu pun dari kunci ini, rahasia pembuka milik anggota, atau kunci privat anggota, sehingga tidak dapat mendekripsi konfigurasi. Layanan perintah yang di-hosting membuka bagian-bagian konfigurasi di memori kerjanya selama bekerja. Untuk obrolan AI, itu adalah seluruh konfigurasi, tetapi dari kunci penyedia AI hanya yang sedang dipakai. [Apa yang dibukanya, dan berapa lama](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Siapa dapat melihat apa

![Hierarki kunci](/img/security-key-hierarchy.svg)

![Siapa dapat melihat isi konfigurasi](/img/security-who-can-see.svg)

| Yang dikuasai penyerang | Melihat isi konfigurasi | Alasan |
|---|---|---|
| Hanya salinan database | Tidak | Data konfigurasi tidak disimpan di database |
| Database dan object storage | Tidak | Lapisan milik server saja tidak cukup tanpa kunci pembuka anggota |
| Server dikuasai sepenuhnya | Tidak dari data yang tersimpan | Tidak ada kunci organisasi, rahasia pembuka, atau kunci privat di server. Server yang menyajikan aplikasi web yang sudah diubah dapat memakai kunci selagi konfigurasi tidak terkunci ([Yang tidak dapat dicegah desain apa pun](/id/docs/security-model-console#what-no-design-can-stop)) |
| Perangkat anggota yang sudah dihapus | Yang sudah diambil sebelumnya | Pergantian kunci berikutnya tidak memberinya apa pun |
| Kredensial agen yang bocor | Paling banyak satu konfigurasi, sebagai pengguna tersebut | Lihat [Model keamanan: agen dan kebijakan](/id/docs/security-model-agents) |

Server tetap melihat metadata (id konfigurasi, tim, versi, stempel waktu, ukuran) dan dapat menolak atau menunda permintaan serta menghapus konfigurasi. Setiap blob yang disimpan terikat pada penyimpanan, konfigurasi, tim, dan versinya, sehingga server tidak dapat menukar atau mengedit satu blob tanpa terdeteksi, dan CLI menolak versi yang lebih lama daripada yang pernah dilihatnya.

## Cakupan kunci

![Cakupan kunci](/img/security-key-scope.svg)

- Secara default, satu penyimpanan konfigurasi dan satu kunci organisasi per organisasi. Pemisahan tim saat itu berupa kontrol akses di sisi server, bukan kunci terpisah. Dengan [isolasi tim](/id/docs/config-storage#team-isolation), setiap tim memiliki penyimpanan dan kuncinya sendiri.
- Setiap anggota memiliki kunci pribadi yang memberi akses ke kunci organisasi, dan setiap cara membuka kunci milik anggota, yaitu kunci pembuka atau kode pemulihan, dapat membukanya.
- Setiap konfigurasi memiliki kunci konten sendiri, sehingga izin untuk satu konfigurasi tidak membuka yang lain.
- Rahasia mesin mendaftarkan satu mesin headless dan bertindak sebagai anggota yang membuatnya.

## Persetujuan dan passkey

Setiap perintah berbahaya memerlukan satu ketukan pada kunci persetujuan, dan organisasi dapat mengizinkan pengecualian berbatas waktu. Peran dan mode dibahas di [Model keamanan: persetujuan, pergantian kunci, dan pemulihan](/id/docs/security-model-approvals). Setiap anggota menyimpan kode pemulihan. Disarankan memiliki kunci persetujuan terpisah di perangkat lain.

## Kebijakan

Kebijakan organisasi, yang dipersempit oleh kebijakan tim, adalah batas atas apa yang boleh dilakukan agen. Kebijakan disimpan terenkripsi, sehingga server tidak dapat membacanya. Hanya pemilik dan admin (serta admin tim untuk timnya) yang dapat menulisnya, dengan 2FA, sesi dengan verifikasi tambahan, dan persetujuan. Detailnya ada di [Model keamanan: agen dan kebijakan](/id/docs/security-model-agents#policy).

## Agen dan MCP jarak jauh

URL MCP jarak jauh menyebut sebuah izin akses dan tidak memuat kunci. Kredensial dikirim di header, dan kredensial di dalam URL ditolak. Izin akses secara default kedaluwarsa setelah 7 hari. Kredensial yang bocor bertindak sebagai pengguna tersebut pada satu konfigurasi itu sampai izin akses kedaluwarsa atau dicabut. Detailnya ada di [Model keamanan: agen dan kebijakan](/id/docs/security-model-agents#agents-and-remote-mcp).

## Pergantian kunci

Mengganti kunci organisasi mengenkripsi ulang setiap konfigurasi dengan kunci baru, dan anggota yang sudah dihapus tidak menerima apa pun ([detail](/id/docs/security-model-approvals#key-change)).

## Yang dapat dipulihkan

Perangkat yang hilang atau kunci pembuka yang hilang dapat dipulihkan melalui kit pemulihan. Anggota yang kehilangan semuanya ditambahkan kembali oleh pemilik atau admin. Jika pemegang kunci terakhir kehilangan semuanya, tidak ada yang dapat dipulihkan. Lihat [pemulihan](/id/docs/security-model-approvals#what-is-recoverable).

## Terkait

- [Model keamanan: agen dan kebijakan](/id/docs/security-model-agents)
- [Model keamanan: persetujuan, pergantian kunci, dan pemulihan](/id/docs/security-model-approvals)
- [Model keamanan: konsol, mesin, dan browser](/id/docs/security-model-console)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Keamanan Akun & API](/id/docs/account-security)
