---
title: "Perpanjangan Lisensi di Mesin"
description: "Cara mesin memperpanjang lisensinya sendiri untuk pencadangan tanpa pengawasan, dan cara membaca pencadangan yang diblokir."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: id
sourceHash: "eae778938efb6be3"
---

# Perpanjangan Lisensi di Mesin

Pencadangan terjadwal berjalan tanpa pengawasan dan memerlukan lisensi yang belum kedaluwarsa. Lisensi fork berlaku paling lama 7 hari, dan mesin tidak menyimpan kredensial akun. Perpanjangan mandiri menutup celah itu: mesin memperpanjang dari lisensinya sendiri yang terpasang, tanpa token dan tanpa perlu masuk.

## Cara kerja perpanjangan

Setiap lisensi mencatat alamat server akun yang menandatanganinya. Mesin menyerahkan lisensi terpasangnya ke server tersebut, yang memverifikasi tanda tangannya sendiri dan mengembalikan lisensi baru dengan masa berlaku baru. Mesin memasangnya dan memvalidasinya ulang. Mesin yang melayani dua server akun memperpanjang ke masing-masing server. Perpanjangan juga mengikat ulang lisensi ke mesin setelah migrasi VM.

Setiap pencadangan terjadwal mencoba perpanjangan lebih dulu. Perpanjangan itu hanya diupayakan, sehingga penolakan, masalah jaringan, atau agen Rediacc versi lama tidak pernah menghalangi pencadangan itu sendiri. Lisensi juga dapat disegarkan secara manual dari workstation:

```bash
rdc plan refresh -m <machine>
```

Jika sudah masuk, perintah ini mengambil kembali lisensi mesin dari akun. Tanpa login, mesin memperpanjang sendiri lisensinya yang sudah waktunya diperpanjang, seperti sebelum pencadangan.

Satu repositori yang lisensinya habis tidak menghalangi repositori lain di mesin yang sama.

## Mengapa perpanjangan ditolak

| Penyebab | Perbaikan |
|---|---|
| Langganan sudah habis, ditangguhkan, atau melewati masa tenggang | Selesaikan penagihan. Perpanjangan berlanjut setelah langganan aktif |
| Sertifikat delegasi kedaluwarsa atau dicabut | Perpanjang sertifikat di server on-premise |
| Mesin tidak lagi cocok dan masa tenggang 40 hari sudah lewat | Terbitkan ulang dari mesin saat ini |

Perpanjangan tidak pernah ditolak karena jumlah mesin, maupun karena sebuah mesin dihapus.

Perpanjangan yang ditolak tidak mengubah lisensi terpasang, dan mesin tetap berjalan dengan lisensi itu sampai kedaluwarsa mutlak (hard-expire).

## Membaca pencadangan yang diblokir

Jika pencadangan ditolak karena lisensi, mesin mencatatnya. Periksa dengan:

```bash
rdc machine status <machine> --licenses
```

Kolom `backups` berisi `BLOCKED` beserta alasannya, dan teks yang sama dicetak di bawah tabel sebagai kesalahan. Kolom `renewed` menampilkan hasil perpanjangan tanpa pengawasan yang terakhir, termasuk kode penolakan dari server, yang membedakan masalah penagihan dari masalah sertifikat. Perpanjangan yang berhasil atau pencadangan yang lolos pemeriksaan akan menghapus penanda tersebut. Tidak ada yang perlu dikonfirmasi.

## Terkait

- [Yang diperlukan setiap operasi](/id/docs/subscription-licensing-operations)
- [Mesin dan klaster](/id/docs/subscription-licensing-slots)
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
