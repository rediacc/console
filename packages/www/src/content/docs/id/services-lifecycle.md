---
title: "Siklus hidup Rediaccfile"
description: "Pemeriksaan kesehatan, kelas perbaikan, batas waktu, dan urutan penghentian untuk fungsi Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: id
sourceHash: "34c86df1d8a0ed66"
---

# Siklus hidup Rediaccfile

Selain `up()` dan `down()`, sebuah Rediaccfile dapat melaporkan kesehatan repositori dan memperbaikinya. Setiap fungsi memiliki batas waktu, dan `down()` selalu mendapat kesempatan untuk selesai sebelum kontainer dihentikan. Dasar-dasarnya ada di [Layanan](/id/docs/services).

## Kesehatan

`health()` melaporkan keadaan repositori sendiri lewat kode keluarnya: `0` ok, `1` peringatan, `2` kesalahan, `75` masih dalam pemanasan (dihitung sebagai peringatan). Fungsi ini dijalankan pada `rdc repo health`, `rdc machine health`, dan pada gerbang kesehatan saat deployment.

- `health()` dari setiap Rediaccfile dijalankan dan tingkat terburuk yang dihitung.
- Repositori yang tidak memiliki Rediaccfile dengan `health()` dilaporkan tanpa pemeriksaan, tidak pernah sebagai sehat.
- Jika batas waktu terlampaui, `rdc repo health` dan `rdc machine health` menganggapnya kesalahan. Gerbang kesehatan saat deployment menganggapnya masih dalam pemanasan dan mencoba lagi.

## Perbaikan

`repair()` dijalankan pada `rdc repo repair`, dan pada `rdc machine repair` untuk repositori yang `health()`-nya tidak ok. Fungsi ini hanya berjalan jika `health()` di filenya sendiri tidak ok, dan `health()` dijalankan lagi sesudahnya. `repair()` yang gagal atau melampaui batas waktu adalah kesalahan. Repositori yang masih dalam pemanasan sebaiknya dibiarkan.

`repair()` menerima `REDIACC_HEALTH_LEVEL` (`warning` atau `error`) dan `REDIACC_HEALTH_OUTPUT` (bagian akhir keluaran `health()`). Sebuah baris komentar menyatakan seberapa aman fungsi itu:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Kelas | Siapa yang menjalankannya |
|---|---|
| `auto-safe` | `rdc machine repair` dan `rdc repo repair` menjalankannya sendiri |
| `auto-with-backup` | Hanya berjalan dengan `--with-backup`, setelah snapshot berhasil |
| `operator-only` | Tidak pernah berjalan sendiri. `rdc repo repair` bertanya dulu atau menerima `--yes`, dan `rdc machine repair` tidak pernah menjalankannya |

`repair()` tanpa deklarasi dianggap `operator-only`. `window=only` hanya mengizinkan proses dalam jendela pemeliharaan mesin (lihat [Pemantauan](/id/docs/monitoring#repair)) kecuali `--window-override` diberikan. Jika beberapa baris menyatakan kelas, yang paling ketat yang berlaku.

## Batas waktu

`up()` dan `down()` masing-masing mendapat 10 menit. Rediaccfile dapat menaikkan batas dengan baris komentar:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Kunci | Default | Maksimum |
|---|---|---|
| `up` | 10 menit | 60 menit |
| `down` | 10 menit | 15 menit |
| `backup` | 30 detik | 300 detik |
| `health` | 30 detik | 300 detik |
| `repair` | 5 menit | 30 menit |

Sebuah direktif hanya menaikkan batas dan dipangkas ke nilai maksimumnya, sehingga repositori tidak dapat memperpendek batas `down()` hingga fungsi itu dimatikan paksa. Kunci yang tidak dikenal diabaikan dengan peringatan. Saat batas waktu terlampaui, fungsi diminta berhenti, lalu dimatikan 10 detik kemudian.

## Urutan penghentian

Kontainer sebuah repositori tidak berhenti sampai `down()`-nya selesai. Ini mencakup `rdc repo down --unmount`, `machine converge`, restart layanan Docker repositori, dan shutdown host, dan `down()` dijalankan satu kali per penghentian.

- Jika `down()` melampaui batas waktu pada jalur yang memerlukannya lebih dulu, seperti `repo down --unmount`, kontainer tetap berjalan. Dengan `--force`, penghentian tetap dilanjutkan.
- Jika `down()` melampaui batas waktu saat shutdown host atau restart layanan, fungsi itu dimatikan dan penghentian diteruskan.
- Jika daemon Docker atau host crash, atau listrik padam, `down()` tidak dijalankan.

## Terkait

- [Layanan](/id/docs/services)
- [Autostart & Pemulihan](/id/docs/autostart-recovery)
- [Pemantauan](/id/docs/monitoring)
