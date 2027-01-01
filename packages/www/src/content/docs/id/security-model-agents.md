---
title: "Model Keamanan: Agen dan Kebijakan"
description: "Apa yang dapat dijangkau izin agen dan URL MCP jarak jauh, berapa lama berlakunya, dan bagaimana kebijakan organisasi serta tim membatasinya."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: id
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Model keamanan: agen dan kebijakan

Agen AI terhubung ke Rediacc lewat URL MCP jarak jauh. Halaman ini menjelaskan apa yang dapat dijangkau URL tersebut dan kebijakan mana yang membatasinya. Model yang lebih luas ada di [Model keamanan](/id/docs/security-model).

## Agen dan MCP jarak jauh

![Remote MCP flow](/img/security-remote-mcp-flow.svg)

Izin agen adalah pemegang kunci di balik URL MCP jarak jauh. Izin ini membuka satu konfigurasi, atau hanya mesin dan repositori yang disebut izin itu. Izin yang menyebut mesin tanpa menyebut repositori menjangkau repositori yang berada di mesin-mesin tersebut. Izin ini tidak pernah membawa kunci organisasi. Agen membaca paling banyak apa yang dibaca oleh orangnya. Layanan perintah yang di-hosting dapat mempertahankan bagian-bagian yang dibuka di memori kerjanya di antara panggilan sampai izin berakhir ([detail](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Masa berlaku.** Sebuah URL berlaku 7 hari secara default dan paling lama 30 hari, lalu kedaluwarsa atau dicabut. Klien yang memegang izin kedaluwarsa diminta melakukan otorisasi ulang.
- **Cakupan.** Satu izin menjangkau satu konfigurasi di satu wilayah (eu, us, atau asia). URL yang diajukan ke wilayah lain ditolak, dengan menyebut wilayah yang benar, dan tidak pernah diteruskan. Instalasi on-premise hanya satu wilayah.
- **Persetujuan.** Agen hanya bertindak jika opt-in dari manusia dan batas atas kebijakan sama-sama mengizinkannya. Beberapa langkah menunggu persetujuan seseorang, sedangkan langkah lain dapat berjalan tanpa pertanyaan.
- **Batasan.** Agen tidak dapat mengedit kebijakan, membaca nilai rahasia, atau memperluas izinnya sendiri.
- **Radius dampak.** URL saja tidak membuka apa pun. Kredensial yang bocor bertindak sebagai pengguna tersebut pada satu konfigurasinya sampai izin akses kedaluwarsa atau dicabut. Cabut dari portal akun.

Keluaran alat sampai ke penyedia model yang dihubungkan pengguna, yang tidak dipilih oleh Rediacc. Lihat [Keamanan agen AI](/id/docs/ai-agents-safety).

### On-premise

Pada instalasi on-premise tidak ada komponen yang di-hosting di jalurnya. Akses host menggantikan batas layanan yang di-hosting, dan panggilan alat berjalan di layanan perintah milik pelanggan sendiri.

## Kebijakan

![Policy ceiling](/img/security-policy-ceiling.svg)

Agen hanya bertindak jika opt-in dari manusia serta irisan kebijakan organisasi dan tim sama-sama mengizinkannya.

Kebijakan adalah catatan tersegel yang terpisah. Server tidak dapat membacanya, dan catatan yang diputar ulang atau ditukar gagal dalam pemeriksaan integritas.

- **Siapa yang menulisnya.** Hanya pemilik atau admin organisasi yang menulis kebijakan organisasi. Admin tim, pemilik, atau admin menulis kebijakan tim tersebut.
- **Bagaimana.** Penulisan memerlukan 2FA, sesi terverifikasi (autentikasi ulang), dan persetujuan.
- **Siapa yang membacanya.** Setiap anggota dan setiap layanan perintah yang melayani mereka.
- **Kuncian.** Pengaturan yang dikunci organisasi diabaikan dalam kebijakan tim.
- **Tanpa kebijakan.** Konfigurasi tanpa catatan kebijakan memakai default berdasarkan peran: pemilik dan admin boleh bertindak, anggota tidak. Melalui layanan perintah, bahkan pemilik atau admin hanya dapat mengubah aplikasi asli dengan passkey untuk satu langkah itu. Passkey diminta di konsol web, juga pada kartu asisten, dan `rdc --proxy` mencetak tautan ke halaman persetujuan. AI yang terhubung tidak mengubah aplikasi asli apa pun.

## Terkait

- [Model keamanan](/id/docs/security-model)
- [Keamanan agen AI](/id/docs/ai-agents-safety)
- [Model keamanan: konsol, mesin, dan browser](/id/docs/security-model-console)
