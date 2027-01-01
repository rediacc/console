---
title: "Hub OAuth"
description: "Hubungkan Hub ke penyedia OAuth2 seperti Nextcloud, Keycloak, atau GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: id
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub bekerja dengan penyedia OAuth2 standar apa pun. Pengaturannya berupa variabel lingkungan di `hub/.env`, di samping layanan Hub. Untuk penyiapan, lihat [Hub](/id/docs/hub).

## Variabel

| Variabel | Arti | Wajib |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID klien OAuth2 | Ya |
| `HUB_OAUTH_CLIENT_SECRET` | Rahasia klien OAuth2 | Ya |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint otorisasi penyedia | Ya |
| `HUB_OAUTH_TOKEN_URL` | Endpoint token penyedia | Ya |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo penyedia | Ya |
| `HUB_OAUTH_USERINFO_PATH` | Jalur bertitik menuju nama pengguna di JSON userinfo | Ya |
| `HUB_OAUTH_REDIRECT_URI` | Pengganti URL callback, dihitung otomatis jika kosong | Tidak |
| `HUB_OAUTH_SCOPES` | Scope tambahan, dipisahkan spasi | Tidak |
| `HUB_SESSION_SECRET` | String heksadesimal untuk menandatangani cookie sesi, 32 byte atau lebih | Disarankan |
| `HUB_ALLOWED_GROUPS` | Grup yang anggotanya boleh masuk, dipisahkan koma; `*` saja untuk semua orang | Ya |
| `HUB_OAUTH_GROUPS_PATH` | Jalur bertitik menuju grup di JSON userinfo, secara default `groups` di sebelah nama pengguna | Tidak |
| `HUB_ADMIN_USERS` | Nama pengguna para administrator, dipisahkan koma | Tidak |

Jalur userinfo adalah jalur yang dipisahkan titik di dalam respons JSON. Untuk `{"ocs":{"data":{"id":"alice"}}}`, gunakan `ocs.data.id`.

## Pengaturan penyedia

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Masuk di penyedia saja tidak cukup. Hub hanya mengizinkan pengguna masuk jika salah satu grup pengguna tersebut ada di `HUB_ALLOWED_GROUPS`. Hub membaca grup dari respons userinfo, secara default dari kolom `groups` di sebelah nama pengguna. Tanpa `HUB_ALLOWED_GROUPS`, setiap upaya masuk ditolak. Nilai `*` saja mengizinkan siapa pun yang dapat masuk di penyedia.

GitHub tidak mengirim grup dalam respons ini, sehingga nama grup tidak berfungsi dengannya, dan `*` mengizinkan setiap akun GitHub. Gunakan penyedia yang mengirim grup jika akses harus dibatasi.

Sesi masuk berlaku paling lama 24 jam. Sesi berakhir lebih cepat saat pengguna keluar, dengan `sudo renet hub signout <username>` atau `--all`, atau saat Hub dimulai ulang dengan pengaturan masuk yang berubah. Mulai ulang lainnya tidak mengeluarkan siapa pun.

Menghapus pengguna di penyedia baru berlaku saat pengguna itu mencoba masuk lagi. [Operasional Hub](/id/docs/hub-operations) menunjukkan cara mengakhiri akses sekarang juga.

Atur `HUB_ALLOWED_GROUPS` di `hub/.env` terlebih dahulu, lalu perbarui agen dengan `rdc machine setup <machine>`.

## Terkait

- [Hub](/id/docs/hub)
- [Konfigurasi Hub](/id/docs/hub-configuration)
- [Operasional Hub](/id/docs/hub-operations)
