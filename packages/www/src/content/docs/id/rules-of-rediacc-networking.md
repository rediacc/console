---
title: "Aturan Jaringan"
description: "Alamat layanan, nama layanan, rute, penerusan port, dan penyimpanan di dalam repositori Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: id
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Aturan Jaringan

Setiap repositori memiliki daemon Docker sendiri dan rentang alamat privat sendiri, dan setiap layanan mendapat satu alamat dari rentang itu. Aturan ini menjelaskan cara layanan saling menemukan, cara lalu lintas mencapainya dari luar, dan tempat datanya berada.

## Alamat dan isolasi

- **Satu alamat per layanan.** Layanan melakukan bind ke `0.0.0.0` atau `localhost`, dan masing-masing tetap mendapat alamatnya sendiri. Bind ke `${SERVICE_IP}` masih berfungsi tetapi tidak wajib.
- **Pemeriksaan kesehatan** boleh memakai `localhost` atau `${SERVICE_IP}`.
- **Konflik port antarrepositori tidak mungkin terjadi.**
- **Repositori tidak dapat saling menjangkau.** Koneksi ke alamat di luar rentang milik repositori diblokir. Fork juga ditangani: koneksinya ke alamat induk tiba di layanan milik fork sendiri, sehingga fork membaca salinan datanya sendiri dan tidak pernah data induk.
- **`docker run` biasa tidak punya jaringan.** Daemon repositori menonaktifkan jaringan bridge, sehingga kontainer yang dijalankan manual tidak memiliki akses jaringan. Gunakan `renet compose`, atau berikan `--network host` ke kontainer sekali pakai.

## Nama layanan

Layanan saling terhubung dengan nama layanan compose, seperti `db` atau `redis`. Setiap nama diterjemahkan ke alamat yang benar di dalam repositori. Nama DNS milik Docker tidak berfungsi pada jaringan host.

Jangan menyimpan `${DB_IP}` atau alamat mentah di file atau database. Fork mengalihkan alamat induknya, tetapi hanya untuk satu generasi: fork dari sebuah fork masih menyimpan alamat yang tidak menuju ke mana pun. Nama selalu diterjemahkan dengan benar.

## Rute

Nama layanan compose adalah bagian pertama URL rute.

| Repositori | URL |
|------------|-----|
| Asli | `https://{service}.{repo}.{machine}.{baseDomain}` |
| Fork | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

Dengan token Cloudflare, fork memakai sertifikat wildcard induk dan tidak memerlukan yang baru. Tanpa token, setiap alamat fork mendapat [sertifikatnya sendiri](/id/docs/networking-tls). Domain kustom memakai label Traefik dan merupakan milik repositori asli, sehingga tidak cocok untuk fork. Penyiapan domain dan TLS ada di [Penyiapan Lalu Lintas Publik](/id/docs/setup-infrastructure).

Teruskan port non-HTTP dengan label:

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## Penyimpanan

- Semua yang disimpan Docker, termasuk image, named volume, dan lapisan kontainer, berada di dalam repositori terenkripsi. Semuanya dicadangkan dan di-fork bersama repositori.
- Bind mount di bawah `${REDIACC_WORKING_DIR}` disarankan agar jelas. Named volume juga aman.

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- Snapshot merekam seluruh repositori, termasuk data yang di-bind mount.
- Datastore adalah pool berukuran tetap. `rdc machine status <machine> --system` menampilkan ruang kosong. Untuk memperbesarnya, lihat [Memperbesar datastore](/id/docs/setup-datastore#grow-a-datastore).

## Terkait

- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Jaringan](/id/docs/networking)
- [Layanan](/id/docs/services)
