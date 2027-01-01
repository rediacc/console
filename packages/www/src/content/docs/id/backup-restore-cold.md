---
title: "Snapshot Dingin"
description: "Hentikan repositori saat pembekuan agar image yang tersimpan konsisten di tingkat aplikasi, dan apa saja yang ditolak oleh proses dingin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: id
sourceHash: "2836918c2216fdac"
---

# Snapshot Dingin

Snapshot panas bersifat crash-consistent: keadaannya seperti setelah listrik padam, tanpa waktu henti. Sebagian besar database dan antrean dapat pulih darinya. Snapshot dingin menghentikan kontainer repositori sebelum pembekuan, sehingga aplikasi membuka image tanpa harus melakukan pemulihan dulu. Cara dingin menukar gangguan singkat dengan jaminan tersebut.

```bash
rdc backup snapshot my-app --cold
```

## Yang dilakukan proses dingin

Untuk setiap repositori yang dipilih:

1. Hentikan kontainernya melalui hook `down()` pada Rediaccfile.
2. Tuliskan seluruh data repositori ke disk.
3. Pastikan kontainer sudah berhenti.
4. Ambil salinan instan repositori pada titik waktu tersebut.
5. Jalankan kembali kontainer.

Pengunggahan hanya dimulai setelah semua repositori aktif kembali. Gangguannya hanya selama repositori dihentikan dan dijalankan lagi, dan tidak bertambah seiring ukuran repositori, karena penyalinan memakan waktu yang sama berapa pun ukurannya. Repositori tanpa kontainer yang berjalan di-snapshot tanpa gangguan.

Lama penghentian dan penyalaan yang umum per repositori: 5-15 detik untuk yang kecil, 20-45 detik untuk aplikasi web dengan cache, 60-120 detik untuk database dengan antrean dan email. Repositori dimulai ulang secara bersamaan, sehingga total waktu proses bergantung pada host.

## Yang ditolak proses dingin

Proses dingin tidak pernah diam-diam diturunkan menjadi panas.

- **Kontainer yang tidak berhenti.** Repositori ditolak. Jika penghentian tidak dapat dipastikan, dianggap tidak berhenti.
- **Lisensi yang tidak dapat dibaca.** Repositori seperti ini dilewati tanpa dihentikan. Jika tidak ada satu pun yang dapat dibaca, proses ditolak sebelum apa pun dihentikan.
- **Proses dingin kedua pada datastore yang sama.** Kunci (lock) yang sedang dipakai langsung menolaknya.

Jika proses terputus saat kontainer dalam keadaan mati, kontainer dijalankan kembali sebelum proses keluar, dan pemulihan mesin memulai ulang kontainer jika proses tersebut sudah hilang.

## Periksa hasilnya

Jika `up()` gagal setelah snapshot, kontainer dimulai ulang secara langsung dan watchdog terus mencoba sampai semuanya berjalan, apa pun restart policy-nya.

1. Jalankan `rdc machine status <machine> --containers` dan bandingkan dengan daftar yang diharapkan.
2. Baca baris log terakhir proses, `Cold backup: post-snapshot restart summary`. Jika `failed_repos` tidak kosong, di situ tercantum repositori yang perlu diperiksa.

## Jadwal yang tumpang tindih

Proses yang berlangsung lebih lama daripada interval jadwalnya tidak mengantrekan proses lain. Pemicu timer selama proses berjalan diabaikan, tanpa peringatan dan tanpa dijalankan belakangan, dan `Persistent=true` tidak menjalankannya ulang. Periksa `systemctl show <unit> -p ActiveEnterTimestamp` untuk layanan yang sudah dalam proses aktivasi lebih lama dari perkiraan. Agar setiap siklus dijalankan, gunakan `OnUnitInactiveSec` sebagai ganti `OnCalendar`. Setiap proses lalu dimulai setelah proses sebelumnya selesai, dan jam pelaksanaannya akan bergeser.

## Memilih panas atau dingin

| | Panas | Dingin |
|---|-----|------|
| Konsistensi | Crash-consistent | Konsisten di tingkat aplikasi |
| Waktu henti | Tidak ada | Penghentian dan penyalaan per repositori |
| Frekuensi | Setiap jam atau lebih sering | Harian atau mingguan |

Keduanya menulis ke penyimpanan chunk yang sama, dan data yang ada di keduanya hanya disimpan sekali. Satu repositori dapat memakai strategi panas setiap jam dan strategi dingin setiap minggu. Strategi dijelaskan di [Pencadangan terjadwal](/id/docs/backup-restore-schedules).

## Terkait

- [Snapshot Cadangan](/id/docs/backup-restore-snapshots)
- [Autostart & Pemulihan](/id/docs/autostart-recovery)
