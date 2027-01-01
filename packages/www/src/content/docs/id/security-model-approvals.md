---
title: "Model Keamanan: Persetujuan, Pergantian Kunci, dan Pemulihan"
description: "Mengapa sebagian perintah meminta ketukan passkey, cara mengizinkannya hingga 8 jam, apa akibat pergantian kunci, dan apa yang dapat dipulihkan."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: id
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Model keamanan: persetujuan, pergantian kunci, dan pemulihan

Halaman ini membahas passkey untuk membuka kunci dan menyetujui, mode persetujuan untuk perintah berbahaya, pergantian kunci, dan pemulihan. Model yang lebih luas ada di [Model keamanan](/id/docs/security-model).

## Peran passkey

| Peran | Passkey | Fungsi |
|---|---|---|
| Kunci pembuka | Passkey dengan PRF: kunci keamanan, ponsel, iCloud Keychain, Google Password Manager, 1Password | Membuka konfigurasi |
| Kunci persetujuan | Passkey apa pun, termasuk Bitwarden | Menandatangani persetujuan; tidak pernah membuka konfigurasi |

Secara default, satu passkey menjalankan keduanya jika dapat membuka kunci. Seorang anggota atau organisasi dapat mewajibkan kunci persetujuan terpisah. Setiap anggota menyimpan kode pemulihan. Disarankan memiliki kunci persetujuan terpisah di perangkat lain.

## Persetujuan

- **Mode aman (default).** Satu ketukan per perintah berbahaya. Setiap persetujuan menandatangani tepat perintah itu dan berlaku satu kali.
- **Izin Berbahaya.** Organisasi mengaktifkannya (nonaktif secara default). Anggota menyalakannya selama 15 menit sampai 8 jam. Selama waktu itu perintah berbahaya berjalan tanpa ketukan, kecuali pengecualian di bawah ini. Banner tampil selama aktif, dan mode ini berakhir saat konfigurasi dikunci.
- **Tidak tercakup.** Repositori grand dan penghapusan seluruh repositori tetap meminta persetujuan meskipun Izin Berbahaya sedang aktif, dan Izin Berbahaya tidak mencakup perintah yang diusulkan AI. AI bertanya kepada anggota sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan.
- **Rutinitas terjadwal.** Pemeriksaan keamanan, pencadangan, dan pemeriksaan kesehatan hanya menerapkan jenis perbaikan yang sudah disetujui admin sebelumnya, pada mesin dan repositori yang disetujui. Tindakan lain menunggu keputusan orang.

## Perintah mana yang meminta passkey

Di konsol web, perintah berikut meminta passkey. Semua perintah lainnya berjalan tanpa passkey. Pratinjau (`--dry-run`, atau perintah yang hanya menampilkan pratinjau sampai `--apply` diberikan) tidak mengubah apa pun dan tidak memerlukan passkey.

| Area | Perintah |
|---|---|
| Repositori | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Cadangan | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Mesin | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Klaster dan datastore | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Konfigurasi dan brankas | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Lainnya | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Beberapa perintah hanya memintanya dalam kasus tertentu:

- **Pada repositori asli, bukan pada salinan:** `repo merge` dan `repo pull`.
- **Dengan opsi yang membeli mesin:** `repo push --provision` dan `repo migrate --provision`.
- **Dengan opsi yang membuang data:** `ops up --discard-snapshots` dan `ops up --discard-disks`.
- **Dengan opsi yang membuat perintah mesin melakukan lebih banyak:** `machine repair --with-backup`, `machine repair --window-override` dan `machine restart-services --include-docker`.
- **Dengan kata sandi untuk masuk pertama kali ke mesin:** `machine add --password`.

Daftar ini menyatakan cara suatu perintah dikonfirmasi, bukan bahwa setiap perintah dapat dijalankan di konsol web.

### rdc di terminal

Organisasi juga dapat membuat `rdc` meminta passkey di terminal. Sakelarnya adalah **Minta passkey di terminal** di halaman Keamanan organisasi. Pada organisasi yang dibuat sejak versi 5.0.0, sakelar ini awalnya aktif, dan pada organisasi yang lebih lama awalnya nonaktif. Pemilik atau admin mengaktifkannya setelah mengonfirmasi identitasnya, dan menonaktifkannya dengan passkey.

Selama sakelar aktif:

- `rdc` meminta passkey pada perintah yang sama dengan konsol web, dan juga saat sebuah perintah menampilkan rahasia (`--reveal`) atau menautkan konfigurasi dengan rahasia mesin (`vault enable --machine-secret`).
- `rdc` mencetak tautan dan kode pencocokan. Buka tautan itu di browser atau di ponsel, bandingkan kodenya, lalu konfirmasi dengan passkey. Setelah itu perintah berlanjut.
- Hanya konfigurasi dari brankas yang meminta passkey. Konfigurasi yang hanya berupa file di komputer tidak pernah memintanya.
- Skrip, jadwal, dan komputer yang ditautkan dengan rahasia mesin tidak dapat menjalankan perintah-perintah ini, karena tidak ada orang di sana untuk menjawab. `rdc` langsung berhenti dengan kesalahan. Satu-satunya cara bagi mereka adalah menonaktifkan sakelar untuk seluruh organisasi.
- Orang yang tidak memiliki passkey langsung mendapat kesalahan. Ia menambahkan passkey di halaman Brankas, lalu menjalankan perintah itu lagi. Orang yang merupakan satu-satunya pemilik organisasi dan tidak memiliki passkey melakukan hal yang sama terlebih dahulu, juga untuk menonaktifkan sakelar.

Sakelar ini melindungi dari kekeliruan. Sakelar ini tidak menghentikan orang yang memegang perangkat curian: `rdc` sebelum versi 5.0.0 tidak meminta passkey, dan rdc yang telah diubah seseorang dapat melewatkan permintaan itu. Lindungi perangkat dengan enkripsi disk dan kunci layar, dan segera hapus perangkat yang hilang.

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
| Kunci pembuka hilang, kunci persetujuan terpisah tersedia | Buka kunci dengan kit pemulihan, hapus kunci yang hilang dengan kunci persetujuan, lalu tambahkan kunci pembuka baru |
| Kunci pembuka hilang, tanpa kunci persetujuan | Buka kunci dengan kit pemulihan dan laporkan kunci itu hilang di halaman **Slot kunci**. Kunci itu dapat dihapus setelah 3 sampai 7 hari, lalu tambahkan kunci pembuka baru |
| Kit hilang | Buat ulang dari kunci pembuka yang masih berfungsi; cetakan lama tidak berlaku lagi |
| Semuanya hilang | Pemilik atau admin menambahkan kembali anggota tersebut |
| Pemegang kunci terakhir kehilangan semuanya | Tidak dapat dipulihkan, karena itulah diminta kit pemulihan dan pemegang kunci kedua |
| Anggota dihapus | Kunci dan tokennya langsung hilang |

Server menolak penghapusan kunci pembuka, penghapusan anggota, atau keluarnya anggota yang akan menyisakan kurang dari dua pemegang kunci dan tanpa kode pemulihan.

## Terkait

- [Model keamanan](/id/docs/security-model)
- [Advisory keamanan](/id/docs/security-advisories#approvals)
- [Keamanan agen AI](/id/docs/ai-agents-safety)
