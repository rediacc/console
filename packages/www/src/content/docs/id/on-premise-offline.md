---
title: "On-Premise Offline dan CLI"
description: "Instal server di mesin air-gapped, serta instal dan perbarui CLI dari server on-premise."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: id
sourceHash: "80255c0fef27d0d8"
---

# On-Premise Offline dan CLI

Mesin air-gapped diinstal dari bundel bertanda tangan yang dibuat di tempat lain. Setelah server berjalan, CLI dapat diinstal dari server tersebut dan diarahkan untuk memperbarui diri dari sana. Untuk instalasi standar, lihat [Instalasi On-Premise](/id/docs/on-premise).

## Instalasi di mesin air-gapped

1. Di mesin yang memiliki akses internet, buat bundelnya:

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   Perintah ini menampilkan sidik jari penandatangan. Bawa sidik jari itu ke sisi air-gapped lewat jalur yang berbeda dari jalur bundel.

2. Pindahkan bundel ke workstation yang dapat menjangkau mesin, lalu mulai instalasi:

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   Instalasi memverifikasi bundel, tidak memanggil apa pun ke luar, dan berhenti di langkah lisensi. Instalasi menulis file permintaan sertifikat. Hanya `--tls byo` yang berfungsi secara offline.

3. Di mesin yang online dan sudah masuk, terbitkan sertifikatnya:

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. Jalankan ulang instalasi dari langkah 2 dengan `--cert cert.json`.

Upgrade dilakukan dengan cara yang sama, dengan `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`.

## Menginstal CLI dari server

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

Skrip ini mengunduh CLI dari server, membaca kanal pembaruan dari server, dan menulis konfigurasi default yang menunjuk ke server itu. `rdc update` kemudian memeriksa server tersebut. Variabel kanal tidak diperlukan.

Tanpa akses internet, tetapkan juga lokasi rilis agar pembaruan diambil dari server, bukan dari CDN publik:

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## Memakai beberapa server

Konfigurasi bernama menjaga lingkungan tetap terpisah. Masing-masing menyimpan URL server akun dan token API sendiri, sehingga berganti konfigurasi berarti berganti seluruh konteks.

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## Variabel

| Variabel | Dipakai oleh | Kegunaan |
|---|---|---|
| `REDIACC_SERVER_URL` | Skrip instalasi | URL server akun |
| `REDIACC_RELEASES_URL` | Skrip instalasi, updater | Endpoint rilis. Default: `https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | Skrip instalasi | Menimpa kanal pembaruan yang terdeteksi dari server |
| `REDIACC_ACCOUNT_SERVER` | CLI | Menimpa server akun untuk semua perintah |
| `REDIACC_UPDATE_CHANNEL` | CLI | Menimpa kanal untuk `rdc update` |

CLI memperoleh kunci publik enkripsi server, versi CLI minimum yang didukung, dan kanal pembaruan dari server itu sendiri, sehingga hanya URL server yang diperlukan.

## Terkait

- [Instalasi On-Premise](/id/docs/on-premise)
- [Lisensi on-premise](/id/docs/on-premise-licensing)
- [Kanal Rilis](/id/docs/release-channels)
