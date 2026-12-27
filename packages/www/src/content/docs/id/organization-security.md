---
title: Keamanan Organisasi
description: Lihat anggota mana yang memakai autentikasi dua faktor, wajibkan untuk seluruh organisasi, dan pulihkan anggota yang ditangguhkan.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: id
sourceHash: "72a446ccf3fef951"
---

# Keamanan Organisasi

Halaman Keamanan organisasi di portal mengatur perlindungan yang berlaku untuk setiap anggota organisasi. Halaman ini membahas status dua faktor para anggota, kewajiban dua faktor untuk seluruh organisasi, batas pada sesi portal, token, izin agen, dan jendela waktu tanpa pengawasan, domain undangan, email keamanan wajib, tiga tingkat keamanan, daftar periksa, perubahan yang ditahan, dan ekspor kepatuhan.

## Status dua faktor anggota

Pemilik dan admin melihat kolom 2FA di halaman Anggota. Setiap anggota menampilkan TOTP, Passkey, atau Tidak ada, dan filter Tanpa 2FA hanya mencantumkan anggota yang tidak memiliki keduanya. Anggota yang bukan pemilik atau admin tidak melihat kolom ini, dan permintaan daftar anggota tidak menyertakan field tersebut.

Passkey yang terikat ke identitas konfigurasi mana pun milik anggota dihitung sebagai dua faktor, sama seperti aplikasi autentikator.

## Kode cadangan

Setelah penyiapan dua faktor menampilkan kode cadangan, tombol **Kode sudah saya simpan** mencatat bahwa anggota sudah menyimpannya. Konfirmasi ini dihapus saat kode dibuat ulang. Daftar periksa keamanan memiliki baris Kode cadangan sudah disimpan yang mengikuti konfirmasi tersebut. Lihat [Keamanan Akun & API](/id/docs/account-security).

## Mewajibkan dua faktor

Pemilik atau admin mengaktifkan Wajibkan autentikasi dua faktor di halaman Keamanan organisasi, atau mengonfirmasinya dengan passkey pada kartu di [obrolan asisten](/id/docs/ai-console#portal-settings-in-the-chat). Perubahan ini memerlukan tiga hal:

- Pelaku sudah mengaktifkan dua faktor. Tanpa itu, permintaan ditolak.
- Sesi terverifikasi (autentikasi ulang).
- Masa tenggang 1 sampai 30 hari, default 14. Mengubah masa tenggang di kemudian hari tidak menggeser tenggat yang sudah berjalan.

Saat diaktifkan, tenggat ditetapkan pada waktu aktivasi ditambah masa tenggang, dan halaman menampilkan tanggal itu sebelum perubahan dikonfirmasi. Organisasi yang tidak pernah mengubah pengaturan ini tidak mewajibkannya.

Setiap perubahan menulis peristiwa `org.security.setting_changed` beserta nilai lama dan baru. Mengaktifkan kewajiban, atau memperpendek masa tenggang, langsung berlaku; menonaktifkannya atau memperpanjang masa tenggang melonggarkan organisasi, sehingga perubahan itu ditahan menunggu persetujuan (lihat [Perubahan yang ditahan](#held-changes)).

## Masa tenggang dan penangguhan

Selama kewajiban ini aktif, setiap anggota berada dalam salah satu dari tiga status:

| Status | Arti |
|---|---|
| Patuh | Memiliki TOTP atau passkey, atau merupakan pemilik. |
| Masa tenggang | Tidak memiliki keduanya, dan tenggat belum lewat. |
| Ditangguhkan | Tidak memiliki keduanya, dan tenggat sudah lewat. |

Anggota yang bergabung setelah kewajiban aktif mendapat masa tenggang penuh sejak hari bergabung. Pemilik tidak pernah ditangguhkan.

Penangguhan hanya berlaku untuk satu organisasi itu. Keanggotaan, tim, dan data tetap disimpan, dan orang yang sama tetap memiliki akses penuh di organisasi yang tidak mewajibkan dua faktor. Anggota yang ditangguhkan ditolak dengan `ORG_TWO_FACTOR_REQUIRED` pada setiap permintaan untuk organisasi tersebut: halaman portal, konfigurasi, token API, dan izin agen. Masuk, pengaturan akun, penyiapan dua faktor, daftar organisasi, berpindah organisasi, dan keluar dari organisasi tetap tersedia.

Di portal, anggota yang ditangguhkan melihat layar penyiapan dengan tautan ke pengaturan akun. Di CLI, perintah berhenti dengan satu baris yang menyebutkan organisasi dan URL penyiapan.

## Email pengingat

Anggota tanpa dua faktor menerima email saat kewajiban diaktifkan, lalu lagi 7, 3, dan 1 hari sebelum tenggat. Jika masa tenggangnya 7 hari atau kurang, email saat aktivasi dan pengingat yang seharusnya jatuh sebelum aktivasi tidak dikirim. Email pertama mengikuti sisa waktu saat aktivasi: pengingat 7 hari untuk masa tenggang 4 sampai 7 hari, pengingat 3 hari untuk 2 sampai 3 hari, dan pengingat 1 hari untuk 1 hari. Satu pemberitahuan penangguhan menyusul setelah tenggat. Pemilik dan admin menerima satu ringkasan pada saat tenggat yang menyebutkan anggota yang ditangguhkan. Setiap email dikirim satu kali.

## Memulihkan akses

Anggota yang ditangguhkan mengaktifkan TOTP atau menambahkan passkey di pengaturan akun. Akses kembali pada permintaan berikutnya, tanpa perlu masuk ulang. Token dan izin agen milik anggota itu berfungsi lagi pada saat yang sama.

Pemilik organisasi yang mewajibkan dua faktor tidak dapat menonaktifkan dua faktor miliknya sendiri. Nonaktifkan kewajibannya terlebih dahulu.

Menonaktifkan kewajiban menghapus tenggat.

## Batas sesi

Kartu Batas sesi portal membatasi berapa lama sebuah sesi portal bertahan:

- **Batas waktu tidak aktif.** 15 sampai 10.080 menit tanpa penekanan tombol atau gerakan pointer. Polling di latar belakang dari tab yang terbuka tidak dihitung sebagai aktivitas.
- **Umur sesi.** 1 sampai 8.760 jam setelah masuk, aktif atau tidak.

Kedua batas nonaktif secara default, dan field kosong menonaktifkan salah satunya. Anggota beberapa organisasi terikat pada batas paling ketat di antara semuanya.

Portal memperbarui sesinya paling lama setiap 15 menit, dan setiap pembaruan memeriksa kedua batas. Sesi yang melewati batas akan berakhir, halaman masuk menyebutkan alasannya (tidak aktif atau umur sesi), dan peristiwa `auth.session.expired` ditulis. Login CLI adalah token API, sehingga yang mengikatnya adalah batas token di bawah.

## Batas token, izin, dan tanpa pengawasan

Kartu Batas token, izin, dan tanpa pengawasan mengatur masa berlaku terpanjang setiap kredensial di organisasi:

| Batas | Rentang | Default |
|---|---|---|
| Maksimum token API | 1 sampai 365 hari | 365 hari |
| Setiap token API harus kedaluwarsa | aktif atau nonaktif | nonaktif |
| Maksimum izin agen | 1 sampai 30 hari | 30 hari |
| Maksimum jendela waktu tanpa pengawasan | 0 sampai 24 jam, 0 berarti nonaktif | 24 jam |

Permintaan yang melampaui batas ditolak dengan `ORG_TTL_FLOOR`, yang menyebutkan nilai maksimumnya: token API yang berlaku terlalu lama, token tanpa masa kedaluwarsa saat kedaluwarsa diwajibkan, izin agen yang berlaku terlalu lama, atau jendela waktu tanpa pengawasan yang lebih panjang dari maksimum. Izin agen baru berlaku 7 hari, atau sebesar maksimum jika itu lebih pendek. Maksimum 0 jam menolak setiap jendela waktu tanpa pengawasan. Token login CLI berakhir paling lambat pada maksimum token API.

Menurunkan batas juga memperpendek kredensial yang sudah diterbitkan. Setiap token API dan izin agen yang lebih panjang berakhir pada nilai maksimum baru dihitung dari sekarang, dan jendela waktu tanpa pengawasan yang terbuka berakhir pada waktu mulainya ditambah maksimum baru. Mewajibkan kedaluwarsa memberi setiap token yang tidak memilikinya waktu berakhir sebesar maksimum dihitung dari sekarang. Tidak ada yang pernah diperpanjang.

## Domain undangan

Kartu Domain undangan membatasi siapa yang dapat bergabung. Jika daftar diisi, undangan ke alamat di luar daftar ditolak, begitu pula penerimaan undangan dengan alamat seperti itu, keduanya dengan `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` hanya menerima alamat di example.com.
- `*.example.com` menerima subdomain seperti `eu.example.com`, tetapi tidak example.com itu sendiri atau tiruan seperti `example.com.evil.io`.
- Perbandingan tidak membedakan huruf besar dan kecil.

Daftar kosong menerima domain apa pun, dan itulah default-nya. Anggota lama di luar daftar tetap menjadi anggota, dan undangan mitra tidak diperiksa.

## Email keamanan wajib

Lima email keamanan bersifat opsional bagi setiap pengguna: masuk dari perangkat baru, kode perangkat disetujui, token API dibuat, penguncian akibat gagal masuk, dan sesi dicabut. Organisasi dapat mewajibkan yang mana pun. Anggota yang sudah memilih tidak menerima tetap mendapat email yang wajib, dan halaman Notifikasi menampilkan sakelarnya terkunci dengan nama organisasi yang mewajibkannya. Pengguna yang tidak berada di organisasi seperti itu tetap memakai pilihannya sendiri.

## Tingkat keamanan

Kartu Tingkat keamanan menawarkan tiga preset. Standar adalah keadaan organisasi sebelum mengubah apa pun, kecuali masa tenggang dua faktor, yang dimulai dari 14 hari. Diperkuat dan Ketat masing-masing menetapkan batas minimum yang lebih ketat untuk pengaturan di bawah ini. Nilai ditampilkan seperti yang ditulis ekspor kepatuhan: `off` berarti tanpa batas, `none` berarti daftar kosong, dan `≤ 60` adalah batas atas dalam menit.

| Pengaturan | Kunci ekspor | Standar | Diperkuat | Ketat |
|---|---|---|---|---|
| Wajibkan dua faktor | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Tenggang dua faktor (hari) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Batas tidak aktif sesi (menit) | `session.idleMinutes` | `off` | `720` | `60` |
| Umur sesi (jam) | `session.absoluteHours` | `off` | `168` | `24` |
| Maksimum token API (hari) | `token.apiMaxDays` | `365` | `90` | `30` |
| Token API harus kedaluwarsa | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Maksimum izin agen (hari) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Maksimum jendela waktu tanpa pengawasan (jam) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Email keamanan wajib | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Maksimum kunci tidak aktif penyimpanan (menit) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Maksimum jendela persetujuan (menit) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Izin berbahaya | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Undang ulang setelah kunci berubah | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Minimum verifikasi tambahan | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Mode AI dinonaktifkan | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Masa berlaku pas SSH (hari) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Pengambilalihan repositori oleh organisasi lain | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Pengambilalihan repositori mengatur cara organisasi berbayar lain dapat mengambil alih repositori yang terikat pada organisasi ini: dengan bukti kunci repositori lalu 7 atau 30 hari untuk mengajukan keberatan, atau hanya dengan persetujuan pemilik atau dukungan. Pengambilalihan dengan bukti belum tersedia, jadi saat ini pemindahan memerlukan persetujuan tersebut di setiap tingkat.

Tingkat Diperkuat dan Ketat juga mewajibkan sebagian email keamanan. Pengaturan penyimpanan konfigurasi hanya berlaku untuk organisasi yang memilikinya. Preset tidak pernah menyentuh perlindungan di daftar periksa, seperti kewajiban passkey atau kontak keamanan.

## Kustom dan memenuhi

Kartu menampilkan label saat ini dan tingkat yang dipenuhi organisasi. Memenuhi berarti tingkat tertinggi yang semua batas minimumnya dipenuhi oleh nilai saat ini. Label adalah tingkat yang diterapkan selama setiap batas minimumnya masih dipenuhi. Jika sebuah pengaturan diubah ke nilai yang lebih longgar dari batas minimum tingkat yang diterapkan, label berubah menjadi Kustom. Memperketat pengaturan melampaui tingkat tersebut tidak mengubah label. Dalam mode Kustom, setiap pengaturan dapat diubah satu per satu.

Organisasi yang tidak pernah menerapkan tingkat dicatat satu kali dengan tingkat yang dipenuhinya; tidak ada pengaturannya yang berubah.

## Pratinjau dan terapkan

Memilih tingkat akan menampilkan pratinjau sebelum ada yang berubah: setiap pengaturan yang berubah, beserta nilai lama dan barunya, serta dampaknya:

- anggota tanpa dua faktor dan masa tenggang yang mereka dapatkan;
- sesi yang berakhir pada pembaruan berikutnya, beserta anggotanya;
- token API dan izin agen yang diperpendek, serta jendela waktu tanpa pengawasan yang berakhir;
- anggota yang selama ini menolak email tertentu yang kini menjadi wajib;
- pilihan kunci tidak aktif anggota yang dibatasi.

Konfirmasi menerapkan persis rencana yang dipratinjau dan memerlukan sesi terverifikasi (autentikasi ulang). Jika ada nilai yang berubah sejak pratinjau, penerapan ditolak dengan `LEVEL_PREVIEW_STALE`, dan diperlukan pratinjau baru. Setiap pengaturan yang diperketat oleh rencana langsung berlaku; pengaturan yang dilonggarkan menunggu bersama sebagai satu perubahan yang ditahan. Minimum verifikasi tambahan dan daftar mode AI termasuk kebijakan konfigurasi tersegel yang tidak dapat ditulis server, sehingga penerapan membiarkannya tertunda sampai disimpan dari penyimpanan konfigurasi yang sudah dibuka kuncinya. Tingkat baru dicatat setelah semuanya diterapkan: selama ada langkah yang tertunda atau perubahan yang ditahan, label tetap mengikuti tingkat yang dicatat sebelumnya (lihat [Kustom dan memenuhi](#custom-and-meets)), dan menerapkan tingkat itu lagi setelah bagian tersebut selesai akan mencatatnya.

## Daftar periksa keamanan

Kartu Daftar periksa keamanan mencantumkan perlindungan yang tidak pernah diatur oleh preset, masing-masing dengan status dan, selama belum selesai, tautan perbaikan:

- passkey wajib untuk membuka kunci penyimpanan konfigurasi;
- kunci persetujuan terpisah;
- isolasi tim dan penegakannya di mesin;
- kontak keamanan;
- pemulihan pemilik: pemilik atau admin kedua, atau slot kit pemulihan yang dipegang pemilik;
- kode cadangan yang sudah disimpan oleh pemilik dan setiap admin yang memakai aplikasi autentikator;
- dua faktor untuk setiap pemilik dan admin;
- domain undangan sudah diatur.

Sebuah baris berstatus selesai, perlu dikerjakan, belum tersedia (perlindungan yang sejauh ini belum ditawarkan Rediacc, seperti daftar IP yang diizinkan atau ekspor audit), atau tidak berlaku (baris penyimpanan konfigurasi pada organisasi yang tidak memilikinya, atau isolasi tim pada organisasi yang tidak pernah beralih ke isolasi tim, karena peralihan itu tidak tersedia di versi ini). [Single Sign-On](/id/docs/single-sign-on), SCIM, dan domain terverifikasi bersifat opsional: masing-masing dihitung selesai begitu digunakan, tidak berlaku sebelum itu, dan tidak mengubah skor. Skornya adalah bobot yang terpenuhi dibandingkan bobot yang berlaku, dari 100, mencakup semua baris dan setiap pengaturan tingkat; pengaturan tingkat dihitung terpenuhi jika setara dengan batas minimum Diperkuat atau lebih ketat.

## Perubahan yang ditahan

Perubahan yang melonggarkan pengaturan tingkat tidak langsung berlaku, dari halaman mana pun dibuat: pengaturan organisasi, pengaturan sesi penyimpanan konfigurasi, persetujuan dan pas SSH, Izin Berbahaya, sakelar undang ulang, catatan kebijakan, atau penerapan tingkat. Dua jenis pengaturan tanpa tingkat ditahan dengan cara yang sama: sakelar yang melarang penghapusan oleh AI yang terhubung, dan batas tentang siapa yang dapat mengakses aplikasi. Jawabannya adalah HTTP 202 dengan nilai yang tidak berubah, dan kartu Perubahan keamanan yang tertunda mencantumkan perubahan tersebut.

- Pemilik atau admin kedua, bukan yang mengusulkannya, menyetujuinya dengan dua faktor dan sesi terverifikasi (autentikasi ulang), lalu perubahan langsung berlaku.
- Organisasi tanpa pemilik atau admin kedua menerapkannya setelah 24 jam, kecuali pemilik atau admin membatalkannya lebih dulu.
- Perubahan yang ditahan kedaluwarsa setelah 7 hari dan tidak menerapkan apa pun.

Pengetatan langsung berlaku. Kewajiban passkey, kunci persetujuan terpisah, dan domain undangan langsung berlaku, baik saat diperketat maupun dilonggarkan. Mengusulkan perubahan apa pun memerlukan dua faktor milik pengusul sendiri.

## Peringatan penyimpangan

Saat pelonggaran diterapkan, atau label berubah menjadi Kustom, peristiwa `org.security.posture_drift` mencatat label lama dan baru, pengaturan, pelaku, dan pemberi persetujuan. Setiap pemilik mendapat pemberitahuan, dan setiap pemilik serta kontak keamanan mendapat email. Peringatan ini wajib: tidak ada preferensi notifikasi yang dapat menonaktifkannya.

## Ekspor kepatuhan

Kartu Ekspor kepatuhan mengunduh file JSON atau CSV untuk pemilik dan admin: satu baris per pengaturan dengan nilai saat ini, nilainya di setiap tingkat, label dan tingkat yang dipenuhi, kontrol SOC 2 dan ISO 27001, serta perubahan terakhir beserta pelaku dan pemberi persetujuannya, lalu baris daftar periksa dan skor. Setiap unduhan menulis peristiwa `org.security.exported`. Halaman [SOC 2](/id/docs/legal-soc2) dan [ISO 27001](/id/docs/legal-iso27001) memetakan setiap kunci ekspor ke kontrolnya.
