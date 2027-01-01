---
title: "Cadangan Tingkat Kritis"
description: "Tetapkan target perlindungan untuk repositori yang hanya boleh kehilangan beberapa menit, bukan satu hari, jeda aplikasi dengan hook, dan atur ukuran sel."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: id
sourceHash: "ee55e3ed023ec27a"
---

# Cadangan Tingkat Kritis

Repositori yang hanya boleh kehilangan beberapa menit, bukan satu hari, perlu menetapkan target perlindungan. Snapshot lalu berjalan dalam interval pendek, hanya sel yang berubah yang diunggah, dan akun memantau target tersebut.

## Menetapkan target

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Ukur seberapa banyak repositori berubah dengan `rdc backup churn`. Hasilnya berupa proyeksi dan rekomendasi ukuran sel.
2. Tetapkan target untuk satu repositori dengan `--repo-rpo <repo>=<duration>`, atau untuk semua repositori yang dicakup strategi dengan `--rpo <duration>` (minimal `5m`, `none` menghapusnya).
3. Baca perkiraan biaya bulanan yang dicetak perintah. Repositori tanpa pengukuran ditolak sampai `churn` dijalankan, atau `--no-estimate` diberikan. `--dry-run` menampilkan perubahan tanpa menuliskannya.

Target ini adalah jendela kehilangan: waktu antara perubahan terakhir yang dapat dikembalikan oleh pemulihan dan terjadinya kegagalan, termasuk waktu unggah. Proses yang selesai melewati target dianggap meleset walaupun snapshot berhasil. `rdc machine health` menampilkan angka yang tercapai di samping target.

Repositori yang tidak berubah mencatat proses `unchanged`, bukan snapshot baru. Setiap proses memiliki batas waktu, sehingga proses yang macet dihentikan dan dihitung meleset. Repositori pada satu mesin berbagi satu slot proses.

## Peringatan target meleset

Aliran yang memiliki target mengirim peringatannya sendiri saat proses berikutnya lewat jadwal atau tiga proses terakhirnya meleset, paling banyak sekali per aliran setiap 6 jam. Peringatan menyebutkan target, angka yang tercapai, dan alasannya. Deteksi berjalan setiap jam, sehingga peringatan dapat tertinggal hingga satu jam dari kejadiannya. Aliran tanpa target tetap masuk ringkasan harian.

## Hook sebelum pencadangan

Repositori dapat menjeda aplikasinya sebelum sistem file dibekukan dan melanjutkannya sesudah itu, dengan dua fungsi Rediaccfile opsional.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Pada proses panas (hot), `backup_prepare` dijalankan, sistem file dibekukan, dan `backup_finish` selalu dijalankan sesudahnya, bahkan setelah prepare gagal. Unggahan baru dimulai setelah `backup_finish` selesai, sehingga aplikasi tidak pernah ditahan selama unggahan. Setiap fungsi kehabisan waktu setelah 30 detik secara default (paling lama 300) dan dihentikan jika melebihinya. Snapshot yang memakai hook dicatat sebagai `app-quiesced`, dan yang tanpa hook sebagai `crash-consistent`. Proses dingin (cold) tidak pernah memakai hook.

Hook adalah kode repositori dan berjalan tanpa kredensial pencadangan. Hook yang gagal atau kehabisan waktu dicatat dan dilaporkan, dan finish yang kehabisan waktu langsung memicu peringatan karena aplikasi mungkin masih dijeda.

## Ukuran sel

Sel default berukuran 4 MiB. Repositori dengan penulisan kecil yang tersebar, seperti penyimpanan email, mengunggah jauh lebih sedikit byte pada 1 MiB, sedangkan penulisan besar yang mengelompok tidak mendapat manfaat dari sel yang lebih kecil. `rdc backup churn` merekomendasikan ukuran, dan `--repo-cell-size mail=1M` menerapkannya pada `strategy set`.

Mengubah ukuran sel membuat repositori diunggah ulang dari awal: setiap sel diunggah lagi, dihitung sebagai data aktif sampai retensi membuang rantai lama, dan fork pada kisi lama berhenti melakukan deduplikasi. Proses terjadwal tidak pernah mengubah kisi dengan sendirinya. Ukuran yang akan memotong image menjadi lebih dari 262.144 sel ditolak.

## Terkait

- [Retensi dan penyimpanan](/id/docs/backup-restore-retention)
- [Pencadangan terjadwal](/id/docs/backup-restore-schedules)
- [Verifikasi dan perbaikan](/id/docs/backup-restore-verify)
