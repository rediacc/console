---
title: "VM Eksperimental"
description: "Buat klaster VM lokal untuk pengembangan dan pengujian dengan rdc ops."
category: "Concepts"
tags:
  - operations
  - containers
subcategory: platform
order: 2
language: id
sourceHash: "5b77a05c88b42191"
---

# VM Eksperimental

`rdc ops` membuat klaster kecil mesin virtual di sebuah workstation. Tidak diperlukan penyedia cloud, dan infrastrukturnya sama dengan yang dipakai pengujian integrasi di CI. Penggunaan umumnya adalah mencoba platform secara terisolasi, men-debug konfigurasi repositori, dan menjalankan pengujian secara lokal.

## Dukungan platform

| Platform | Backend | Status |
|---|---|---|
| Linux x86_64 | KVM (libvirt) | Diuji di CI |
| macOS Intel | QEMU dengan HVF | Diuji di CI |
| Linux ARM64 | KVM (libvirt) | Didukung, tidak diuji di CI |
| macOS Apple Silicon | QEMU dengan HVF | Didukung, tidak diuji di CI |
| Windows | Hyper-V | Direncanakan |

VM KVM memakai jaringan bridge dan mendapat IP langsung pada `192.168.111.x`. Di macOS, QEMU memakai jaringan mode pengguna, dan SSH melewati port localhost yang diteruskan.

## Penyiapan

1. Instal prasyaratnya, atau ikuti langkah manual di bawah:

   ```bash
   rdc ops setup
   ```

   Secara manual, di Linux: `sudo apt install libvirt-daemon-system virtinst qemu-utils xorriso docker.io`, lalu `sudo systemctl enable --now libvirtd`. Di macOS: `brew install qemu cdrtools`.

2. Verifikasi. Perintah ini melaporkan lolos atau gagal untuk setiap prasyarat:

   ```bash
   rdc ops check
   ```

## Membuat dan memakai klaster

```bash
rdc ops up --basic                 # minimal cluster: bridge + 1 worker
rdc ops status                     # VM status
rdc ops ssh --vm-id 1              # shell on the bridge
rdc ops ssh --vm-id 1 -c hostname  # run one command
rdc ops down                       # destroy all VMs
```

`rdc ops up` lengkap membuat bridge (ID 1) dan dua worker (ID 11 dan 12). `--basic` hanya membuat bridge dan worker pertama.

## Opsi untuk `rdc ops up`

| Opsi | Efek |
|---|---|
| `--basic` | Bridge dan satu worker |
| `--lite` | Lewati penyediaan VM, hanya siapkan kunci SSH |
| `--force` | Buat ulang VM yang sudah ada |
| `--parallel` | Sediakan VM secara paralel |
| `--skip-orchestration` | Hanya VM, tanpa layanan Rediacc |
| `--backend <kvm\|qemu>` | Ganti backend yang terdeteksi |
| `--os <name>` | Image OS, default `ubuntu-24.04` |
| `--debug` | Keluaran terperinci |

## Ukuran VM

Bridge memiliki 1 CPU, RAM 1.024 MB, dan disk 8 GB. Worker secara default memakai 2 CPU, RAM 4.096 MB, dan 16 GB. Variabel berikut mengganti ukuran worker:

| Variabel | Default | Arti |
|---|---|---|
| `VM_CPU` | 2 | Inti CPU per worker |
| `VM_RAM` | 4096 | RAM dalam MB per worker |
| `VM_DSK` | 16 | Disk dalam GB per worker |
| `VM_NET_BASE` | `192.168.111` | Prefiks jaringan (hanya KVM) |
| `RENET_DATA_DIR` | Folder tersembunyi di direktori home | Lokasi disk VM dan konfigurasi |

## Pemecahan masalah

Tambahkan `--debug` ke perintah apa pun untuk keluaran terperinci.

- **KVM tidak tersedia:** pastikan `/dev/kvm` ada, aktifkan virtualisasi di firmware, dan muat `kvm_intel` atau `kvm_amd` dengan `modprobe`.
- **libvirtd tidak berjalan:** `sudo systemctl enable --now libvirtd`.
- **QEMU tidak ada di macOS:** `brew install qemu cdrtools`.
- **VM tidak mau menyala:** periksa ruang kosong di disk tempat disk VM berada (secara default disk direktori home), jalankan `rdc ops check`, lalu `rdc ops down` dan `rdc ops up --force`.

## Terkait

- [Persyaratan](/id/docs/requirements)
- [CLI dan agen server](/id/docs/cli-and-server-agent)
- [Klaster Kubernetes](/id/docs/kubernetes-clusters)
