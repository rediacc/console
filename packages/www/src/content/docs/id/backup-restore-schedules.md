---
title: "Pencadangan Terjadwal"
description: "Tentukan strategi pencadangan bernama, ikat ke mesin, deploy sebagai jadwal di mesin, lalu jalankan, periksa, atau batalkan pencadangan."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: id
sourceHash: "936f111711ac67ed"
---

# Pencadangan Terjadwal

Strategi adalah jadwal bernama dengan mode pencadangan, batas bandwidth opsional, filter repositori, dan kebijakan retensi. Strategi diikat ke mesin, dan deployment mengubah strategi yang terikat menjadi timer terjadwal di mesin.

Susunan yang umum adalah strategi panas (hot) setiap jam untuk setiap repositori asli, ditambah strategi dingin (cold) mingguan untuk repositori yang memerlukan [snapshot yang konsisten di tingkat aplikasi](/id/docs/backup-restore-cold). Sel yang sama hanya disimpan sekali.

## Menentukan strategi

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Opsi | Efek |
|--------|--------|
| `--destination <name>` | Label untuk tujuan. Tambahkan `--target <storeId>` untuk memilih penyimpanan, lihat [Tujuan Cadangan](/id/docs/backup-destinations) |
| `--cron <expression>` | Jadwal, misalnya `"0 2 * * *"` |
| `--mode <hot\|cold>` | Mode pencadangan |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Batas unggah, batas baca disk, dan batas CPU. `none` menghapus dua yang terakhir |
| `--include <repos>`, `--exclude <repos>` | Filter yang dipisahkan koma. Mengisi salah satunya mengosongkan yang lain, dan `none` mengosongkan filter |
| `--include-forks`, `--no-include-forks` | Cadangkan juga fork dari setiap repositori yang dicakup strategi. Nonaktif secara default |
| `--retention <spec>` | Misalnya `last=7,daily=7,weekly=4,monthly=6`. `none` menghapusnya. Lihat [Menetapkan kebijakan](/id/docs/backup-restore-retention#declare-a-policy) untuk aplikasi yang dijangkaunya |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Lihat [Cadangan tingkat kritis](/id/docs/backup-restore-critical) |
| `--enable`, `--disable` | Mengaktifkan atau menonaktifkan strategi |

Nama yang tidak dikenal ditolak saat strategi disimpan.

Tampilkan dan periksa dengan `rdc backup strategy list` dan `rdc backup strategy show <name>`. Hapus dengan `rdc backup strategy remove <name>`, tambahkan `--unbind` untuk melepaskannya dari semua mesin, atau `--destination <name>` untuk menghapus satu tujuan saja.

## Repositori asli dan fork

Strategi mencadangkan repositori asli. Fork adalah salinan untuk dikerjakan, sehingga pencadangannya bersifat opsional. Tanpa `--include`, strategi mencakup semua yang ada di datastore kecuali fork yang tercatat di konfigurasi. Repositori yang tidak dikenal oleh konfigurasi tetap tercakup.

| Yang dicadangkan | Gunakan |
|------------|-----|
| Satu repositori asli | `--include orders` |
| Satu fork | `--include orders:test` |
| Satu repositori asli beserta fork-nya | `--include 'orders:*'` |
| Semua fork | `--include-forks` |

`--include` membatasi strategi pada nama yang dicantumkannya. Untuk menambahkan satu fork ke strategi yang mencakup semuanya, beri fork itu target dengan `--repo-rpo orders:test=24h`, atau buat strategi kedua. `--exclude orders` mengecualikan repositori asli, dan `--exclude 'orders:*'` juga mengecualikan fork-nya.

Membuat, menghapus, atau mempromosikan fork dengan rdc di komputer memperbarui jadwal yang sudah di-deploy. Jadwal tetap seperti semula setelah perintah yang dijalankan melalui layanan yang di-hosting, selama pencadangan sedang berjalan, dan jika timer tidak menyebut server akun. rdc kemudian memberitahukannya, dan `rdc backup schedule -m server-1` memperbarui jadwal. Setelah promosi, repositori asli tetap memiliki cadangannya, sekarang dengan data hasil promosi.

Jika di konfigurasi repositori asli dihapus atau fork diganti namanya, fork tersebut dapat menjadi repositori asli yang masih dikecualikan oleh timer. `rdc backup status` menyebut aplikasi seperti itu dan keluar dengan kode 1.

Jadwal yang di-deploy dengan rdc 4.0.1 juga mencadangkan fork. Setelah pembaruan, jalankan `rdc backup schedule -m server-1` satu kali, dari konfigurasi yang men-deploy-nya. Proses lebih dulu mencetak repositori asli yang tetap dicadangkan dan fork yang dikecualikan, dan `--dry-run` mencetak hal yang sama tanpa mengubah apa pun. Fork yang sampai saat itu dicadangkan disebut dalam peringatan, beserta ID-nya, karena di konfigurasi lain salah satunya bisa saja merupakan repositori asli. Snapshot yang sudah tersimpan tidak dihapus.

Perbarui rdc di setiap komputer yang berbagi konfigurasi sebelum memakai `--include-forks`: rdc 4.0.1 membuang pengaturan itu saat menyimpan konfigurasi.

## Mengikat dan deploy

Strategi yang tidak terikat ke mesin mana pun tidak pernah di-deploy. Pengikatan hanya mengubah konfigurasi lokal, sehingga mesin tidak berubah sebelum deployment.

1. Ikat: `rdc backup strategy bind hourly-hot --machine server-1`. Batalkan dengan `unbind`.
2. Pratinjau: `rdc backup schedule -m server-1 --dry-run`. Perintah ini mencantumkan setiap strategi sebagai `created`, `updated`, `unchanged`, atau `removed`.
3. Deploy: `rdc backup schedule -m server-1`. Jalankan ulang setelah setiap perubahan strategi atau pengikatan. Setelah strategi terakhir dinonaktifkan atau ikatannya dilepas, perintah ini menghapus timer dari mesin. Sampai saat itu timer tetap berjalan. Perintah bertanya lebih dulu, karena ini menghentikan semua pencadangan terjadwal di mesin itu, dan timer dari konfigurasi lain bisa terlihat sama. Skrip mengonfirmasinya dengan `--adopt-origin`.

Deployment hanya menyentuh jadwal yang isinya berubah, sehingga pengulangan tidak melakukan apa-apa. Jika pencadangan sedang berjalan untuk strategi yang akan berubah, deployment berhenti dengan petunjuk untuk membatalkannya atau menambahkan `--force`, yang menerapkan perubahan pada giliran berikutnya tanpa menghentikan proses. `--reset-failed` menghapus catatan mesin tentang proses gagal sebelumnya setelah deployment berhasil. Opsi ini nonaktif secara default agar kegagalan sebelumnya tetap terlihat oleh sistem peringatan.

Deployment membandingkan timer baru dengan timer di mesin. Deployment menyebut setiap repositori asli yang akan dicadangkan lebih jarang, beserta jeda terpanjang atau jumlah cadangan per minggu, sebelum dan sesudah. Beberapa cadangan dalam satu jam dihitung sebagai satu. Orang diberi tahu dan deployment berlanjut, sedangkan agen AI ditolak. Waktu yang diatur di mesin itu sendiri, dengan `systemctl edit`, tetap berlaku dan tidak dibandingkan.


## Menjalankan, memeriksa, dan membatalkan

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` memulai pencadangan sekarang, meskipun belum ada timer yang di-deploy. `status` menampilkan timer, hasil terbaru, dan satu baris per tujuan, serta menyebut setiap repositori yang pencadangannya sendiri telah berhenti. Fork yang tidak dicakup jadwal mana pun dicantumkan sebagai opsional dan bukan merupakan temuan. Hilangkan nama strategi agar perintah berlaku untuk semua strategi.

## Jauhkan repositori besar dari strategi yang sering berjalan

Repositori besar yang dapat dibuat ulang sepenuhnya, atau yang pencadangannya akan berlangsung lebih lama dari interval, sebaiknya masuk strategi mingguan melalui `--include`, karena selama proses yang melampaui interval masih berjalan, setiap jadwal timer yang jatuh pada waktu itu dilewati ([Snapshot dingin](/id/docs/backup-restore-cold)). Mencadangkan sumber mentahnya saja sering kali sudah cukup.

## Ruang pool dan gangguan

Setiap proses bekerja dari snapshot sesaat datastore, sehingga data tetap konsisten sementara repositori terus menulis. Sampai proses selesai, snapshot itu menahan blok bersama, sehingga penghapusan dan [trim](/id/docs/repositories-storage#reclaim-space-with-trim) membebaskan lebih sedikit ruang. [Laporan kesehatan penyimpanan](/id/docs/monitoring#storage-health) menunjukkan berapa banyak yang tertahan. Penghentian atau reboot membatalkan transfer, dan proses berikutnya melanjutkan dari sel yang sudah tersimpan.

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Retensi dan penyimpanan](/id/docs/backup-restore-retention)
