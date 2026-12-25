---
title: "Jaringan layanan"
description: "Bagaimana layanan mendapat alamat IP sendiri, bagaimana kontainer saling menjangkau berdasarkan nama, dan bagaimana kebijakan restart berperilaku."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: id
sourceHash: "3cc17f5ccb1ce400"
---

# Jaringan layanan

Setiap repositori mendapat rentang alamat privatnya sendiri, dan setiap layanan mendapat alamatnya sendiri di dalamnya. Layanan di repositori berbeda dapat memakai port yang sama tanpa konflik, dan tidak dapat saling menjangkau. Untuk cara layanan diekspos lewat reverse proxy, lihat [Jaringan](/id/docs/networking).

## Peta layanan

`.rediacc.json` di direktori root repositori memetakan setiap nama layanan ke sebuah **slot**, dan setiap slot adalah satu alamat di rentang milik repositori:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

File ini tidak perlu ditulis manual. `rdc repo up` memindai setiap direktori yang memiliki Rediaccfile untuk mencari file compose (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml`, atau `compose.yaml`), menambahkan layanan baru ke slot kosong berikutnya, dan menyimpan hasilnya.

Satu repositori menampung hingga 61 layanan (slot 0 sampai 60). Sebuah slot mempertahankan alamatnya selama repositori ada, jadi jangan mengubah penetapan slot setelah deployment.

Setiap alamat diekspor ke Rediaccfile sebagai `{SERVICE}_IP`, dengan nama dalam huruf besar dan tanda hubung diubah menjadi garis bawah: `listmonk-app` menjadi `LISTMONK_APP_IP`.

## Memakai layanan di compose

`renet compose`, perintah yang dipakai Rediaccfile untuk menjalankan layanan, menetapkan jaringan host pada setiap layanan. Jangan menambahkan `network_mode: host` secara manual. Sebuah layanan boleh melakukan bind ke `0.0.0.0` atau `localhost` dan tetap memakai alamatnya sendiri. Untuk menyambung ke layanan lain, gunakan **nama layanannya**, yang diterjemahkan ke alamat yang benar, termasuk pada fork.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Jangan menaruh `${POSTGRES_IP}` ke dalam string koneksi yang disimpan di database atau file konfigurasi. Hal itu menanamkan IP mentah, merusak isolasi fork, dan gagal validasi.

Fork mendapat rute di bawah subdomain induknya, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Domain kustom tidak dipakai untuk fork.

## Kebijakan restart

`restart: always`, `unless-stopped`, dan `on-failure` aman dipertahankan di compose. Rediacc menggantinya dengan `restart: no` pada kontainer yang berjalan, sehingga restart milik Docker tidak dapat melanjutkan kontainer dari keadaan usang saat checkpoint dan pemulihan. Nilai asli disimpan di `.rediacc.json` di bawah `services.<name>.restart_policy`, dan watchdog tingkat mesin memulai ulang kontainer yang berhenti sesuai nilai itu.

- Watchdog menunggu 30 detik setelah penghentian agar tidak berebut dengan operator yang baru saja menjalankan `docker stop`.
- `on-failure` hanya memulai ulang setelah keluar dengan kode bukan nol. Penghentian bersih (kode keluar 0) bukan kegagalan dan kontainer tetap berhenti.
- Kontainer yang sengaja dihentikan untuk pencadangan dingin dimulai ulang sesudahnya, apa pun kebijakannya.
- `docker inspect` selalu menampilkan `no`. Kebijakan tersimpan di `.rediacc.json` adalah kebijakan yang sebenarnya berlaku.
- Kebijakan tersimpan yang sudah usang diperbaiki dengan menjalankan `rdc repo up` lagi, yang membuat ulang kontainer.

## Jaringan bridge dinonaktifkan

Daemon Docker sebuah repositori tidak memiliki jaringan bridge. `docker run <image>` biasa di shell repositori memang dapat dijalankan, tetapi kontainernya tidak memiliki DNS dan tidak punya akses keluar, karena akses seperti itu akan menembus isolasi antarrepositori. Gunakan `renet compose` untuk layanan. Untuk debugging sementara, berikan `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Terkait

- [Layanan](/id/docs/services)
- [Jaringan](/id/docs/networking)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
