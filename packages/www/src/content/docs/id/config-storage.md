---
title: Penyimpanan Konfigurasi
description: Sinkronisasi konfigurasi CLI terenkripsi di semua perangkat dan anggota tim, dengan kunci pembuka, persetujuan, dan konfigurasi per tim
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: id
sourceHash: "1ee5ff3f323743c4"
---

# Penyimpanan Konfigurasi

Penyimpanan konfigurasi menjaga konfigurasi CLI sebuah organisasi tetap sinkron di semua perangkat dan anggota tim. Konfigurasi dienkripsi di perangkat sebelum diunggah, sehingga server hanya menyimpan ciphertext dan tidak pernah memegang kunci yang dapat membukanya. Halaman [Keamanan](/id/docs/config-storage-security) menjelaskan apa yang dilindungi dan apa yang tidak.

## Cara kerjanya

- **Kunci organisasi.** Secara default, satu kunci mengenkripsi konfigurasi semua tim. Setiap anggota memegang salinannya yang tersegel.
- **Cara membuka kunci.** Kunci pembuka, yaitu passkey yang membuka brankas, atau kode pemulihan. Salah satunya dapat membuka konfigurasi.
- **Kunci persetujuan.** Passkey apa pun. Kunci ini menandatangani perintah berbahaya dan tidak pernah membuka konfigurasi.

Pembukaan kunci berlaku per perangkat. Setelah sekali membuka, pekerjaan CLI sehari-hari tidak memerlukan ketukan passkey.

## Penyiapan

Prasyarat: autentikasi dua faktor pada akun, penyedia passkey yang mendukung PRF (atau ponsel melalui QR), dan Chrome 133+, Edge 133+, Firefox 130+, atau Safari 17+.

1. Buka **Brankas** di pengaturan portal, lalu klik **Siapkan brankas**.
2. Daftarkan kunci pembuka, lalu klik **Buat penyimpanan konfigurasi**.
3. Simpan **kit pemulihan**. Penyiapan tidak selesai tanpanya.
4. Tambahkan kunci pembuka kedua, agar kehilangan satu perangkat tidak membuat Anda terkunci.
5. Hubungkan CLI:

```bash
rdc vault enable
```

Perintah ini mencetak tautan dan kode penyandingan. Buka tautan di browser yang sudah masuk ke akun yang sama, konfirmasikan kodenya, lalu buka kunci. Detailnya ada di [Pendaftaran dan sinkronisasi](/id/docs/config-storage-sync).

## Kunci pembuka dan kunci persetujuan

Secara default, satu passkey menjalankan kedua tugas jika passkey itu dapat membuka kunci. Seorang anggota atau seluruh organisasi dapat mewajibkan kunci persetujuan terpisah. Kompatibilitas passkey dan kit pemulihan dibahas di [Kunci dan pemulihan](/id/docs/config-storage-keys).

## Persetujuan

Perintah berbahaya mengubah atau menghapus data di mesin atau repositori.

- **Mode aman (default).** Setiap perintah berbahaya meminta satu ketukan kunci persetujuan, berlaku untuk perintah itu satu kali.
- **Izin Berbahaya.** Nonaktif secara default. Pemilik atau admin mengaktifkannya untuk organisasi, lalu anggota menyalakannya selama 15 menit sampai 8 jam. Sebuah banner tampil sampai masa itu berakhir.
- **Tidak tercakup.** Repositori grand dan penghapusan seluruh repositori tetap meminta persetujuan meskipun Izin Berbahaya sedang aktif, dan Izin Berbahaya tidak mencakup perintah yang diusulkan AI. AI bertanya kepada anggota sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan.

## Konfigurasi per tim

Sebuah pengaturan organisasi menentukan berapa banyak konfigurasi yang boleh dimiliki satu tim. Pemilik atau admin mengubahnya di halaman **Brankas** setelah mengonfirmasi identitasnya.

| Pengaturan | Perilaku |
|---|---|
| **Satu** (default) | Setiap tim memiliki satu konfigurasi. |
| **Beberapa** | Sebuah tim boleh memiliki lebih dari satu. |

- Organisasi yang sudah memiliki beberapa konfigurasi untuk satu tim dimulai dengan **Beberapa**. Kembali ke **Satu** ditolak selama masih ada tim yang memiliki lebih dari satu.
- Konfigurasi pertama sebuah tim adalah **default**-nya, dan konsol membukanya. Menghapus default menjadikan konfigurasi tertua yang tersisa di tim sebagai default.
- Pada **Satu**, `rdc vault enable` pada tim yang sudah memiliki konfigurasi menawarkan untuk tersambung ke konfigurasi itu. Tanpa terminal, perintah ini keluar dengan kesalahan yang menyebut id konfigurasi. Jalankan lagi dengan `--config-id <id>` untuk tersambung.

## Memberi nama konfigurasi

Sebuah konfigurasi dapat diberi nama, misalnya `prod-eu`. Nama dienkripsi di browser atau CLI sebelum diunggah, sehingga server hanya menyimpan ciphertext dan tidak pernah membacanya. Nama harus unik dalam satu tim, dibandingkan tanpa memperhatikan huruf besar-kecil atau spasi berlebih, dan panjangnya 1 sampai 64 karakter. Konfigurasi tanpa nama menampilkan id pendeknya.

```bash
rdc vault enable --name prod-eu
```

- **Nama yang sudah ada.** CLI tersambung ke konfigurasi dengan nama itu di tim, tanpa bertanya.
- **Nama baru.** CLI membuat konfigurasi dengan nama itu.
- **Nama yang sudah dipakai.** Perintah keluar dan menyebut id konfigurasi yang ada. Pilih nama lain, atau berikan `--config-id <id>` untuk tersambung.
- **Default.** Tanpa `--name`, nama konfigurasi lokal yang dipakai.

Di portal, **Beri nama** memberi nama pada konfigurasi yang belum bernama, dan mengganti nama akan mengubahnya. Pergantian kunci mengenkripsi ulang semua nama.

## Perubahan dari anggota lain

Saat anggota lain melakukan push, portal mengetahui versi baru dalam lima menit, atau seketika saat Anda kembali ke jendela portal, dan setiap pembaca melihat siapa yang menulisnya.

- **Toast.** Portal yang tidak terkunci memuat versi yang lebih baru dengan sendirinya dan menampilkan toast seperti `v43 by <name>, 2 min ago: machines/x changed`, dengan dua path pertama yang berubah dan jumlah sisanya.
- **Terkunci.** Portal yang terkunci tidak memuat apa pun dan menampilkan `Config changed (v43 by <name>). Unlock to load.`, sekali per versi.
- **Penggabungan di editor.** Editor konfigurasi tidak pernah menimpa perubahan yang belum disimpan. Editor menampilkan banner bahwa ada versi yang lebih baru dan menggabungkannya saat disimpan: perubahan pada field yang berbeda digabungkan, dan field yang berubah di kedua sisi ditampilkan dalam daftar agar setiap baris dapat mempertahankan perubahan Anda atau mengambil versi lain. Tombol simpan tetap nonaktif sampai semua baris dipilih dan hasilnya lolos pemeriksaan skema.
- **CLI.** `rdc vault status` menampilkan versi di cache dan versi server, beserta siapa yang menulisnya dan kapan. Saat offline, perintah ini mencetak `serverVersion: unknown`. Push yang masih berkonflik setelah tiga percobaan menyebut versi server dan penulisnya, serta mengarahkan ke `rdc vault refresh`.

## Isolasi tim

Peralihan ke satu brankas per tim tidak tersedia di versi ini.

Pemilik organisasi dapat memberi setiap tim penyimpanan konfigurasi dan kunci sendiri. Pemilik mengonfirmasi dengan passkey, lalu membiarkan halaman tetap terbuka selagi browser memindahkan setiap versi tersimpan dari konfigurasi setiap tim ke kunci baru tim tersebut. Kit pemulihan ditampilkan satu kali di akhir dan membuka semua penyimpanan baru. Siapa pun yang memegang kunci organisasi sebelum perubahan tetap memegangnya, sehingga apa yang sudah mereka ambil tetap dapat dibaca; isolasi melindungi apa yang ditulis sesudahnya.

## Belum tersedia

Memilih konfigurasi default lain dari portal belum tersedia. Sampai isolasi tim diaktifkan, konfigurasi semua tim berbagi satu kunci organisasi, dan pembatasan cakupan tim adalah kontrol akses di sisi server, bukan isolasi kriptografis.

## Terkait

- [Kunci dan pemulihan](/id/docs/config-storage-keys), passkey, kit pemulihan, anggota, dan pergantian kunci
- [Pendaftaran dan sinkronisasi](/id/docs/config-storage-sync), pendaftaran tanpa layar (headless), pembacaan offline, versi
- [Keamanan](/id/docs/config-storage-security), perlindungan, batasan, dan pemecahan masalah
- [Model Keamanan](/id/docs/security-model), siapa dapat melihat apa
- [Konsol Web](/id/docs/web-console), membuka kunci di browser
