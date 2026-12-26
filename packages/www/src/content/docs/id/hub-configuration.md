---
title: "Konfigurasi Hub"
description: "Konfigurasikan lingkungan Hub dengan label: rute, templat kontainer, Docker per pengguna, batas, hook, checkpoint, dan mode sementara."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: id
sourceHash: "9f048aa92252b14f"
---

# Konfigurasi Hub

Semua perilaku Hub diatur dengan label pada layanan Hub. Rahasia ditempatkan di `hub/.env`, jangan pernah di label. Untuk instalasi, lihat [Hub](/id/docs/hub).

## Rute

`rediacc.hub.route.<prefix>=<port>` memetakan `<prefix>.<domain>` ke sebuah port pada kontainer pengguna.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Setiap prefiks juga memerlukan router Traefik yang mengarah ke port Hub.

## Templat kontainer

| Label | Arti | Default |
|---|---|---|
| `rediacc.hub.image` | Image kontainer | Flag `--container-image` |
| `rediacc.hub.command` | Perintah awal, kompatibel dengan `bash -c` | tidak ada |
| `rediacc.hub.user` | Pengguna kontainer, disarankan bukan root | `vscode` |
| `rediacc.hub.workspace` | Titik mount ruang kerja | `/workspace` |
| `rediacc.hub.shm_size` | Memori bersama dalam byte | 1 GB |
| `rediacc.hub.docker` | `per-user` memberi setiap pengguna daemon Docker khusus | tidak ada |

Perintah dapat memakai `__SERVICE_IP__` (atau `${SERVICE_IP}`) untuk alamat kontainer itu sendiri. Bentuk `__` mencegah compose mengekspansinya terlalu dini.

## Docker per pengguna

Dengan `rediacc.hub.docker=per-user`, setiap pengguna mendapat `dockerd` khusus, tersedia sebagai `/var/run/docker.sock` di kontainernya. Pengguna menjalankan `docker build` dan `docker run` tanpa kontainer privileged atau Docker-in-Docker, dan tidak dapat melihat kontainer atau image pengguna lain. Data-root bertahan antarsesi, sehingga image dalam cache tetap ada setelah kontainer yang tidak aktif di-checkpoint.

## Batas

| Label | Contoh | Berlaku untuk |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 core) | Kontainer dan daemon pengguna |
| `rediacc.hub.limits.memory` | `8G` | Kontainer dan daemon pengguna |

## Beberapa templat

Pengguna memilih templat saat masuk dengan `https://code.example.com/_hub/login?template=python`. Jika templat diganti saat masuk berikutnya, kontainer dibangun ulang. Templat didefinisikan dengan `rediacc.hub.templates.<name>.<field>`, dengan field `image`, `command`, dan `user`. `rediacc.hub.template` menyebutkan templat default.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Label datar `rediacc.hub.image` dan `rediacc.hub.command` mendefinisikan templat default implisit.

## Hook siklus hidup

Hook berjalan di kontainer sebagai pengguna kontainer.

| Label | Dijalankan |
|---|---|
| `rediacc.hub.hook.on_create` | Setelah kontainer pertama kali dibuat |
| `rediacc.hub.hook.checkpoint.pre_dump` | Sebelum checkpoint, untuk menghentikan proses yang tidak dapat di-checkpoint (server X, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Setelah pemulihan, untuk memulai ulang proses tersebut |

## Checkpoint dan batas waktu tidak aktif

Jalankan Hub dengan `--checkpoint` dan `--idle-timeout` yang bukan nol. Setelah itu, kontainer yang tidak aktif di-checkpoint dan daemon pengguna berhenti. Saat pengguna masuk lagi, file yang terbuka, proses, dan sesi terminal dipulihkan dalam hitungan detik. Setelah tiga kegagalan checkpoint berturut-turut untuk seorang pengguna, Hub menghentikan dan membuat ulang kontainer pengguna itu sebagai gantinya. `--idle-timeout=0` membiarkan kontainer berjalan tanpa batas waktu.

## Mode sementara

`rediacc.hub.mode=ephemeral` memberi lingkungan bersih setiap kali pengguna masuk, untuk demo, pelatihan, atau CI. Ruang kerja disimpan di RAM dan kontainer dihapus saat dihentikan. Nilai default-nya, `persistent`, mempertahankan ruang kerja.

## Terkait

- [Hub](/id/docs/hub)
- [Hub OAuth](/id/docs/hub-oauth)
- [Operasional Hub](/id/docs/hub-operations)
