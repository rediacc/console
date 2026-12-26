---
title: Kunci dan Pemulihan Penyimpanan Konfigurasi
description: Kunci pembuka, kunci persetujuan, kit pemulihan, anggota, dan penggantian kunci organisasi
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.1
language: id
sourceHash: "4b0fbbc67679a59f"
---

# Kunci dan pemulihan

Setiap anggota membuka konfigurasi dengan kunci pembukanya sendiri dan menyetujui perintah berbahaya dengan kunci persetujuan. Halaman ini membahas jenis kunci, kit pemulihan, pengelolaan anggota, dan penggantian kunci organisasi. Untuk penyiapan, lihat [Penyimpanan Konfigurasi](/id/docs/config-storage).

## Jenis kunci

| Peran | Passkey yang mana | Fungsinya |
|---|---|---|
| **Kunci pembuka** | Passkey yang menghasilkan rahasia PRF | Membuka konfigurasi |
| **Kunci persetujuan** | Passkey apa pun | Menandatangani persetujuan untuk perintah berbahaya |
| **Kode pemulihan** | Kode `RC1-` dari kit pemulihan | Membuka konfigurasi saat kunci pembuka tidak tersedia |

Organisasi dapat mengaktifkan **Wajibkan passkey** di halaman **Brankas**. Setelah itu anggota membuka kunci dengan passkey, dan kode pemulihan adalah satu-satunya cara lain. Kunci pembuka ditambahkan dan dihapus di halaman **Brankas** tanpa mengenkripsi ulang apa pun.

## Kompatibilitas passkey

| Penyedia | Kunci pembuka | Kunci persetujuan |
|---|:---:|:---:|
| YubiKey dan kunci keamanan FIDO2 lainnya | Ya | Ya |
| iCloud Keychain (macOS 15+, iOS 18+) | Ya | Ya |
| Google Password Manager | Ya | Ya |
| 1Password, Dashlane | Ya | Ya |
| Ekstensi Bitwarden | Tidak | Ya |
| Windows Hello | Tidak | Ya |

Komputer desktop tanpa autentikator PRF lokal dapat memakai ponsel: browser menampilkan kode QR, lalu ponsel menyetujui permintaannya. PRF hibrida memerlukan iOS 18.4+ atau Android terbaru.

## Kit pemulihan

Setiap anggota menerima kit saat pendaftaran, berisi nama penyimpanan, alamat email akun, kode, QR dari kode, dan langkah pemulihan. Untuk memastikan kit sudah disimpan, portal meminta 4 karakter terakhir kode atau pemindaian QR-nya sebelum pendaftaran dilanjutkan. Saat kode pemulihan dipakai, setiap anggota penyimpanan diberi tahu. Setelah itu anggota yang memakainya dapat mempertahankan atau mengganti kode tersebut.

## Pengaman agar tidak terkunci

Server menolak menghapus kunci pembuka, menghapus anggota, atau menerima anggota yang keluar jika hal itu akan menyisakan kurang dari dua pemegang kunci tanpa kode pemulihan. Rahasia mesin dan izin agen tidak dihitung sebagai pemegang kunci. Jika pemegang kunci terakhir kehilangan semua kunci pembuka dan kitnya, penyimpanan tidak dapat dipulihkan.

## Anggota

Kelola anggota di halaman **Anggota brankas** di portal.

1. **Tambahkan.** Anggota baru membuat pasangan kunci di browser, lalu browser admin yang sudah terbuka kuncinya menyegel kunci organisasi untuk anggota itu.
2. **Verifikasi.** Sebelum kunci dibagikan, anggota membacakan kode dari layarnya sendiri, lewat panggilan atau secara langsung, dan admin mengetiknya. Kemudian admin membacakan kode brankas, dan anggota mengetiknya sebelum membuka kunci tersebut. Portal menampilkan kedua kode di halaman metode buka kunci.
3. **Hapus.** Kunci dan token anggota langsung dihapus. Autentikasi dua faktor dan autentikasi ulang wajib dilakukan.

## Mengganti kunci organisasi

Gunakan halaman **Brankas** atau jalankan:

```bash
rdc vault rotate-key
```

- Kunci baru diberikan kepada setiap anggota yang kodenya diketik oleh admin. Masing-masing mengetik kode brankas, yang dibacakan oleh admin, saat berikutnya mereka membuka kunci. Semua orang lain diundang ulang.
- Admin yang membuka kunci dengan passkey menyimpan kit pemulihan baru terlebih dahulu. Kit yang lama tetap berlaku sampai penggantian selesai.
- Setiap konfigurasi, riwayatnya, dan kebijakannya dienkripsi ulang.
- Anggota yang sudah dihapus tidak menerima apa pun.
- Rahasia mesin dan izin agen berakhir dan harus diterbitkan ulang.

Sebagai gantinya, organisasi dapat memilih **Undang ulang setelah kunci diganti**: kunci baru hanya diberikan kepada admin, dan setiap anggota lain bergabung lagi lewat undangan.

## Terkait

- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Keamanan Penyimpanan Konfigurasi](/id/docs/config-storage-security)
- [Model Keamanan](/id/docs/security-model)
