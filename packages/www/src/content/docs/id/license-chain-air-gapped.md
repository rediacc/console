---
title: "Perpanjangan dan Audit Air-Gapped"
description: "Perpanjang sertifikat delegasi tanpa akses keluar, deteksi sertifikat yang dipakai bersama, dan konfigurasikan email untuk server on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: id
sourceHash: "e0bfa479a963d287"
---

# Perpanjangan dan Audit Air-Gapped

Instalasi on-premise tanpa akses HTTPS keluar memperpanjang sertifikat delegasinya melalui file bertanda tangan yang dipindahkan secara manual.

## Memperpanjang sertifikat secara offline

1. Di halaman admin on-premise, pilih **Download renewal request** (unduh permintaan perpanjangan). File ini memuat posisi rantai lokal dan ditandatangani oleh instalasi.
2. Pindahkan file ke mesin yang memiliki akses ke portal, melalui USB atau email terenkripsi.
3. Di portal pada **/account/delegation-certs**, pilih **Upload renewal request** (unggah permintaan perpanjangan) dan pilih filenya.
4. Unduh sertifikat baru dan pindahkan kembali ke server on-premise.
5. Unggah di halaman admin on-premise.

Server hulu menolak permintaan yang usianya lebih dari 7 hari, ditandatangani dengan kunci yang berbeda dari sertifikat aktif, atau tidak memiliki sertifikat aktif untuk diperpanjang. Permintaan yang ditolak karena rantai tidak cocok berarti terdeteksi percabangan (di bawah). Permintaan yang ditolak membiarkan sertifikat saat ini tetap berlaku.

Instalasi terus menerbitkan lisensi selama file dalam perjalanan. Saat sertifikat baru diunggah, instalasi menerimanya jika sertifikat itu tersambung ke titik yang dikenal di ledger lokal. Sertifikat yang berada di depan rantai lokal, atau yang bertentangan dengannya, ditolak dengan `chain-ahead` atau `chain-fork`. Pembekuan penulisan tidak diperlukan.

## Deteksi percabangan

Dua server yang berjalan dari satu sertifikat membangun dua rantai yang berbeda. Sertifikat yang diperpanjang menyebutkan posisi rantai server yang memintanya, dan server yang rantainya sendiri tidak cocok dengan posisi itu menolaknya dengan `chain-ahead` atau `chain-fork`. Server hulu menolak perpanjangan dengan `CHAIN_FORK_DETECTED` jika posisi yang dilaporkan bertentangan dengan lisensi yang diterbitkannya sendiri untuk langganan tersebut. Server hulu tidak melihat lisensi yang diterbitkan server on-premise, sehingga tidak semua sertifikat yang dipakai bersama ketahuan.

## Audit atas permintaan

Tidak ada audit otomatis di antara perpanjangan. Jika sebuah rantai diragukan, dukungan Rediacc dapat membandingkan posisi rantai dari pelanggan dengan catatannya sendiri. Jawabannya adalah valid, atau urutan pertama tempat keduanya berbeda.

## Transport email

Server on-premise mengirim email akun (magic link, pengaturan ulang kata sandi, pemberitahuan keamanan) melalui salah satu dari dua transport, yang dipilih saat server dinyalakan dengan `EMAIL_TRANSPORT`.

| Transport | Pengaturan |
|---|---|
| `ses` (default) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Server SMTP apa pun dapat dipakai, seperti Exchange, Postfix, SendGrid, atau Mailgun. Templatnya sama untuk semua transport.

## Terkait

- [Sertifikat delegasi](/id/docs/license-chain-delegation)
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Instalasi On-Premise](/id/docs/on-premise)
