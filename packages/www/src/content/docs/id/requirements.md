---
title: Persyaratan
description: Platform workstation dan server yang didukung untuk menjalankan Rediacc.
category: Guides
tags:
  - getting-started
subcategory: setup
order: 0
language: id
sourceHash: "cee47c05d74450cd"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Persyaratan

Ada dua jenis mesin yang terlibat: workstation yang menjalankan CLI `rdc`, dan satu atau beberapa server yang menampung repositori. Workstation mengendalikan server lewat SSH, sehingga persyaratan di masing-masing sisi berbeda.

## Workstation

| Platform | Minimum |
|----------|---------|
| macOS | 12 (Monterey), Intel atau Apple Silicon |
| Linux x86_64 | glibc 2.31 atau lebih baru (Ubuntu 20.04, Debian 11, Fedora 34 atau lebih baru) |
| Windows | 10, lewat penginstal PowerShell |

Workstation juga memerlukan pasangan kunci SSH dan akses jaringan ke port SSH setiap server (22 secara default). CLI juga dapat diinstal di Alpine 3.19+ dan Arch Linux, tetapi keduanya tidak dapat dipakai sebagai server. Lihat [Instalasi](/id/docs/installation).

## Server

Server menjalankan agen Rediacc sebagai root. Agen menjaga setiap repositori tetap terenkripsi dan memberi masing-masing daemon Docker terisolasi sendiri. Untuk mengetahui alat mana berjalan di mana, lihat [CLI dan agen server](/id/docs/cli-and-server-agent).

### Sistem operasi yang didukung

Lima distribusi diuji pada setiap pull request dan hanya itu yang didukung. Semuanya berjalan di `x86_64`.

| OS | Versi | Kernel | Kontrol akses wajib |
|----|---------|--------|--------------------------|
| Ubuntu | 24.04 LTS (disarankan) | 6.8 | AppArmor |
| Debian | 13 | 6.12 | AppArmor tersedia |
| Fedora | 43 | 6.12 | SELinux enforcing |
| openSUSE Leap | 16.0 | 6.4+ | AppArmor |
| Oracle Linux | 10, dengan UEK | UEK | SELinux enforcing |

Distribusi systemd lain dengan Docker mungkin berfungsi, tetapi upgrade bisa membuatnya berhenti berfungsi tanpa pemberitahuan.

Penyimpanan terenkripsi Rediacc memerlukan modul penyimpanan kernel yang tidak disertakan dalam kernel bawaan RHEL 10, sehingga Rocky Linux 10, AlmaLinux 10, dan RHEL 10 tidak dapat menjadi server. Oracle Linux 10 bisa, karena Unbreakable Enterprise Kernel (UEK) miliknya menyertakan modul tersebut.

### Oracle Linux 10: aktifkan Landlock

Landlock sudah tertanam di UEK tetapi tidak ada di daftar boot default, padahal shell repositori dan transfer memerlukannya. Tambahkan, lalu reboot:

```bash
sudo grubby --update-kernel=ALL --args="lsm=$(cat /sys/kernel/security/lsm),landlock"
```

### Kebijakan keamanan

Penyiapan tidak memasang kebijakan SELinux atau profil AppArmor khusus. Kontainer repositori berjalan di bawah kebijakan kontainer default milik host di setiap OS yang didukung. Sebuah layanan keluar dari profil AppArmor hanya jika file compose-nya mencantumkan `security_opt: [apparmor=unconfined]`. Host yang memerlukan pembatasan kontainer lebih ketat harus mengonfigurasinya sebelum deployment. Untuk penolakan saat penyiapan, lihat [Aturan Rediacc](/id/docs/rules-of-rediacc) dan [Pemecahan masalah](/id/docs/troubleshooting).

### Akun dan sumber daya

- Pengguna dengan hak `sudo`, sebaiknya tanpa kata sandi
- Kunci publik workstation di `~/.ssh/authorized_keys`
- Minimal 20 GB disk kosong, lebih banyak untuk beban kerja yang lebih besar
- Akses internet untuk menarik image Docker, atau registry privat

### Diinstal oleh penyiapan

`rdc machine setup` menginstal Docker, containerd, alat enkripsi disk, dan agen Rediacc. Tidak satu pun perlu diinstal secara manual. Dengan `--offline`, Docker dan alatnya harus sudah tersedia.

**Lebih dari satu mesin.** Satu server sudah cukup untuk memulai. Untuk berkembang lebih jauh ada hingga empat langkah, masing-masing opsional:

1. **Satu server.** `rdc machine setup` membuat datastore lokal di disk server itu sendiri. Lihat [Datastore](/id/docs/setup-datastore).
2. **Beberapa server.** `rdc repo push <repo> --to <machine>` menyalin repositori ke server lain, dan `rdc repo migrate <repo> --to <machine>` memindahkannya ke sana dengan jeda singkat saja. Lihat [Penyalinan Antarmesin](/id/docs/backup-restore-machine-copy) dan [Memigrasikan repositori](/id/docs/repositories-migrate).
3. **Penyimpanan bersama.** Datastore di klaster Ceph eksternal menyebarkan datanya ke banyak disk dan mesin. Satu mesin memegangnya pada satu waktu, dan `rdc datastore attach <datastore> --to <machine>` memindahkannya ke mesin lain, sehingga penyimpanan mesin yang gagal dapat diambil alih (`--force` melakukan fencing terhadap pemegang yang tidak melepaskannya dengan bersih). Lihat [Memakai Ceph untuk penyimpanan bersama](/id/docs/setup-datastore#use-ceph-for-shared-storage).
4. **Klaster.** `rdc cluster create` membangun klaster Kubernetes (k3s). Jika volumenya ada di Ceph, `rdc cluster fork` dan `rdc cluster migrate` menyalin atau memindahkan seluruh klaster yang sedang berjalan ke mesin lain pada penyimpanan Ceph yang sama. Lihat [Kubernetes](/id/docs/kubernetes) dan [Klaster Kubernetes](/id/docs/kubernetes-clusters).

Setiap node klaster dihitung sebagai satu mesin. Lihat [Mesin dan Klaster](/id/docs/subscription-licensing-slots#clusters).

## Mesin virtual lokal

Menguji deployment secara lokal dengan `rdc ops` memerlukan KVM di Linux atau QEMU di macOS. Lihat [VM Eksperimental](/id/docs/experimental-vms).

## Terkait

- [Instalasi](/id/docs/installation)
- [Penyiapan Mesin](/id/docs/setup)
- [Mulai Cepat](/id/docs/quick-start)
- [Batas & Kuota](/id/docs/limits) dan [Langganan & Lisensi](/id/docs/subscription-licensing) untuk batas mesin per paket
