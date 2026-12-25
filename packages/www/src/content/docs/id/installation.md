---
title: "Instalasi"
description: "Instal, perbarui, dan kembalikan versi CLI rdc di Linux, macOS, dan Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: id
sourceHash: "9f70969f6bd1600f"
---

# Instalasi

`rdc` adalah satu-satunya alat yang diinstal secara manual, dan alat ini berjalan di workstation. Agen Rediacc di server diinstal oleh `rdc machine setup`. Pilih satu cara instalasi di bawah, lalu periksa hasilnya dengan `rdc --version`.

## Skrip instalasi

Linux dan macOS:

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

File biner ditempatkan di `$HOME/.local/bin`. Tambahkan direktori itu ke `PATH` di profil shell jika belum ada.

Windows PowerShell:

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

File biner ditempatkan di `%LOCALAPPDATA%\rediacc\bin`, dan penginstal menawarkan untuk menambahkannya ke `PATH`.

## Pengelola paket

Semua repositori paket ada di `releases.rediacc.com/<format>/<channel>/`. Ganti `stable` dengan `edge` untuk kanal edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, kompatibel RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** memerlukan Node.js 24.15 atau yang lebih baru:

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Pengelola paket ini hanya menginstal CLI. Sistem operasi server tercantum di [Persyaratan](/id/docs/requirements); Rocky dan Alma 10 dapat menjalankan CLI, tetapi tidak sebagai server.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tag: `:stable` (juga `:latest`), `:edge`, dan `:<version>` untuk versi tetap yang tidak berubah.

## Memperbarui dan kembali ke versi sebelumnya

| Tugas | Perintah |
|------|---------|
| Perbarui | `rdc update` |
| Periksa tanpa menginstal | `rdc update --check-only` |
| Tampilkan versi, kanal, dan status | `rdc update --status` |
| Kembali ke versi sebelumnya | `rdc update --rollback` |

## Kanal rilis

`stable` menerima rilis setelah tujuh hari berada di `edge`; `edge` menerima setiap penggabungan ke main. Build pratinjau memakai kanal `pr-N`. Kanal berlaku sama untuk skrip instalasi, repositori paket, tag Docker, dan `rdc update`. Lihat [Kanal Rilis](/id/docs/release-channels) untuk pertimbangannya.

Skrip instalasi secara default memakai `edge`, atau kanal yang sudah tersimpan di konfigurasi yang ada. Untuk memilih kanal lain, setel variabelnya pada shell yang menjalankan skrip:

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

CLI yang diinstal dari situs pratinjau pull request otomatis dikonfigurasi untuk pratinjau itu: pembaruan dan perintah akun mengikuti kanal dan server `pr-N`.

## Pembaruan biner jarak jauh

Perintah yang mengubah mesin, seperti deployment, pencadangan, dan `rdc machine setup`, lebih dulu menginstal agen Rediacc yang sesuai di mesin tersebut. Pembaruan ini tidak memutus lalu lintas: rute tetap melayani dari konfigurasi terakhirnya, koneksi yang ada tidak terpengaruh, dan kontainer aplikasi tidak disentuh. Perintah yang hanya membaca tidak pernah mengganti agen dan mencetak peringatan jika versinya berbeda.

Untuk melewati penyegaran rute proxy setelah pembaruan, gunakan `--skip-router-restart` atau `REDIACC_SKIP_ROUTER_RESTART=1`.

## Data penggunaan

`rdc` mengirim data penggunaan, misalnya perintah mana yang dijalankan, berapa lama, dan apakah gagal, hanya setelah seseorang menyetujuinya. `rdc` bertanya satu kali di terminal, saat `rdc auth login` atau `rdc config init`. [Kebijakan Telemetri](/id/telemetry-policy) memuat semuanya. Jawaban dapat diubah kapan saja:

| Tugas | Perintah |
|------|---------|
| Menolak | `rdc telemetry off` |
| Melihat pertanyaan lagi dan menjawabnya | `rdc telemetry on` |
| Menampilkan aktif atau nonaktif, beserta alasannya | `rdc telemetry status` |

Jawaban berlaku untuk setiap konfigurasi dan setiap perintah `rdc` dari akun pengguna yang sama. Jawaban hanya disimpan di perangkat dan tidak pernah disinkronkan. Tidak menjawab, atau jawaban yang tidak dapat dibaca, dihitung sebagai tidak: `rdc` lalu tidak membuka koneksi apa pun untuk data penggunaan. Skrip, pekerjaan CI, atau agen AI tidak pernah ditanya, dan `rdc telemetry on` menolak mereka. Variabel lingkungan `REDIACC_TELEMETRY_DISABLED=1` dan `CI` membuat data penggunaan tetap nonaktif bahkan setelah Anda menyetujuinya.

Agen Rediacc di server mengirim data penggunaan hanya jika pemilik organisasi mengizinkannya di pengaturan organisasi di portal. Saat `rdc` menjalankan agen, jawaban di perangkat juga harus ya. Halaman pengaturan yang sama mematikan data penggunaan untuk semua komputer di organisasi, serta statistik konsol yang di-hosting.

Pengaturan di sebuah perangkat tidak berlaku untuk:

- Orang lain, akun pengguna lain, dan perangkat lain. Masing-masing punya jawabannya sendiri.
- Perintah yang berjalan di konsol yang di-hosting atau lewat proxy. Kebijakan Telemetri menjelaskan apa yang dicatat di sana.
- Pekerjaan yang sudah berjalan. Pekerjaan di mesin mempertahankan pengaturan yang berlaku saat dimulai, dan perintah yang sedang berjalan masih dapat mengirim profil kinerja terakhirnya.

Pencadangan terjadwal dan timer lain di mesin berjalan tanpa `rdc` dan tidak mengirim data penggunaan.

## Negara yang ditutup

Berdasarkan hukum Uni Eropa, perangkat lunak ini ditutup untuk Rusia, Belarus, dan Korea Utara. Pemeriksaan melihat negara dari alamat jaringan pada saat itu. Pemeriksaan ini tidak menanyakan kewarganegaraan siapa pun dan tidak mencari VPN atau Tor.

| Tempat | Unduhan dan pembaruan | Akun baru | Lisensi gratis | Pesanan berbayar |
|------|------|------|------|------|
| Rusia, Belarus, Korea Utara | Tidak | Tidak | Tidak | Tidak |
| Iran, Suriah, Kuba, wilayah Ukraina yang diduduki | Ya | Ya | Ya | Tidak |

Akses yang ditutup dijawab dengan status HTTP 451 dan teks singkat. Dokumentasi dan kode sumber publik tetap terbuka di mana pun.

Bagi pelanggan yang bepergian ke Rusia, Belarus, atau Korea Utara:

- Aplikasi yang berjalan tetap berjalan. Lisensi yang sudah terpasang tetap berlaku sampai tanggal berakhirnya sendiri, dan server di negara lain memperpanjang lisensinya seperti biasa.
- Pelanggan tetap dapat masuk ke akun yang sudah ada.
- `rdc update` serta lisensi baru atau perpanjangan lisensi ditolak dengan pesan yang menyebutkan alasannya.

Jika akses ditolak karena keliru, misalnya karena alamat jaringan yang salah, kirim email ke contact@rediacc.com.

## Terkait

- [Persyaratan](/id/docs/requirements)
- [Mulai Cepat](/id/docs/quick-start)
- [Kanal Rilis](/id/docs/release-channels)
- [Alat](/id/docs/tools)
