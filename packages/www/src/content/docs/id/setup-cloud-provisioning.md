---
title: "Penyediaan Cloud"
description: "Buat dan hapus server di penyedia cloud dari CLI rdc, termasuk penyiapan dan konfigurasi proxy."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3.3
language: id
sourceHash: "c11ae943b94e8040"
---

# Penyediaan Cloud

Alih-alih membuat server secara manual, daftarkan penyedia cloud sekali saja dan biarkan `rdc machine provision` membuat mesin virtual, mendaftarkannya, dan menyiapkannya. Penyediaan berjalan lewat [OpenTofu](https://opentofu.org/), yang harus terinstal di workstation.

## Persiapan

1. Instal OpenTofu dari [opentofu.org/docs/intro/install](https://opentofu.org/docs/intro/install/).
2. Daftarkan kunci SSH ke konfigurasi agar server baru memercayainya:

```bash
rdc config ssh set --key ~/.ssh/id_ed25519
```

3. Ekspor token API penyedia ke variabel lingkungan. Token tidak pernah diteruskan lewat baris perintah.

## Menambahkan penyedia

```bash
rdc provider add my-linode \
  --provider linode/linode \
  --token-env LINODE_API_TOKEN \
  --region us-east \
  --type g6-standard-2
```

| Opsi | Keterangan |
|--------|-------------|
| `--provider <source>` | Penyedia yang dikenal, seperti `linode/linode` atau `hetznercloud/hcloud`. Hanya beberapa yang sudah diuji. Pengaturan untuk AWS, Azure, dan Google Cloud belum diuji |
| `--source <source>` | Sumber OpenTofu untuk penyedia kustom, dengan `--resource`, `--ipv4-output`, dan `--ssh-key-attr` untuk memetakannya |
| `--token-env <var>` | Variabel lingkungan yang menyimpan token API |
| `--region <region>`, `--type <type>`, `--image <image>` | Nilai default untuk mesin baru |
| `--ssh-user <user>` | Pengguna SSH, `root` secara default |

Salah satu dari `--provider` atau `--source` wajib diisi. `rdc provider list` menampilkan penyedia yang terdaftar dan `rdc provider remove <name>` menghapus satu penyedia.

## Menyediakan mesin

```bash
rdc machine provision prod-2 --provider my-linode
```

Perintah ini:

1. Membuat mesin virtual.
2. Menunggu SSH.
3. Mendaftarkan mesin di konfigurasi.
4. Menginstal agen Rediacc beserta dependensinya.
5. Mengonfigurasi proxy dan DNS, dengan mengambil domain dasar dari mesin lain di konfigurasi yang sama, kecuali `--base-domain` diberikan.

`--region`, `--type`, dan `--image` menimpa nilai default penyedia untuk satu mesin. `--no-infra` melewati langkah proxy dan DNS, dan `--debug` menampilkan keluaran terperinci.

## Menghapus mesin

```bash
rdc machine deprovision prod-2
```

Perintah ini menghapus mesin virtual secara permanen dan menghapusnya dari konfigurasi. Perintah meminta konfirmasi kecuali `--force` diberikan, dan hanya berlaku untuk mesin yang dibuat dengan `machine provision`. `--archive-repos` mengarsipkan entri konfigurasi repositori yang ditempatkan di mesin tersebut, dengan kredensial yang tetap disimpan dan dapat dipulihkan.

Perintah lebih dulu menampilkan daftar repositori di mesin. Perintah ditolak, juga dengan `--force`, jika salah satunya tidak disebut oleh konfigurasi saat ini atau jika daftar tidak dapat dibaca, karena repositori milik konfigurasi lain akan hilang. Mesin yang sudah tidak ada atau tidak lagi merespons dikeluarkan dari konfigurasi dengan `rdc machine remove prod-2`, yang tidak menghancurkan apa pun. Jika server masih ada, hapus kemudian di penyedia.

## Terkait

- [Penyiapan Mesin](/id/docs/setup) untuk server yang dibuat secara manual
- [Penyiapan Lalu Lintas Publik](/id/docs/setup-infrastructure) untuk langkah proxy dan DNS
- [Pencadangan & Pemulihan](/id/docs/backup-restore) untuk melindungi repositori sebelum mesin dihapus
