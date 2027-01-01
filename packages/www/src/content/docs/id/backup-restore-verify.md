---
title: "Verifikasi dan Perbaikan Cadangan"
description: "Periksa bahwa snapshot dapat dipulihkan, buktikan bahwa kunci disknya benar, perbaiki chunk yang rusak, selamatkan yang tersisa, dan baca peringatan kegagalan."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: id
sourceHash: "c85e91efbd4a61a6"
---

# Verifikasi dan Perbaikan Cadangan

Snapshot yang sudah terunggah belum tentu snapshot yang dapat dipulihkan. Setiap snapshot membawa status verifikasi, dan pemeriksaan di bawah ini mengubahnya.

| Status | Ditetapkan oleh | Membuktikan |
|-------|--------|--------|
| `unverified` | Setiap snapshot baru | Belum ada apa pun |
| `verified` | Pemeriksaan acak setelah proses, `--deep`, atau pemeriksaan `--store` yang bersih | Anchor atau chunk yang tersimpan cocok dengan hash-nya |
| `proven` | `rdc backup check` atau `--restore-test` | Kunci disk membuka konten asli |
| `failed` | Pemeriksaan apa pun yang menemukan masalah | Tidak dapat diandalkan |

Snapshot `failed` tetap gagal sampai pemeriksaan yang membaca data yang sama lolos. Retensi juga menyimpan snapshot `verified` terbaru dan snapshot `proven` terbaru dari setiap aliran, dan penghapusan salah satunya ditolak.

## Menjalankan pemeriksaan

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` menghitung ulang hash setiap sel di mesin.
- `--store` meminta server menghitung ulang hash setiap chunk yang tersimpan dan menyebutkan chunk yang hilang atau rusak. Pemeriksaan ini mencakup repositori beserta fork-nya dan salinannya di mesin lain, karena semuanya berbagi chunk.
- `--restore-test` memulihkan snapshot milik anchor dari penyimpanan dengan nama sementara, membandingkannya, lalu menghapus salinan tersebut. `--restore-to <machine>` menjalankannya di tempat lain jika ruang kosong di sumber tidak cukup.
- `rdc backup check` mengambil snapshot terbaru repositori ini dari mesinnya, membuka daftar isinya dengan kunci disk, dan memulihkan satu file ke direktori sementara. Periksa fork sebagai `name:tag`. `--path <file>` memilih filenya. Snapshot tanpa daftar isi tersimpan tidak menjadi `proven`.

Tiga yang pertama tidak dapat digabungkan. Unit terjadwal tidak menyimpan kunci disk apa pun, sehingga `check` dan `--restore-test` dijalankan dari CLI. `check` setiap bulan dan `--restore-test` setiap tiga bulan adalah frekuensi yang wajar.

## Verifikasi terjadwal

`rdc backup schedule` menambahkan pemeriksaan acak atas sel setelah setiap proses dan sebuah timer harian yang memverifikasi penuh satu repositori per proses, bergiliran untuk semuanya. Blok `verify` pada strategi mengatur hal ini.

## Buktikan pemulihan di setiap mesin

Mesin yang belum pernah menjalani satu putaran penuh, dari pencadangan sampai pemulihan, belum bisa dianggap tercadangkan.

1. Jalankan `rdc backup snapshot my-app`.
2. Pastikan dengan `rdc backup manifests my-app -o json`.
3. Jalankan `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Bandingkan salinannya, lalu jalankan `rdc repo delete my-app-drill --yes`.

Repositori aktif tidak disentuh. Biarkan pengaturan pencadangan lama tetap berjalan sampai uji ini lolos.

## Perbaikan dan penyelamatan

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` meminta server membaca ulang setiap objek yang rusak, menghapusnya hanya jika masih salah, lalu mengunggah ulang sel dari anchor di mesin. Perintah ini menolak berjalan selama ada pencadangan yang memegang silsilah repositori, menandai snapshot yang terdampak sebagai `failed`, dan keluar dengan kode bukan nol jika anchor kekurangan sebuah chunk. `--dry-run` tidak mengubah apa pun.

`--salvage` ditujukan untuk snapshot yang tidak dapat diperbaiki. Perintah ini hanya memulihkan dengan nama baru, menulis sel yang rusak sebagai lubang, mencantumkannya menurut rentang byte, dan keluar dengan kode bukan nol serta `restored-damaged`. Lubang pada header enkripsi repositori membuat image tidak dapat dibuka, tetapi satu file yang tidak terkena sel rusak masih dapat dipulihkan dengan `--path`.

## Kunci daftar isi

Daftar isi snapshot disegel ke kunci publik yang dipasang CLI saat jadwal di-deploy. `rdc backup toc-key sync my-app --dry-run` memeriksanya, dan `--replace` mengganti kunci yang berbeda. Snapshot tanpa daftar isi tetap dapat dipulihkan secara utuh.

## Peringatan kegagalan

Snapshot atau verifikasi yang gagal, atau aliran yang berhenti melapor, sampai ke akun sebagai satu email ringkasan harian per langganan, yang diatur oleh preferensi kondisi cadangan di halaman Notifikasi portal. `rdc machine health` menampilkan verifikasi yang gagal dan keluar dengan kode bukan nol. Target menambahkan peringatannya sendiri, lihat [Cadangan tingkat kritis](/id/docs/backup-restore-critical).

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Snapshot Cadangan](/id/docs/backup-restore-snapshots)
