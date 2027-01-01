---
title: "Alat"
description: "Sinkronkan file, buka terminal, buat tunnel port, dan hubungkan VS Code ke mesin dan repositori lewat SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: id
sourceHash: "968cd9b127ce6f47"
---

# Alat

Perintah-perintah ini mencakup pekerjaan sehari-hari pada mesin dan repositori: `repo sync` memindahkan file, `term` membuka shell, `repo logs` dan `repo exec` menjangkau kontainer, dan `vscode` membuka editor. Semuanya berjalan lewat SSH. Pembaruan mandiri CLI dibahas di [Instalasi](/id/docs/installation).

## Menyinkronkan file

`repo sync` memakai rsync lewat SSH. Path jarak jauh bersifat relatif terhadap mount repositori.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` menerima beberapa path saat mengunggah. `--remote` dan `--remote-file` tidak dapat dipakai bersamaan, dan `--remote-file` menerima tepat satu file lokal.

| Opsi | Keterangan |
|--------|-------------|
| `--dry-run` | Pratinjau perubahan tanpa mentransfer |
| `--mirror` | Hapus file berlebih di tujuan; hanya untuk sumber berupa direktori |
| `--verify` | Verifikasi checksum setelah transfer |
| `--exclude <patterns...>` | Lewati path yang cocok |

## Membuka terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Nama mesin membuka shell di server. Nama repositori membuka shell di dalam sandbox repositori, dengan `DOCKER_HOST` disetel ke daemon milik repositori itu, sehingga `docker ps` hanya menampilkan kontainernya. `-c` menjalankan satu perintah lalu keluar.

## Menjangkau kontainer

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Pada kedua perintah, tentukan kontainer dengan `-c`. `repo logs` juga menerima `--lines <n>` dan `--timestamps`. `repo exec` menerima `-i` agar stdin tetap terbuka, yang diperlukan shell, dan `-u <user>`.

Keadaan kontainer di seluruh mesin diperoleh dari `rdc machine status server-1 --containers`.

## Meneruskan port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Tunnel membuka port lokal yang menjangkau kontainer. Tanpa `--port`, perintah mendeteksi port jika hanya ada satu kontainer yang berjalan.

## Memakai VS Code

Instal ekstensi [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), lalu:

```bash
rdc vscode connect my-app
```

Perintah ini mencari VS Code, menulis konfigurasi SSH, dan membuka jendela Remote SSH di path repositori. Perintah terkait:

`rdc vscode list` menampilkan koneksi yang dibuatnya, `rdc vscode cleanup --all` menghapus semuanya dan `-c <name>` menghapus satu koneksi, sedangkan `rdc vscode check` memverifikasi VS Code serta ekstensinya.

### VS Code di browser

Tanpa VS Code lokal, sajikan editor dari dalam sandbox repositori dan buka di browser apa pun:

```bash
rdc vscode connect my-app --browser
```

Server editor diinstal di mesin satu kali dan berjalan di dalam sandbox, sehingga pohon file dan terminal melihat persis apa yang dilihat repositori. Browser dibuka lewat tunnel SSH dan URL per sesi. Server tetap berjalan setelah tunnel ditutup, sehingga penyambungan ulang memakainya kembali. Kelola dengan `rdc vscode serve status my-app` dan `rdc vscode serve stop my-app`.

| Opsi | Keterangan |
|--------|-------------|
| `--no-open` | Cetak URL alih-alih membuka browser |
| `--url-only` | Cetak satu baris URL untuk skrip dan pertahankan tunnel |
| `--server-provider <id>` | `openvscode` (default) atau `code-server` |
| `--server-archive <file>` | Instal dari tarball yang sudah ada di mesin, tanpa internet |

## Terkait

- [Repositori](/id/docs/repositories)
- [CLI dan agen server](/id/docs/cli-and-server-agent)
- [Contekan CLI RDC](/id/docs/rdc-cheat-sheet)
- [Pemecahan Masalah](/id/docs/troubleshooting)
