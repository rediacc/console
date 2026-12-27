---
title: "Konfigurasi Hub"
description: "Konfigurasikan lingkungan Hub dengan label: rute, templat kontainer, Docker per pengguna, batas, hook, batas waktu tidak aktif, dan mode sementara."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: id
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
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

Dengan `rediacc.hub.docker=per-user`, setiap pengguna mendapat `dockerd` khusus, tersedia sebagai `/var/run/docker.sock` di kontainernya. Pengguna menjalankan `docker build` dan `docker run` tanpa kontainer privileged atau Docker-in-Docker, dan tidak dapat melihat kontainer atau image pengguna lain. Data-root bertahan antarsesi, sehingga image dalam cache masih ada setelah batas waktu tidak aktif.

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
| `rediacc.hub.hook.on_create` | Setelah kontainer dibuat, juga setelah batas waktu tidak aktif |
| `rediacc.hub.hook.checkpoint.pre_dump` | Tidak dipanggil di versi ini |
| `rediacc.hub.hook.checkpoint.post_restore` | Tidak dipanggil di versi ini |

## Batas waktu tidak aktif

Ketika kontainer tidak aktif lebih lama dari `--idle-timeout`, Hub menghapusnya dan menghentikan daemon pengguna. Ruang kerja dan folder home tetap ada, kecuali dalam mode sementara. Saat halaman dibuka lagi, kontainer baru dibuat. File di ruang kerja dan di folder home tetap ada. Program yang sedang berjalan, sesi terminal, dan apa pun yang dipasang di tempat lain dalam kontainer tidak ada lagi. `--idle-timeout=0` membiarkan kontainer berjalan tanpa batas waktu.

`--checkpoint` dan label `rediacc.hub.checkpoint` tidak berpengaruh di versi ini.

## Mode sementara

`rediacc.hub.mode=ephemeral` memberi lingkungan bersih pada setiap kontainer baru, untuk demo, pelatihan, atau CI. Ruang kerja disimpan di RAM, tidak ada folder home yang permanen, dan semua file hilang bersama kontainer. Nilai default-nya, `persistent`, mempertahankan ruang kerja dan folder home.

## Terkait

- [Hub](/id/docs/hub)
- [Hub OAuth](/id/docs/hub-oauth)
- [Operasional Hub](/id/docs/hub-operations)
