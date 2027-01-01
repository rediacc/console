---
title: "Autostart & Pemulihan"
description: "Cara autostart menjalankan repositori saat boot, cara reconciler berkala memulihkan repositori yang berhenti kemudian, dan cara memeriksa status pemulihan."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: id
sourceHash: "03b14ffb143cdc05"
---

# Autostart & Pemulihan

Repositori dengan autostart aktif berjalan sendiri saat boot. Jika salah satunya berhenti sesudah itu, reconciler berkala menjalankannya kembali, tanpa permintaan konfirmasi dan tanpa restart manual. Cara mengaktifkan dan menonaktifkan autostart dibahas di [Layanan: Autostart saat Boot](/id/docs/services-autostart).

## Cara kerja autostart

Mengaktifkan autostart menambahkan keyfile acak sebagai metode pembuka kedua pada volume terenkripsi repositori, sehingga mesin dapat memasang (mount) volume tanpa kunci disk. Kunci disk tetap berfungsi seperti biasa. Saat boot, unit `rediacc-autostart.service` memasang setiap repositori autostart, menjalankan daemon Docker-nya, dan menjalankan hook `up()` di Rediaccfile. Saat mesin dimatikan, unit ini menjalankan `down()`, menghentikan Docker, dan menutup volume.

> **Catatan keamanan:** keyfile membuka repositori tanpa kunci disk. Siapa pun yang memiliki akses root di mesin dapat memasang repositori autostart. Pertimbangkan hal ini dalam model ancaman Anda sebelum mengaktifkan autostart pada repositori sensitif.

Repositori yang dibuat sebelum pembukaan cepat dengan keyfile tersedia memerlukan derivasi kunci selama beberapa detik pada setiap mount. Mengonversinya adalah tugas operator di mesin, saat repositori dalam keadaan unmount.

## Reconciler berkala

Autostart saat boot hanya berjalan sekali per boot, dan watchdog router hanya me-restart kontainer di dalam repositori yang sudah dipasang dan daemon Docker-nya berjalan. Reconciler menangani sisanya. Unit `rediacc-autostart-reconcile.timer` berjalan kira-kira setiap 3 menit dan memeriksa setiap repositori autostart:

1. Apakah volumenya sudah dipasang?
2. Apakah daemon Docker-nya berjalan?
3. Apakah layanannya berjalan?

Jika salah satu pemeriksaan gagal, reconciler memasang volume, menjalankan daemon, dan menjalankan `up()` dengan keyfile. Repositori yang sehat, repositori yang sedang dipakai [pencadangan dingin (cold)](/id/docs/backup-restore-cold), dan repositori yang masih dalam masa jeda (back-off) dilewati.

| Lapisan | Menangani |
|-------|---------|
| Watchdog router | Kontainer yang crash di dalam repositori yang sehat |
| Reconciler | Repositori yang volumenya atau daemon Docker-nya hilang |

## Masa jeda dan penanda kegagalan

Repositori yang gagal dipulihkan dicoba lagi dengan jeda yang makin lama.

| Jumlah kegagalan | Waktu tunggu sebelum percobaan berikutnya |
|---------------|------------------------------|
| 1 | 1 menit |
| 2 | 2 menit |
| 3 | 5 menit |
| 4 | 15 menit |
| 5 | 30 menit |
| 6 dan seterusnya | 60 menit |

Setelah 5 kegagalan berturut-turut, reconciler menulis file penanda dan mencatat kesalahan. Penanda ini tetap ada meskipun log dirotasi dan berarti repositori memerlukan perhatian operator. Pemulihan otomatis tetap berlanjut, dengan satu percobaan setiap 60 menit. Pemulihan yang berhasil menghapus penanda itu.

Penyebab yang umum:

- Lisensi repositori yang tidak tepercaya atau kedaluwarsa.
- Keyfile yang terhapus, sehingga tidak ada cara memasang tanpa kunci disk.
- Rediaccfile yang rusak, misalnya kesalahan sintaksis atau `up()` yang selalu gagal.

## Memeriksa pemulihan

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Setiap file penanda dinamai dengan GUID repositori. Cocokkan dengan nama repositori melalui `rdc repo list`. Setelah penyebabnya diperbaiki, percobaan berikutnya terjadi dalam 60 menit. Untuk mencoba lagi pada putaran timer berikutnya, hapus penanda dan waktu tunggu yang tersimpan:

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Terkait

- [Layanan: Autostart saat Boot](/id/docs/services-autostart)
- [Pencadangan & Pemulihan](/id/docs/backup-restore)
