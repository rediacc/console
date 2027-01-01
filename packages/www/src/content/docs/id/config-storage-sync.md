---
title: Pendaftaran dan Sinkronisasi Penyimpanan Konfigurasi
description: "Hubungkan CLI ke penyimpanan konfigurasi, juga di server tanpa browser (dengan rahasia mesin), baca secara offline, dan pulihkan versi."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: id
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Pendaftaran dan sinkronisasi

`rdc vault enable` menghubungkan konfigurasi CLI yang aktif ke penyimpanan terenkripsi. Setelah terhubung, konfigurasi disinkronkan pada setiap perintah, pembacaan berfungsi offline, dan versi lama dapat dipulihkan.

## Menghubungkan CLI

1. Masuk dengan `rdc auth login`.
2. Jalankan `rdc vault enable`. CLI menampilkan tautan dan **kode penyandingan** seperti `7KQ2-M9XD-P4RT`.
3. Buka tautan di browser yang sudah masuk ke akun yang sama, lalu ketik kode penyandingan dari terminal.
4. Buka kunci dengan salah satu kunci pembuka.
5. CLI menyimpan kunci perangkatnya di keyring sistem operasi dan melaporkan keberhasilan.

Permintaan kedaluwarsa setelah 10 menit, dan Ctrl+C membatalkannya. CLI dan browser tidak pernah berkomunikasi langsung, sehingga cara ini berfungsi di server tanpa browser, di WSL dengan browser di Windows, atau dengan ponsel. Jika tautan diganti orang lain, pencocokan kode penyandingan gagal dan tidak ada apa pun yang diserahkan.

Jika penyimpanan kosong, perintah ini mengisinya dari konfigurasi lokal, lalu menariknya kembali untuk memastikan pengiriman dan pengambilan berhasil. Jika salinan di server masih kosong, misalnya setelah penyiapan pertama di portal, CLI menawarkan untuk mengunggah konfigurasi lokal ke salinan tersebut. Jika penyimpanan sudah berisi, perintah ini mencocokkan keduanya dan berhenti jika isinya benar-benar berbeda, kecuali `--force` diberikan. `--config-id <id>` menghubungkan ke konfigurasi yang sudah ada.

## Mesin headless

Server atau runner CI tanpa browser didaftarkan dengan rahasia mesin.

1. Buat rahasia di halaman **Rahasia mesin** saat penyimpanan terbuka. Rahasia `RM1-` ditampilkan sekali beserta id-nya dan berlaku hanya untuk tim yang dipilih di portal.
2. Buat token API dengan cakupan `config:enroll` untuk tim yang sama. Token milik tim lain tidak dapat mendaftarkan rahasia tersebut.
3. Daftarkan:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Rahasia dibaca dari `REDIACC_MACHINE_SECRET`. Jika variabel itu tidak ada, rahasia dibaca dari input standar, lalu dari prompt tersembunyi. Rahasia tidak pernah menjadi argumen baris perintah. Rahasia mesin bertindak sebagai anggota yang membuatnya. Jika rahasia dicabut, pendaftaran baru tidak dapat dilakukan dan tokennya tidak berlaku lagi.

## Membaca dan menulis secara offline

- **Pembacaan berfungsi offline** dari cache terenkripsi, dengan peringatan data lama yang menyebut versi dan waktu yang di-cache.
- **Penulisan memerlukan server** dan ditolak jika server tidak tersedia. Perintah yang berhasil berarti perubahan sudah ada di server.
- **Pengeditan bersamaan** dari dua mesin digabungkan dengan pull, replay, dan push, sehingga pengeditan serentak di tempat lain tidak tertimpa.
- **Konfigurasi lokal** tanpa blok `remote` berfungsi sepenuhnya offline.

## Cache lokal tersegel

Konfigurasi yang mengaktifkan remote disegel di disk secara default. Setiap rahasia di file cache disimpan sebagai ciphertext dengan kunci acak yang disimpan di keyring sistem operasi (Secret Service, Keychain, DPAPI, atau keyring kernel Linux). Kolom publik seperti nama mesin dan repositori tetap terbaca, sehingga menampilkan daftarnya tidak memerlukan kunci.

- **Penyegelan terjadi pada penulisan berikutnya.** Konfigurasi remote yang sudah ada disegel saat disimpan lagi, termasuk saat cache disegarkan, dan salinan `.bak`-nya ditimpa dengan byte yang tersegel. Konfigurasi lokal tidak disegel dengan cara ini.
- **Kata sandi utama opsional.** `rdc config master-password set` menambahkan kata sandi di atas kunci keyring, sedangkan `change` dan `remove` mengelolanya. Kata sandi dibaca dari prompt atau dari `--password-file`, tidak pernah dari nilai sebuah flag.
- **Menonaktifkan penyegelan.** `rdc config seal off` membuat konfigurasi tetap tidak tersegel, `rdc config seal on` menyegelnya lagi, dan `rdc config seal status` menampilkan statusnya.
- **Jika kunci keyring hilang**, misalnya setelah reboot yang mengosongkan keyring kernel Linux, CLI menarik konfigurasi dari penyimpanan lagi, menyegelnya dengan kunci baru, dan menampilkan satu pemberitahuan. Saat offline, daftar tetap dapat ditampilkan, tetapi untuk membaca rahasia CLI meminta Anda menjalankan `rdc vault refresh`. Token API yang tersimpan tidak dapat dibaca setelah kunci hilang, jadi jalankan `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` menonaktifkan penyegelan.** Kunci akan tersimpan sebagai teks biasa di samping konfigurasi, sehingga penulisan berlanjut tanpa penyegelan disertai pemberitahuan, dan `rdc config seal on` gagal.
- **Menonaktifkan penyimpanan** dengan `rdc vault disable` atau `--local` membuka segel konfigurasi dan menghapus entri keyring.

## Apa yang disinkronkan

Semua isi konfigurasi disinkronkan, kecuali kolom khusus perangkat ini: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer`, dan `account.e2ePublicKey`.

## Versi dan pemulihan

Server menyimpan 50 versi terakhir dari setiap konfigurasi.

```bash
rdc vault versions
rdc vault restore <version>
```

Pemulihan menerbitkan isi lama sebagai versi baru di atas versi saat ini, dan setiap perangkat menerimanya pada pull berikutnya. `rdc vault status` menampilkan koneksi dan `rdc vault disable` memutusnya.

## Terkait

- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Kunci dan Pemulihan Penyimpanan Konfigurasi](/id/docs/config-storage-keys)
- [Struktur konfigurasi](/id/docs/architecture-config)
