---
title: "Aturan Rediacc"
description: "Konvensi yang harus diikuti aplikasi agar berjalan di repositori Rediacc: Rediaccfile, compose, deployment, dan kesalahan umum."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: id
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Aturan Rediacc

Setiap repositori berjalan di lingkungan terisolasi dengan daemon Docker sendiri, volume terenkripsi, dan rentang alamat khusus. Aplikasi yang mengikuti aturan di halaman ini berfungsi di sana tanpa perubahan. Jaringan, penyimpanan, migrasi langsung, dan keamanan punya halaman sendiri.

## Rediaccfile

- Setiap repositori memerlukan `Rediaccfile`, yaitu skrip bash berisi fungsi siklus hidup.
- `up()` menjalankan layanan dan `down()` menghentikannya. `info()` bersifat opsional dan melaporkan status.
- File ini dimuat dengan source, sehingga dapat memakai variabel shell maupun variabel lingkungan.

| Variabel | Deskripsi |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Direktori utama repositori yang terpasang |
| `REDIACC_NETWORK_ID` | Pengenal lingkungan terisolasi milik repositori |
| `REDIACC_REPOSITORY` | GUID repositori |
| `{SVCNAME}_IP` | Alamat sebuah layanan, dengan nama layanan dalam huruf besar |

Contoh minimal:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Gunakan `renet compose`, jangan pernah `docker compose`.** Ini adalah perintah agen Rediacc di mesin dan menerapkan isolasi jaringan, host networking, alamat per layanan, dan label layanan.
- **Jangan mengatur `network_mode`.** Host networking dipaksakan pada setiap layanan.
- **Jangan mengatur label yang disisipkan `renet compose`**, seperti `rediacc.service_ip`. Label yang perlu diatur secara manual tercantum di [Label Perutean](/id/docs/networking-labels).
- **Pemetaan `ports:` diabaikan.** Tambahkan `rediacc.service_port` untuk rute HTTP (layanan tanpa label ini tidak mendapat rute), dan `rediacc.tcp_ports` atau `rediacc.udp_ports` untuk meneruskan port lain.
- **Jangan menjalankan layanan dengan `docker run` biasa.** Container semacam itu dihapus saat mesin dimulai ulang atau repositori dihentikan, beserta semua yang ditulisnya di luar volume. Layanan Compose yang dijalankan oleh `up()` dibuat lagi pada saat mulai berikutnya.
- **Restart policy aman dipakai.** Kebijakan itu dikelola secara otomatis, dan kontainer yang berhenti dipulihkan.
- **Pengaturan berbahaya ditolak.** `privileged: true`, `pid: host`, `ipc: host`, dan bind mount host ke path sistem akan gagal, baik di compose maupun di Docker API.

Di dalam setiap kontainer, `SERVICE_IP` berisi alamatnya sendiri dan `REDIACC_NETWORK_ID` berisi pengenal lingkungan repositori.

## Deployment

| Perintah | Pengaruh |
|---------|--------|
| `rdc repo up` | Memasang volume jika perlu, lalu menjalankan `up()` |
| `rdc repo down` | Menjalankan `down()`; `--unmount` juga menghentikan Docker aplikasi dan mengunci volume |
| `rdc repo fork` | Membuat salinan terisolasi dengan GUID dan lingkungan sendiri, siap dalam hitungan detik berapa pun ukurannya karena berbagi data yang tidak berubah dengan aslinya |
| `rdc repo promote <fork>` | Mengganti data asli dengan data fork, dengan identitas yang tetap; data lama tersimpan sebagai fork cadangan, dan `promote` pada fork itu mengembalikannya |

Setelah deployment, `repo up` dan `repo fork --up` mencetak pola URL untuk setiap layanan berlabel `rediacc.service_port`. Rute aktif beberapa detik kemudian. Peringatan "Proxy is not running" di lingkungan pengembangan hanya bersifat informasi.

Mem-promote fork yang sudah diuji adalah jalur upgrade yang aman: fork, upgrade fork tersebut, verifikasi, lalu promote.

## Kesalahan umum

| Kesalahan | Sebagai gantinya |
|---------|---------|
| `docker compose` di Rediaccfile | `renet compose` |
| `privileged: true` | Tidak diperlukan. Layanan meminta capability satu per satu dengan [label atau `cap_add`](/id/docs/services-privileges#capability-labels) |
| IP mentah dalam konfigurasi tersimpan | Nama layanan, yang di-resolve dengan benar di setiap fork |
| `rdc term connect -c` untuk mengakali perintah yang gagal | Laporkan kegagalan dengan `rdc feedback report` |
| Sisa-sisa setelah penghapusan cara lama | `rdc machine prune <machine>` |

## Terkait

- [Aturan Jaringan](/id/docs/rules-of-rediacc-networking) untuk alamat, rute, dan penyimpanan
- [Aturan Migrasi Langsung](/id/docs/rules-of-rediacc-criu) untuk checkpoint dan pemulihan
- [Aturan Keamanan](/id/docs/rules-of-rediacc-security) untuk enkripsi, sandbox, dan kebijakan host
- [Layanan](/id/docs/services)
- [Panduan Migrasi](/id/docs/migration)
