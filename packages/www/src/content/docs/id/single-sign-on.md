---
title: Single Sign-On dan Akun Tertaut
description: "Masuk dengan Google, GitHub, Microsoft, atau GitLab, melalui penyedia OpenID Connect milik organisasi, atau melalui SAML atau LDAP di server yang di-hosting sendiri. Juga membahas akun yang ditautkan dan bagaimana sesi tetap terikat pada satu organisasi."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: id
sourceHash: "df304669e9657c77"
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
- Memilih organisasi lain di menu ruang kerja portal membuka sesi baru yang terikat pada organisasi tujuan dan mengakhiri sesi lama. Sesi yang dimulai dengan akun sosial beralih dengan cara yang sama. Sesi dari single sign-on suatu organisasi tidak dapat beralih, dan organisasi yang mewajibkan proses masuknya sendiri menjawab dengan 403 `SSO_REQUIRED` beserta URL masuknya.
- Sesi yang dicabut server dijawab dengan 401 `SESSION_REBIND`. Untuk sesi yang dibuat sebelum pengikatan ini ada, pengguna perlu masuk sekali lagi.

CLI mengubah jawaban ini menjadi pesan yang mudah dipahami. Setelah pesan seperti itu, masuk lagi dengan `rdc auth login` atau lewat URL masuk dalam pesan, lalu ulangi perintahnya.

## Single Sign-On milik organisasi

Di cloud Rediacc, sebuah organisasi dapat memasukkan orang-orangnya melalui penyedia OpenID Connect miliknya sendiri. Single Sign-On termasuk dalam paket mulai dari Professional.

1. Pemilik atau admin membuka **Single sign-on** di portal dan memasukkan penerbit, ID klien, dan rahasia klien dari penyedia.
2. Nama URL masuk di halaman yang sama menentukan alamat tempat orang masuk, `/account/login/<name>`.

Halaman itu juga memverifikasi domain organisasi melalui record TXT. SCIM, pada paket mulai dari Business, memungkinkan penyedia identitas menambah dan menghapus anggota. Tokennya dibuat melalui API, karena portal belum memiliki halaman untuk token tersebut.

## SAML dan LDAP di server yang di-hosting sendiri

[Server yang di-hosting sendiri](/id/docs/on-premise) dapat menerima proses masuk melalui penyedia SAML atau direktori LDAP milik perusahaan sendiri. Cloud Rediacc tidak menawarkan keduanya, dan server yang di-hosting sendiri tidak menawarkan masuk dengan akun sosial. Single Sign-On termasuk dalam paket mulai dari Professional.

Server membaca pengaturan untuk keduanya dari variabel lingkungannya. Jika hanya sebagian variabel wajib yang diatur, server tidak mau berjalan, dan log menyebutkan apa yang kurang. File compose dari `rdc server install` tidak meneruskan variabel ini, sehingga setiap variabel yang dipakai ditambahkan ke daftar `environment` pada layanan `web`-nya.

**SAML** memerlukan `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, dan `PUBLIC_SITE_URL`. Halaman masuk lalu menampilkan tombol yang mengarah ke penyedia. Penyedia diatur dengan nilai-nilai berikut:

| Pengaturan di penyedia | Nilai |
|---|---|
| ID entitas (Entity ID, audience) | `https://<server>/account/api/v1/auth/saml` |
| Alamat untuk jawaban (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| Tanda tangan | Asersi (assertion) ditandatangani, bukan hanya respons |
| Name ID | Persisten (persistent). Alamat email atau ID sementara (transient) ditolak. |
| Atribut | Alamat email, sebagai `email` atau `mail` |

**LDAP** memerlukan `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD`, dan `LDAP_BASE_DN`. Koneksinya selalu terenkripsi: `ldaps://`, atau `ldap://` dengan `LDAP_START_TLS=true`. `LDAP_CA_CERT` menyebutkan otoritas sertifikat privat, dan `LDAP_USER_FILTER` menggantikan filter pencarian. Filter itu harus memuat `{username}`, jika tidak, server tidak mau berjalan. Proses masuk dilakukan dengan sebuah permintaan, `POST /account/api/v1/auth/ldap/login` dengan `username` dan `password`. Halaman masuk tidak memiliki formulir untuk itu.

Aturannya sama untuk keduanya:

- Hanya anggota organisasi server yang dapat masuk, jadi orang baru diundang terlebih dahulu.
- Saat pertama kali masuk, alamat email dari penyedia atau direktori dicocokkan dengan seorang anggota. Orang tidak boleh memiliki cara untuk mengubah sendiri alamat itu di sana.
- Proses masuk berikutnya mengikuti ID permanen, sehingga nama atau alamat email baru tidak mengubah apa pun.
- Sesi berakhir 12 jam setelah masuk, dan [penguncian kredensial](/id/docs/single-sign-on#the-credential-lock) berlaku.

## Identitas hanya milik satu server

Server yang di-hosting sendiri memberi dirinya sebuah ID saat pertama kali ada yang masuk dengan SAML atau LDAP, dan setiap identitas yang ditautkan di sana membawa ID itu. Identitas dari cloud Rediacc tidak pernah dapat dipakai untuk masuk ke server yang di-hosting sendiri, dan sebaliknya, sekalipun keduanya memakai penyedia identitas yang sama. Orang yang memakai keduanya memiliki dua akun terpisah.
