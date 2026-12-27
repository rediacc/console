---
title: "Memigrasikan File Compose"
description: "Sesuaikan docker-compose.yml untuk repositori Rediacc: jaringan host, nama layanan, dan binding otomatis."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: id
sourceHash: "c83e1490d45712ec"
---

# Memigrasikan File Compose

Setiap repositori menjalankan daemon Docker sendiri, dan setiap layanannya mendapat alamat sendiri. File compose yang ditulis untuk Docker biasa perlu beberapa penghapusan sebelum dapat berjalan di bawah `renet compose`, perintah agen Rediacc yang menjalankan layanan. Tidak ada yang perlu ditambahkan.

`rdc repo import-check` menampilkan perubahan yang diperlukan sebuah file compose, diperiksa terhadap aturan yang diterapkan repositori. Lihat [Periksa aplikasinya lebih dulu](/id/docs/migration#check-the-app-first).

## Sebelum dan sesudah

File Docker biasa:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

File repositori:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Yang berubah

1. **Hapus pemetaan `ports:`.** Jaringan host mengabaikannya. Untuk membuka layanan melalui HTTP, tambahkan label `rediacc.service_port`. Penerusan TCP dan UDP memakai `rediacc.tcp_ports` dan `rediacc.udp_ports`.
2. **Hapus `network_mode`.** `renet compose` menetapkan jaringan host pada setiap layanan.
3. **Pertahankan kebijakan restart.** Kebijakan ini ditangani otomatis, dan kontainer yang berhenti dipulihkan oleh watchdog.
4. **Hubungkan dengan nama layanan.** Setiap nama layanan diterjemahkan ke alamat yang benar di dalam repositori, misalnya `postgres` atau `redis`. IP mentah dalam string koneksi, terutama yang disimpan di database atau file konfigurasi, merusak isolasi fork. Nama diterjemahkan dengan benar di setiap fork.
5. **Biarkan binding apa adanya.** Layanan boleh mendengarkan di `0.0.0.0` atau `localhost` dan tetap mendapat alamatnya sendiri. Konflik port antarrepositori tidak mungkin terjadi.

Alamat sebuah layanan juga tersedia sebagai `{SERVICE}_IP`: nama layanan dalam huruf besar, tanda hubung diganti garis bawah. Layanan `listmonk-app` menjadi `LISTMONK_APP_IP`. Binding secara eksplisit ke alamat itu bersifat opsional.

## Pengaturan yang diblokir

`privileged: true`, `pid: host`, `ipc: host`, dan bind mount host ke jalur sistem ditolak. Jangan menetapkan label yang disuntikkan `renet compose`, seperti `rediacc.service_ip`. Label yang perlu ditetapkan secara manual tercantum di [Label Perutean](/id/docs/networking-labels).

## Memeriksa hasilnya

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Jika sebuah layanan bermasalah, pastikan layanan itu dijalankan melalui `renet compose`, bukan `docker compose`.

## Terkait

- [Panduan Migrasi](/id/docs/migration)
- [Jaringan layanan](/id/docs/services-networking) untuk pemberian alamat
- [Jaringan](/id/docs/networking) untuk rute dan domain
- [Aturan Rediacc](/id/docs/rules-of-rediacc)
