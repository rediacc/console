---
title: "Hub"
description: "Beri setiap pengguna lingkungan kontainer terisolasi dan terautentikasi dengan daemon Docker sendiri, dijalankan saat diperlukan dan dihapus saat idle, sementara ruang kerjanya tetap ada."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: id
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub menyediakan lingkungan berbasis kontainer per pengguna di balik proses masuk OAuth2. Pengguna membuka satu URL, melakukan autentikasi dengan penyedia OAuth2 apa pun, lalu masuk ke kontainer pribadinya. Kontainer dijalankan saat diperlukan, setiap pengguna mendapat daemon Docker yang terisolasi, dan kontainer yang idle dihapus sementara ruang kerjanya tetap ada.

Hub dikonfigurasi sepenuhnya melalui label pada satu layanan di `docker-compose.yml` sebuah repositori. Hub berjalan sebagai layanan di host, diinstal di mesin dengan `sudo renet hub install`, sebuah perintah agen Rediacc di mesin.

## Cara kerjanya

1. Pengguna membuka `code.example.com`, atau awalan lain yang dikonfigurasi.
2. Tanpa cookie sesi, Hub mengalihkan ke penyedia OAuth2.
3. Setelah masuk, Hub mencari kontainer pengguna. Jika belum ada, Hub membuat daemon Docker khusus dan menjalankan kontainer.
4. Permintaan diteruskan (proxy) ke kontainer tersebut.
5. Setelah batas waktu idle, kontainer dihapus dan daemon pengguna dihentikan untuk membebaskan memori. Ruang kerja dan folder home tetap ada. Saat halaman dibuka lagi, kontainer baru dibuat. File di ruang kerja dan di folder home tetap ada. Program yang sedang berjalan, sesi terminal, dan apa pun yang dipasang di tempat lain dalam kontainer tidak ada lagi.

## Menyiapkan Hub

1. Tambahkan layanan Hub ke `docker-compose.yml` repositori. Label `rediacc.install_as=systemd` menjalankannya sebagai layanan host, yang diperlukan oleh daemon per pengguna:

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   Setiap rute memerlukan router Traefik sendiri yang mengarah ke port Hub, 7112.

2. Taruh pengaturan OAuth2 dan `HUB_DOMAIN` di `hub/.env` (lihat [Hub OAuth](/id/docs/hub-oauth)). Di file yang sama, isi juga `HUB_ALLOWED_GROUPS` dengan grup yang anggotanya boleh masuk, dipisahkan koma: tanpa itu, Hub menolak setiap upaya masuk.
3. Jalankan repositori satu kali dengan `rdc repo up`. Lalu instal layanan host di mesin, sebagai root. Jalankan perintah di folder file compose, karena perintah ini membaca pengaturan repositori dari sana:

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` membawa serta pengaturan yang sudah ada di shell, karena `sudo` saja membuangnya. Jika pengaturan yang wajib agar Hub dapat dimulai belum ada, perintah ini menyebutkan namanya dan tidak menulis apa pun. Jika semuanya ada, perintah ini juga memulai Hub.

## Perintah

| Perintah | Fungsi |
|---|---|
| `sudo renet hub install <compose-file>` | Membuat layanan host untuk layanan `install_as=systemd` |
| `sudo renet hub uninstall <compose-file>` | Menghapus layanan. Data-root pengguna tetap disimpan. |
| `sudo renet hub gc <workspace-dir>` | Menghapus data-root per pengguna yang terbengkalai (`--max-age`, `--dry-run`) |
| `sudo renet hub status` | Status semua kontainer dalam JSON |
| `sudo renet hub stop <username>` | Menghentikan kontainer satu pengguna |
| `sudo renet hub signout <username>` | Mengakhiri sesi masuk satu pengguna sekarang juga. `--all` sebagai pengganti nama pengguna mengakhiri semua sesi masuk. |

## Flag saat menjalankan

| Flag | Default | Arti |
|---|---|---|
| `--idle-timeout` | `30m` | Hapus kontainer yang idle lebih lama dari ini. Ruang kerja dan folder home-nya tetap ada. |
| `--max-containers` | `30` | Jumlah maksimum kontainer bersamaan |
| `--checkpoint` | off | Tidak berpengaruh di versi ini: kontainer yang idle dihapus, dan ruang kerjanya tetap ada |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | Image yang dipakai jika tidak ada label yang menetapkannya |
| `--port` | `7112` | Port yang didengarkan Hub |

## Terkait

- [Konfigurasi Hub](/id/docs/hub-configuration): templat, batas, hook, dan mode
- [Hub OAuth](/id/docs/hub-oauth): penyiapan penyedia
- [Operasional Hub](/id/docs/hub-operations): dasbor, log audit, dan pembersihan
- [Jaringan](/id/docs/networking)
- [Lingkungan Pengembangan](/id/docs/development-environments)
