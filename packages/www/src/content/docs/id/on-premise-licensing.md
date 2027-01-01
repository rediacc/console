---
title: "Lisensi On-Premise"
description: "Cara server on-premise dilisensikan dengan sertifikat delegasi, serta cara menerapkan, memperpanjang, dan memecahkan masalahnya."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: id
sourceHash: "1b2e28f4417b433d"
---

# Lisensi On-Premise

Server on-premise menerbitkan lisensi secara lokal berdasarkan sertifikat delegasi yang ditandatangani di upstream. Sertifikat ini memberi wewenang kepada kunci penandatanganan milik server itu sendiri dan menjaganya tetap dalam batas paket langganan. Desain kriptografisnya dibahas di [Rantai Lisensi & Delegasi](/id/docs/license-chain). Halaman ini membahas operasionalnya.

## Satu langganan, satu instalasi

Satu langganan memiliki paling banyak satu sertifikat delegasi aktif. Setiap instalasi menerapkan batasnya terhadap ledger lokalnya sendiri, sehingga sertifikat kedua akan melipatgandakan kuota tanpa cara untuk mencocokkannya. Lingkungan terpisah seperti staging, pemulihan bencana, atau wilayah lain masing-masing memerlukan satu langganan. Pembuatan sertifikat aktif kedua ditolak, dengan menyebut sertifikat yang sudah ada dan pilihan untuk memperpanjang (yang mempertahankan rantai) atau mencabut lalu membuat ulang (yang meresetnya).

## Cara sertifikat diterima

Instalasi membuat kunci penandatanganan di mesin, dan akun yang sedang masuk menerbitkan sertifikat tepat untuk kunci tersebut. Instalasi memerlukan login yang boleh menerbitkan sertifikat delegasi. Login lama atau anggota tanpa cakupan tersebut diminta menjalankan `rdc auth login` lagi sebagai pemilik atau admin dengan 2FA. Sertifikat juga dapat dibuat di portal pada halaman **Sertifikat**. Untuk mesin yang tidak memiliki jalur ke server akun, lihat [On-premise offline dan CLI](/id/docs/on-premise-offline).

## Mengganti atau memperpanjang sertifikat

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Perintah ini menyerahkan sertifikat ke server yang sedang berjalan, yang memverifikasinya lalu menjawab. Server dengan akses HTTPS keluar ke server akun memperpanjang otomatis menjelang kedaluwarsa, memakai token khusus perpanjangan yang dibuat saat instalasi. Jika perpanjangan gagal, sertifikat saat ini tetap dipakai sampai kedaluwarsa dan perpanjangan dicoba lagi nanti.

## Jika sertifikat ditolak

Server menolak sertifikat saat boot jika formatnya rusak, diterbitkan untuk kunci lain, atau tidak ditandatangani Rediacc. Server lalu mengesampingkannya, tetap berjalan, dan tidak menandatangani lisensi apa pun: permintaan lisensi dijawab dengan 503 `DELEGATION_CERT_REFUSED`, dan `rdc server status` menampilkan `cert REFUSED (reason)`. Status juga menampilkan paket gratis, tetapi dalam keadaan itu server hanya dapat meneruskan permintaan lisensi gratis ke Rediacc, yang memerlukan koneksi internet. Jalankan `rdc server cert apply` dengan sertifikat yang valid untuk memperbaikinya.

Sertifikat yang kedaluwarsa tetap dimuat, tetapi server tidak menandatangani lisensi dengannya. Permintaan lisensi dijawab dengan 503 `DELEGATION_CERT_EXPIRED`. Mesin juga menolak lisensi yang sebelumnya diterbitkan di bawah sertifikat yang sama. `repo create`, `repo fork`, `repo commit`, `repo merge`, `repo promote`, `repo resize`, `repo expand`, `repo push`, `repo pull`, `repo migrate`, dan pencadangan terjadwal berhenti sampai sertifikat yang valid diterapkan dan lisensi diperpanjang. `repo up`, `repo exec`, `repo down`, dan autostart setelah restart tetap berfungsi, dan layanan yang berjalan tetap berjalan.

| Alasan | Penyebab |
|---|---|
| `malformed` | File bukan sertifikat yang valid |
| `bad-signature` | Tidak ditandatangani oleh kunci upstream yang dikonfigurasi |
| `wrong-key` | Diterbitkan untuk kunci yang berbeda dari milik server ini |
| `expired` | Masa berlakunya sudah lewat |
| `not-newer` | Tidak lebih baru daripada sertifikat yang berlaku |
| `other-subscription` | Milik langganan lain |
| `chain-ahead`, `chain-fork` | Tidak cocok dengan ledger penerbitan lokal server |
| `no-upstream-key` | Server tidak memiliki kunci upstream untuk memverifikasi |

## Sifat keamanan

Model delegasi melindungi dari lisensi palsu (server hanya menandatangani dalam batas paket), berbagi sertifikat antar-deployment (sertifikat yang diperpanjang hanya cocok dengan rantai server yang memintanya), penghindaran kuota lewat banyak instalasi (satu sertifikat per langganan), dan rollback rantai. Token perpanjangan hanya memberi hak memperpanjang.

Model ini tidak melindungi dari kebocoran kunci privat on-premise, yang dapat menandatangani lisensi sampai sertifikat kedaluwarsa. Cabut sertifikat tersebut, terbitkan yang baru untuk kunci baru, dan perlakukan lisensi yang ditandatangani kunci lama sebagai mencurigakan. Kunci master upstream adalah akar kepercayaan.

## Terkait

- [Instalasi On-Premise](/id/docs/on-premise)
- [On-premise offline dan CLI](/id/docs/on-premise-offline)
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Langganan & Lisensi](/id/docs/subscription-licensing)
