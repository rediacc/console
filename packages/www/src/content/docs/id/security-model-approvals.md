---
title: "Model Keamanan: Persetujuan, Pergantian Kunci, dan Pemulihan"
description: "Peran passkey, cara perintah berbahaya disetujui, apa yang terjadi saat kunci organisasi berganti, dan apa yang dapat dipulihkan."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: id
sourceHash: "96b3df9a9269fc57"
---

# Model keamanan: persetujuan, pergantian kunci, dan pemulihan

Halaman ini membahas passkey untuk membuka kunci dan menyetujui, mode persetujuan untuk perintah berbahaya, pergantian kunci, dan pemulihan. Model yang lebih luas ada di [Model keamanan](/id/docs/security-model).

## Peran passkey

| Peran | Passkey | Fungsi |
|---|---|---|
| Kunci pembuka | Passkey dengan PRF: kunci keamanan, ponsel, iCloud Keychain, Google Password Manager, 1Password | Membuka konfigurasi |
| Kunci persetujuan | Passkey apa pun, termasuk Bitwarden | Menandatangani persetujuan; tidak pernah membuka konfigurasi |

Secara default, satu passkey menjalankan keduanya jika dapat membuka kunci. Seorang anggota atau organisasi dapat mewajibkan kunci persetujuan terpisah. Setiap anggota menyimpan kode pemulihan dan kunci pembuka kedua.

## Persetujuan

- **Mode aman (default).** Satu ketukan per perintah berbahaya. Setiap persetujuan menandatangani tepat perintah itu dan berlaku satu kali.
- **Izin Berbahaya.** Organisasi mengaktifkannya (nonaktif secara default). Anggota menyalakannya selama 15 menit sampai 8 jam, banner tampil selama aktif, dan mode ini berakhir saat konfigurasi dikunci.
- **Tidak tercakup.** Repositori grand dan penghapusan seluruh repositori tetap meminta persetujuan meskipun Izin Berbahaya sedang aktif, dan Izin Berbahaya tidak mencakup perintah yang diusulkan AI. AI bertanya kepada anggota sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan.
- **Rutinitas terjadwal.** Pemeriksaan keamanan, pencadangan, dan pemeriksaan kesehatan hanya menerapkan jenis perbaikan yang sudah disetujui admin sebelumnya, pada mesin dan repositori yang disetujui. Tindakan lain menunggu keputusan orang.

## Pergantian kunci

Mengganti kunci organisasi berdampak empat hal:

1. Setiap anggota saat ini yang kodenya sudah dicocokkan oleh admin menerima kunci baru.
2. Setiap konfigurasi beserta riwayatnya dienkripsi ulang dengan kunci baru.
3. Rahasia milik server diganti.
4. Anggota yang sudah dihapus tidak menerima apa pun.

Dua kode dicocokkan lewat panggilan atau secara langsung: admin mengetik kode setiap anggota, dan setiap anggota mengetik kode brankas sebelum kunci baru digunakan. Server tidak menampilkan satu pun dari kedua kode itu. Sebagai gantinya, organisasi dapat mengundang ulang semua anggota setelah pergantian kunci.

## Yang dapat dipulihkan

![Jalur pembukaan kunci dan pemulihan](/img/security-unlock-recovery.svg)

| Situasi | Pemulihan |
|---|---|
| Perangkat hilang | Buka kunci dengan kunci pembuka kedua, lalu tambahkan penggantinya |
| Kunci pembuka hilang | Buka kunci dengan kit pemulihan, lalu daftarkan kunci pembuka baru |
| Kit hilang | Buat ulang dari kunci pembuka yang masih berfungsi; cetakan lama tidak berlaku lagi |
| Semuanya hilang | Pemilik atau admin menambahkan kembali anggota tersebut |
| Pemegang kunci terakhir kehilangan semuanya | Tidak dapat dipulihkan, karena itulah diminta kunci pembuka kedua dan pemegang kunci kedua |
| Anggota dihapus | Kunci dan tokennya langsung hilang |

Server menolak penghapusan kunci pembuka, penghapusan anggota, atau keluarnya anggota yang akan menyisakan kurang dari dua pemegang kunci dan tanpa kode pemulihan.

## Terkait

- [Model keamanan](/id/docs/security-model)
- [Advisory keamanan](/id/docs/security-advisories#approvals)
- [Keamanan agen AI](/id/docs/ai-agents-safety)
