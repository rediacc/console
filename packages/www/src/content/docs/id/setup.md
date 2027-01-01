---
title: "Penyiapan Mesin"
description: "Buat konfigurasi, daftarkan server, dan siapkan untuk repositori terenkripsi."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: id
sourceHash: "af09c2e52c2868a8"
---

# Penyiapan Mesin

Mesin adalah server yang menampung repositori. Penyiapannya memerlukan tiga perintah: buat konfigurasi, daftarkan server, dan siapkan server itu. Lalu lintas publik, backend penyimpanan, dan penyediaan cloud bersifat opsional dan dibahas di halaman tersendiri.

## Membuat konfigurasi

Konfigurasi adalah file bernama yang menyimpan pengaturan SSH, mesin, dan pemetaan repositori. File ini disimpan di `~/.config/rediacc/<name>.json`; konfigurasi default adalah `rediacc.json` dan dibuat otomatis saat pertama kali dipakai.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Untuk mengganti kunci di kemudian hari, jalankan `rdc config ssh set --key <path>`.

## Menambahkan mesin

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Opsi | Keterangan |
|--------|-------------|
| `--ip <address>` | Alamat IP atau nama host server |
| `--user <username>` | Pengguna SSH, yang memerlukan hak `sudo` |
| `--port <port>` | Port SSH, default `22` |

Perintah ini mengambil kunci host SSH server. Setelah sistem server diinstal ulang, segarkan kuncinya dengan `rdc machine scan-keys server-1`. Tampilkan mesin terdaftar dengan `rdc machine list`.

## Menyiapkan mesin

```bash
rdc machine setup server-1
```

Perintah ini menginstal agen Rediacc yang sesuai, Docker, containerd, dan alat enkripsi disk, membuat pengguna sistem `rediacc`, dan menyiapkan datastore yang menampung repositori terenkripsi. Perintah ini aman untuk dijalankan lagi.

| Opsi | Keterangan |
|--------|-------------|
| `--datastore-path <path>` | Direktori datastore di server, default `/mnt/rediacc` |
| `--datastore-size <size>` | Porsi disk yang dialokasikan, default `95%`; menerima `50G` atau `1T` |
| `--offline` | Penyiapan air-gapped: tanpa pemanggilan pengelola paket, jadi Docker dan alatnya harus sudah terinstal |
| `--no-converge` | Lewati restart daemon repositori yang menjalankan tata letak runtime lama |
| `--debug` | Keluaran terperinci |

Backend datastore dan perubahan ukurannya dibahas di [Datastore](/id/docs/setup-datastore).

## Memverifikasi koneksi

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Perintah pertama menjalankan satu perintah lewat SSH. `rdc doctor` memeriksa perangkat lunak pendukung lokal, kunci SSH, dan konfigurasi. Kegagalan dijelaskan di [Pemecahan Masalah](/id/docs/troubleshooting).

## Konfigurasi infrastruktur

Mesin yang melayani lalu lintas publik memerlukan domain dasar, alamat publik, dan kontak TLS. Semua ini diatur dengan `rdc machine infra set` dan diterapkan dengan `rdc machine infra push`. Opsi dan perilaku DNS dibahas di [Penyiapan Lalu Lintas Publik](/id/docs/setup-infrastructure).

## Beberapa konfigurasi

Simpan satu konfigurasi per lingkungan dan pilih pada perintah apa pun dengan `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` mencetak konfigurasi yang aktif. Variabel lingkungan `REDIACC_CONFIG` memilih satu konfigurasi untuk seluruh shell.

## Terkait

- [Datastore](/id/docs/setup-datastore) untuk penyimpanan lokal dan Ceph
- [Penyiapan Lalu Lintas Publik](/id/docs/setup-infrastructure) untuk domain, TLS, dan DNS
- [Penyediaan Cloud](/id/docs/setup-cloud-provisioning) untuk membuat server dari penyedia
- [Persyaratan](/id/docs/requirements) untuk sistem operasi server yang didukung
- [Repositori](/id/docs/repositories) untuk langkah berikutnya
