---
title: "Rahasia repositori"
description: "Masukkan kredensial ke kontainer saat deployment tanpa menuliskannya ke image repositori, dan jauhkan dari fork."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: id
sourceHash: "47d455188c6a13f1"
---

# Rahasia repositori

Rahasia per repositori adalah kredensial yang pada saat deployment dikirim ke kontainer tanpa ditulis ke image repositori terenkripsi. Rahasia disimpan terpisah dari data repositori, sehingga fork tidak pernah mewarisinya. Fork dimulai dengan daftar rahasia kosong dan tidak dapat bertindak sebagai identitas produksi terhadap layanan eksternal.

Rahasia hanya dapat ditulis, tidak dapat dibaca kembali. `get` mengembalikan digest SHA-256, tidak pernah nilainya, baik kepada manusia maupun agen. Jika nilainya terlupa, cari di pengelola kata sandi, lalu lakukan rotasi.

Untuk panduan langkah demi langkah tentang menetapkan, men-deploy, memverifikasi, dan merotasi, lihat [tutorial Mengelola Rahasia](/id/docs/tutorial-managing-secrets).

## Mengelola rahasia

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Tetapkan** kunci baru dengan `--current ""`.
2. **Timpa atau hapus** kunci yang sudah ada dengan menyertakan nilai sebelumnya di `--current`.
3. **Rotasi** tanpa mengetahui nilai sebelumnya dengan menyertakan `--rotate-secret` sebagai gantinya. Tindakan ini dicatat di audit sebagai rotasi. `--current` dan `--rotate-secret` tidak dapat dipakai bersamaan.

`--value -` membaca nilai dari stdin, sehingga nilainya tidak masuk ke riwayat shell.

## Mode pengiriman

| Mode | Pengiriman | Dipakai untuk |
|---|---|---|
| `env` | Diekspor sebagai `REDIACC_SECRET_<KEY>`, dirujuk di compose sebagai `${REDIACC_SECRET_<KEY>}` | String koneksi yang sudah dibaca aplikasi dari lingkungan |
| `file` | Ditulis ke file berbasis memori di host, dipasang melalui `secrets:` compose, dibaca di `/run/secrets/<name>` | Semua yang sensitif. Nilainya tidak muncul di `docker inspect` atau lingkungan proses |

File compose yang memakai keduanya:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Nama berhuruf kecil (`stripe_live_key`) adalah nama file di dalam kontainer. Bagian akhir berhuruf besar pada path host cocok dengan `--key` yang diberikan ke `secret set`. `renet compose` mengisi `${REDIACC_NETWORK_ID}`.

## Aturan isolasi

- Path `secrets:`, `configs:`, atau `env_file:` di compose yang menunjuk ke direktori rahasia repositori lain ditolak, juga dengan `--unsafe`.
- Sandbox Rediaccfile hanya dapat membaca rahasia repositorinya sendiri.
- `rdc repo fork` tidak menyalin rahasia. Jalankan `rdc repo secret set` pada fork untuk memberinya rahasia sendiri.

## Agen

`repo secret list` dan `repo secret get` tersedia bagi agen AI sebagai alat MCP dan hanya mengembalikan nama serta digest. `set` dan `unset` tetap ada di CLI, tempat agen menghadapi gerbang `--current` yang sama dengan manusia. Saat gerbang menolak, pesan kesalahan JSON memuat perintah di `errors[].next.options[].run`, yang diteruskan agen apa adanya kepada pengguna. Lihat [Keamanan & Pagar Pengaman Agen AI](/id/docs/ai-agents-safety).

## Terkait

- [Repositori](/id/docs/repositories)
- [Layanan](/id/docs/services)
- [Contekan CLI RDC](/id/docs/rdc-cheat-sheet#per-repo-secrets)
