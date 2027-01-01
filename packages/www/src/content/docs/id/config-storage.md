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
sourceHash: "3e4b39aca00657ee"
---

# Penyimpanan Konfigurasi

Penyimpanan konfigurasi menjaga konfigurasi CLI sebuah organisasi tetap sinkron di semua perangkat dan anggota tim. Konfigurasi dienkripsi di perangkat sebelum diunggah, sehingga server hanya menyimpan ciphertext dan tidak pernah memegang kunci yang dapat membukanya. Halaman [Keamanan](/id/docs/config-storage-security) menjelaskan apa yang dilindungi dan apa yang tidak.

## Cara kerjanya

- **Kunci organisasi.** Satu kunci mengenkripsi konfigurasi semua tim, kecuali jika [isolasi tim](#team-isolation) aktif. Setiap anggota memegang salinannya yang tersegel.
- **Cara membuka kunci.** Kunci pembuka, yaitu passkey yang membuka brankas, atau kode pemulihan. Salah satunya dapat membuka konfigurasi.
- **Kunci persetujuan.** Passkey apa pun. Kunci ini menandatangani perintah berbahaya dan tidak pernah membuka konfigurasi.

Pembukaan kunci berlaku per perangkat. Setelah sekali membuka, pekerjaan CLI sehari-hari tidak memerlukan ketukan passkey.

## Penyiapan

Prasyarat: autentikasi dua faktor pada akun, penyedia passkey yang mendukung PRF (atau ponsel melalui QR), dan Chrome 133+, Edge 133+, Firefox 130+, atau Safari 17+.

1. Buka **Brankas** di pengaturan portal, lalu klik **Siapkan brankas**.
2. Daftarkan kunci pembuka, lalu klik **Buat penyimpanan konfigurasi**.
3. Simpan **kit pemulihan**. Penyiapan tidak selesai tanpanya.
4. Tambahkan kunci persetujuan terpisah di perangkat lain, agar persetujuan tetap berfungsi jika satu perangkat hilang.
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

- **Toast.** Portal yang tidak terkunci memuat versi yang lebih baru dengan sendirinya dan menampilkan toast seperti `v43 by <name>, 2 min ago: machines/x changed`, dengan dua path pertama yang berubah dan jumlah sisanya. Perubahan milik orang itu sendiri, yang dibuat di komputer lain atau dengan CLI, tertulis `v43 by you, outside this tab`. Jika namanya tidak diketahui, tertulis `a member of the organization`.
- **Terkunci.** Portal yang terkunci tidak memuat apa pun dan menampilkan `Config changed (v43 by <name>). Unlock to load.`, sekali per versi, dengan kata-kata yang sama untuk perubahan milik orang itu sendiri.
- **Penggabungan di editor.** Editor konfigurasi tidak pernah menimpa perubahan yang belum disimpan. Editor menampilkan banner bahwa ada versi yang lebih baru dan menggabungkannya saat disimpan: perubahan pada field yang berbeda digabungkan, dan field yang berubah di kedua sisi ditampilkan dalam daftar agar setiap baris dapat mempertahankan perubahan Anda atau mengambil versi lain. Tombol simpan tetap nonaktif sampai semua baris dipilih dan hasilnya lolos pemeriksaan skema.
- **CLI.** `rdc vault status` menampilkan versi di cache dan versi server, beserta siapa yang menulisnya dan kapan. Saat offline, perintah ini mencetak `serverVersion: unknown`. Push yang masih berkonflik setelah tiga percobaan menyebut versi server dan penulisnya, serta mengarahkan ke `rdc vault refresh`.

## Isolasi tim

Secara default konfigurasi semua tim berbagi satu kunci organisasi, dan server menentukan siapa yang boleh membaca konfigurasi tim mana. Dengan isolasi tim aktif, setiap tim memiliki penyimpanan konfigurasi dan kuncinya sendiri, sehingga anggota satu tim tidak memegang kunci ke konfigurasi tim lain.

Peralihan organisasi ke satu penyimpanan per tim tidak tersedia di versi ini. Organisasi yang sudah beralih sebelumnya tetap memiliki penyimpanan timnya dan dapat kembali.

### Yang dilihat anggota

- **Portal.** Pembukaan kunci berikutnya membuka penyimpanan tim-tim anggota tersebut. Saat anggota membuka sebuah penyimpanan untuk pertama kali, portal meminta kode brankasnya, yang dibacakan oleh pemilik atau admin lewat panggilan atau secara langsung.
- **CLI.** Perintah pertama setelah perubahan melaporkan bahwa konfigurasi telah pindah. Jika perangkat sudah memiliki akses ke penyimpanan tim, menjalankan perintah lagi sudah cukup. Jika tidak, pesan menampilkan perintah `rdc vault enable` yang harus dijalankan.

### Menonaktifkannya

Hanya pemilik yang dapat melakukan ini, di `/account/config-storage/isolation` pada portal dengan **Nonaktifkan isolasi tim**. Browser memindahkan setiap versi tersimpan kembali ke penyimpanan organisasi dan menghapus penyimpanan tim. Pemilik terlebih dahulu mengetik kode setiap anggota yang hanya memiliki penyimpanan tim. Halaman kemudian menampilkan tautan yang dipakai anggota tersebut untuk membuka penyimpanan organisasi.

Konfigurasi tim hanya dapat dibaca sampai pemindahan selesai. Jika tab tertutup, buka lagi halaman itu: prosesnya dilanjutkan dengan tim yang tersisa.

### Yang tidak dilindunginya

- **Salinan sebelumnya.** Siapa pun yang memegang kunci organisasi sebelum perubahan masih dapat membuka salinan yang dibuat sebelumnya, seperti cache offline atau cadangan. Isolasi melindungi apa yang ditulis sesudahnya.
- **Konfigurasi tingkat organisasi.** Konfigurasi ini tidak diisolasi, jadi rahasia yang tidak boleh dilihat suatu tim tidak seharusnya disimpan di dalamnya.
- **Pemilik dan admin.** Mereka dapat membuka penyimpanan setiap tim.
- **Server yang berniat jahat.** Server menyajikan kode portal, sehingga dapat membaca apa yang didekripsi browser.

Setelah perubahan, [ganti kunci organisasi](/id/docs/config-storage-keys#change-the-organization-key), agar kunci lama milik mantan anggota tidak lagi membuka konfigurasi tingkat organisasi.

## Belum tersedia

- Memilih konfigurasi default lain dari portal.
- Peralihan organisasi ke satu penyimpanan konfigurasi per tim.

## Terkait

- [Kunci dan pemulihan](/id/docs/config-storage-keys), passkey, kit pemulihan, anggota, dan pergantian kunci
- [Pendaftaran dan sinkronisasi](/id/docs/config-storage-sync), pendaftaran tanpa layar (headless), pembacaan offline, versi
- [Keamanan](/id/docs/config-storage-security), perlindungan, batasan, dan pemecahan masalah
- [Model Keamanan](/id/docs/security-model), siapa dapat melihat apa
- [Konsol Web](/id/docs/web-console), membuka kunci di browser
