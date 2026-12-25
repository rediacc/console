---
title: "GPU"
description: "Beri repositori akses ke GPU melalui izin perangkat CDI: tampilkan GPU di mesin, beri dan cabut perangkat, pesan satu kartu secara eksklusif, dan jalankan di WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: id
sourceHash: "caa11265c095095e"
---

# GPU

Repositori hanya dapat menjangkau GPU melalui **izin perangkat** (device grant). Mesin menerbitkan GPU-nya sebagai perangkat bernama, dan operator memberi repositori nama-nama yang boleh dipakainya. Repositori tanpa izin tidak mendapat GPU, dan sebuah [fork](/id/docs/repositories) dimulai tanpa izin meskipun induknya memilikinya.

Nama perangkat mengikuti Container Device Interface (CDI) yang dipakai Docker 25 dan yang lebih baru, dalam bentuk `<vendor>/<class>=<device>`, misalnya `nvidia.com/gpu=all`.

## Cara kerja izin

Setiap repositori menjalankan daemon Docker-nya sendiri, yang menolak semua cara memasang perangkat keras ke kontainer, sehingga flag pada `docker run` tidak dapat menjangkau GPU. Izin perangkat adalah satu-satunya jalan.

- Satu izin menyebut tepat satu perangkat: `nvidia.com/gpu=all` mengizinkan nama itu, bukan `nvidia.com/gpu=0`.
- Izin berlaku pada permintaan Docker berikutnya, tanpa restart daemon.
- Nama yang salah ketik ditolak saat izin ditulis.
- Fork dan salinan memerlukan izinnya sendiri.

## Menyiapkan mesin

`rdc machine setup <machine>` mendeteksi GPU di mesin. Jika ada GPU NVIDIA, setup juga menginstal NVIDIA Container Toolkit dan menerbitkan perangkatnya, serta memperbaruinya pada setiap setup agar mengikuti perubahan driver.

Nama perangkat:

- NVIDIA: `nvidia.com/gpu=all` dan satu nama per kartu.
- Render node apa pun, tanpa perangkat lunak vendor di host: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` per kartu, atau `all`. Komputasi AMD memerlukan pustaka ROCm di dalam image kontainer.

## Menampilkan, memberi, dan mencabut izin

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` menampilkan setiap GPU dengan nama, versi driver, memori, dan platformnya (native atau WSL), setiap nama perangkat yang dapat diberikan, serta repositori yang memegang masing-masing. Tambahkan `-o json` untuk inventaris lengkap. `grant` maupun `revoke` dapat diulang dengan nilai `--device` yang berbeda.

Setelah izin diberikan, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` berfungsi di repositori tersebut. Tanpa izin, perintah ditolak dan pesannya menyebut izin yang belum ada. Perangkat yang dicabut tetap dipegang kontainer yang sudah memakainya sampai kontainer itu di-restart.

## Izin eksklusif

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Izin eksklusif memesan satu perangkat untuk satu repositori: izin ini ditolak jika repositori lain memegang nama tersebut, dan izin berikutnya untuk nama itu ditolak selama izin eksklusif berlaku. Ini adalah pemesanan, bukan penjadwal, sehingga kontainer di dalam repositori yang diberi izin tetap berbagi kartu itu.

## Alat host di Rediaccfile

Alat host seperti `nvidia-smi` yang dipanggil dari `up()` atau `down()` memakai izin yang sama. Tanpa izin, alat itu gagal karena perangkat tidak ada dan journal menyebut perintah pemberian izinnya. Alat yang memerlukan lebih dari sekadar perangkat membutuhkan izin path, lihat [Hak istimewa](/id/docs/services-privileges).

## Penulisan yang tetap ditolak

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, perangkat mentah `/dev/dri` atau `/dev/kfd`, bind di bawah `/dev`, dan aturan cgroup perangkat semuanya ditolak, baik ada izin maupun tidak. Gunakan nama CDI (`--device nvidia.com/gpu=all`, atau `devices:` di compose, atau `rediacc.io/dri=renderD128`). `group_add` dengan `video` atau `render` diterima tetapi tidak memberi izin apa pun.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Di WSL2, driver Windows yang menyediakan GPU. Mesin melaporkan platformnya sebagai `wsl`, dan setup menerbitkan perangkat NVIDIA dalam bentuk WSL. Pembaruan driver di Windows diterapkan saat `rdc machine setup` dijalankan berikutnya. Pemberian, penampilan, dan pencabutan izin berfungsi seperti di mesin native.

## Terkait

- [Hak istimewa dan capability](/id/docs/services-privileges)
- [Layanan](/id/docs/services)
- [Repositori](/id/docs/repositories)
