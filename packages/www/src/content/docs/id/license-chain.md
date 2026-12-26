---
title: "Rantai Lisensi & Delegasi"
description: "Bagaimana Rediacc membuat manipulasi pada penerbitan lisensi terlihat, dan cara kerja penandatanganan terdelegasi untuk deployment on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: id
sourceHash: "b022967ff67ec012"
---

# Rantai Lisensi & Delegasi

Setiap lisensi yang diterbitkan server akun dicatat dalam ledger yang hanya dapat ditambah (append-only), dan setiap entri ditautkan secara kriptografis ke entri sebelumnya. Manipulasi, pemutaran ulang (replay), dan berbagi lisensi dapat dideteksi di mesin itu sendiri. Deployment on-premise memperluas hal ini dengan sertifikat delegasi, yang memungkinkan server lokal menandatangani lisensi dalam batas langganan.

## Yang ditangkal oleh rantai

- **Entri yang dilewati atau diubah urutannya.** Nomor urut naik secara monoton per langganan.
- **Riwayat yang diubah.** Setiap entri terikat pada semua entri sebelumnya, sehingga mengubah lisensi lama membatalkan semua entri sesudahnya.
- **Rollback server.** Agen Rediacc di setiap server mengingat nomor urut tertinggi yang pernah dilihatnya untuk setiap repositori, sehingga server yang mundur ke masa lalu ditolak.

Mesin menolak lisensi yang gagal pada salah satu pemeriksaan ini dan melaporkan alasannya. Validasi ulang lisensi yang sudah terpasang diterima, sehingga repositori selalu dapat dijalankan secara normal.

## Yang diperiksa mesin

| Pemeriksaan | Arti jika gagal |
|---|---|
| Tanda tangan valid | Lisensi dipalsukan atau diubah |
| Nomor urut tidak lebih rendah daripada yang terakhir dilihat | Server melakukan rollback pada rantai |
| Nomor urut yang berulang membawa hash rantai yang sama | Rantai bercabang memakai ulang sebuah nomor |
| Hash rantai cocok dengan isi lisensi | Sebuah entri rantai dimodifikasi |

Hanya operasi yang melakukan validasi tingkat penuh yang membaca atau memajukan status rantai yang tercatat. Menjalankan repositori tidak pernah memindahkannya. Lihat [Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations).

## Cara lisensi diterbitkan dan diperpanjang

Workstation meminta lisensi dalam keadaan terautentikasi, dan server menandatanganinya dengan nomor urut berikutnya. Perpanjangan berjalan dari mesin, yang tidak menyimpan kredensial akun: lisensi yang terpasang itu sendiri menjadi bukti hak. Perpanjangan mempertahankan identitas repositori dan mendapat masa berlaku baru. Perpanjangan tidak pernah ditolak karena jumlah mesin, sedangkan lisensi baru bisa ditolak. Lihat [Perpanjangan lisensi di mesin](/id/docs/subscription-licensing-renewal).

Perpanjangan dapat ditolak dengan salah satu kode berikut. Penolakan tidak mengubah lisensi yang terpasang.

| Kode | Arti |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Tanda tangan atau hash rantai tidak cocok dengan catatan server |
| `INVALID_LICENSE_PAYLOAD` | Format lisensi rusak |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Sertifikat delegasi yang dilampirkan gagal diperiksa, kedaluwarsa, atau dicabut |
| `LICENSE_IDENTITY_MISMATCH` | Mesin bukan mesin yang dilisensikan dan masa tenggang 40 hari sudah lewat |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Langganan perlu ditangani |
| `MACHINE_REMOVED` | Mesin sudah dihapus dari akun. Lihat [Mengapa perpanjangan ditolak](/id/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repositori milik langganan lain |
| `LICENSE_RENEWAL_FAILED` | Kegagalan lainnya |

## Delegasi untuk on-premise

Server on-premise menandatangani lisensi dengan kuncinya sendiri, yang diberi wewenang oleh sertifikat delegasi dari server akun upstream. Agen Rediacc memverifikasi kedua tingkat: sertifikat terhadap Rediacc, lalu lisensi terhadap sertifikat. Mesin menolak lisensi yang melampaui paket, ukuran repositori, atau total penerbitan dalam sertifikat, atau yang dipakai setelah sertifikat kedaluwarsa. Server on-premise sendiri menghitung mesin dan penerbitan bulanan. Setiap langganan memiliki satu sertifikat aktif, dan pelanggan mengelolanya di portal di **/account/delegation-certs**.

Masa berlaku, default paket, penerapan satu sertifikat aktif, dan alur kerja di portal dibahas di [Sertifikat delegasi](/id/docs/license-chain-delegation). Perpanjangan offline, deteksi fork, dan audit dibahas di [Perpanjangan dan audit air-gapped](/id/docs/license-chain-air-gapped).

## Terkait

- [Sertifikat delegasi](/id/docs/license-chain-delegation)
- [Perpanjangan dan audit air-gapped](/id/docs/license-chain-air-gapped)
- [Instalasi On-Premise](/id/docs/on-premise)
- [Langganan & Lisensi](/id/docs/subscription-licensing)
- [Kanal Rilis](/id/docs/release-channels)
