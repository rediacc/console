---
title: Single Sign-On dan Akun Tertaut
description: Masuk dengan Google, GitHub, Microsoft, atau GitLab, tautkan akun tersebut ke satu akun Rediacc, dan pahami bagaimana sesi tetap terikat pada satu organisasi.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: id
sourceHash: "8e3fac202dd4dc98"
---

# Single Sign-On dan Akun Tertaut

Masuk dengan akun sosial memungkinkan seseorang mencapai portal dengan akun Google, GitHub, Microsoft, atau GitLab yang sudah ada. Fitur ini tersedia di semua paket. Sebuah penyedia hanya muncul di halaman masuk jika server sudah mengonfigurasinya.

## Masuk dengan akun sosial

1. Pilih **Lanjutkan dengan** sebuah penyedia di halaman masuk.
2. Penyedia meminta persetujuan dan mengembalikan Anda ke Rediacc.
3. Halaman konfirmasi singkat di **/account/sso/continue** menyelesaikan proses masuk.

Setiap penyedia harus menjamin alamat email, dan akun penyedia yang tidak dapat melakukannya ditolak:

- **Google.** Email harus terverifikasi.
- **GitHub.** Akun memerlukan email utama terverifikasi dan harus berumur sedikitnya 7 hari.
- **Microsoft.** Akun pribadi dan akun kerja diterima. Akun dikenali dari tenant dan object id-nya, sehingga orang yang sama di dua tenant dihitung sebagai dua akun.
- **GitLab.** Email harus sudah dikonfirmasi di gitlab.com.

Akun dikenali dari id tetap milik penyedia dan tidak pernah dari emailnya, sehingga mengganti email di penyedia tidak mengubah akun Rediacc mana yang dibuka.

## Menautkan ke akun yang sudah ada

Jika email dari penyedia cocok dengan akun Rediacc yang sudah ada, tidak ada yang ditautkan secara otomatis. Penautan baru selesai setelah salah satu dari hal berikut:

- Browser sudah memiliki sesi akun tersebut.
- Kode 6 digit yang dikirim ke alamat email akun dimasukkan.

Jika email belum memiliki akun dan pendaftaran terbuka, akun baru dibuat dan emailnya ditandai sudah terbukti. Tidak ada akun yang dibuat dari [negara yang ditutup](/id/docs/installation#closed-countries). Di negara tempat akun hanya boleh dipakai untuk keperluan kerja, masuk dengan akun sosial tidak membuat akun: pendaftaran pertama memerlukan alamat email dan konfirmasi bahwa akun dipakai untuk kerja. Pada instans dalam mode perusahaan, pendaftaran ditutup dan masuk dengan akun sosial tetap mati sampai pemilik mengaktifkannya.

**Pengaturan** memuat daftar akun tertaut. Melepas tautan mengakhiri setiap sesi yang masuk melalui penyedia tersebut. Tautan yang menjadi satu-satunya cara masuk tidak dapat dilepas, jadi siapkan kata sandi atau penyedia lain terlebih dahulu.

## Penguncian kredensial

Sesi yang dimulai dengan akun sosial bukan sesi kredensial. Permintaan untuk mengganti kata sandi, mendaftarkan passkey, menyiapkan atau menonaktifkan autentikasi dua faktor, mengganti email, mengakses materi pemulihan, atau melepas tautan akun ditolak dengan 403 `LOCAL_FACTOR_REQUIRED` sampai sesi membuktikan faktor lokal. Kode autentikator baru atau pemeriksaan passkey pada sesi yang sama membuka penguncian ini selama 10 menit. Magic link atau kata sandi tidak dihitung, dan bukti dari sesi lain tidak berlaku.

Sesi sosial juga berakhir 12 jam setelah masuk, apa pun aktivitasnya.

## Sesi yang terikat organisasi

Setiap sesi milik satu organisasi, yang dipilih saat masuk. Jika ada beberapa organisasi dan tidak ada yang disebutkan, sesi terikat pada organisasi yang terakhir dipakai.

- Permintaan yang menyebut organisasi lain dijawab dengan 403 `ORG_SESSION_MISMATCH`, dan portal mengunci setiap penyimpanan konfigurasi yang kuncinya terbuka.
- Memilih organisasi lain di menu ruang kerja portal membuka sesi baru yang terikat pada organisasi tujuan dan mengakhiri sesi lama. Sesi sosial tidak dapat beralih, dan organisasi yang mewajibkan proses masuknya sendiri menjawab dengan 403 `SSO_REQUIRED` beserta URL masuknya.
- Sesi yang dicabut server dijawab dengan 401 `SESSION_REBIND`. Untuk sesi yang dibuat sebelum pengikatan ini ada, pengguna perlu masuk sekali lagi.

CLI mengubah jawaban ini menjadi pesan yang mudah dipahami. Setelah pesan seperti itu, masuk lagi dengan `rdc auth login` atau lewat URL masuk dalam pesan, lalu ulangi perintahnya.
