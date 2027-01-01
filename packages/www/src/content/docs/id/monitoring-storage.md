---
title: "Pemantauan: Kesehatan Penyimpanan dan Scrub"
description: "Baca laporan kesehatan penyimpanan untuk kuota, ruang yang dibagi, dan ruang yang dapat diklaim kembali, serta periksa scrub integritas datastore mingguan."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: id
sourceHash: "11b9b44331887555"
---

# Pemantauan: kesehatan penyimpanan dan scrub

Repositori hanya memakai disk untuk data yang disimpannya, dan fork berbagi data yang tidak berubah dengan induknya. Laporan kesehatan penyimpanan menunjukkan biaya nyata setiap repositori terhadap pool, dan scrub mingguan mendeteksi kerusakan data yang tidak terlihat.

## Laporan kesehatan penyimpanan

```bash
rdc machine status server-1 --storage-health
```

| Kolom | Arti |
|---|---|
| Quota | Ukuran maksimum yang dapat dicapai repositori |
| Allocated | Ruang yang ditempati repositori di pool saat ini |
| Unique | Data yang hanya dimiliki repositori ini |
| Shared | Data yang dibagi dengan fork dan repositori terkait lainnya |
| Reclaimable | Ruang yang dialokasikan tetapi tidak lagi dipakai; [`rdc repo trim`](/id/docs/repositories-storage#reclaim-space-with-trim) mengembalikannya. `-` jika tidak dipasang |
| Discards | Apakah ruang yang dibebaskan di dalam repositori kembali ke pool |
| Divergence | Bagian repositori yang hanya dimiliki repositori itu |
| Frag | Skor fragmentasi; hanya informasi |

Kuota dan alokasi sengaja berbeda. Repositori dengan kuota 20 GB yang menyimpan 6 GB membebani pool sekitar 6 GB, sehingga total kuota dapat melebihi ukuran pool.

Di bawah tabel, ringkasan pool menunjukkan tingkat keterisian dan berapa banyak ruang yang ditahan snapshot cadangan. Selama pencadangan berjalan, snapshot-nya tetap merujuk data bersama, sehingga penghapusan dan trim membebaskan lebih sedikit ruang sampai siklusnya selesai. Snapshot usang dari pencadangan yang terputus dihapus otomatis, atau dengan `rdc machine prune`. Ringkasan kedua menunjukkan ukuran virtual, data unik, data bersama, dan efisiensi. Efisiensi mendekati 100% wajar untuk banyak fork dari satu induk.

Pemindaian memerlukan 5 sampai 15 detik.

### Tentang fragmentasi

Kolom Frag menunjukkan angka tinggi pada beban kerja database dan kontainer, dan tidak memprediksi kecepatan baca pada SSD. Sengaja tidak ada perintah defragmentasi: defragmentasi akan membuat fork dan snapshot tidak lagi berbagi data dan dapat menambah pemakaian pool.

## Scrub mingguan

Setiap mesin menjalankan scrub integritas pada datastore-nya setiap minggu, pada hari Minggu pukul 02.00 waktu mesin dengan penundaan acak hingga satu jam, dengan prioritas I/O idle. Perkirakan sekitar 8 menit per 100 GB pada SSD. Jadwalnya disiapkan otomatis saat agen Rediacc diinstal atau diperbarui.

Hasil terakhir muncul sebagai `scrub_status` di `rdc machine status server-1 --system --output json`.

| Status | Arti |
|---|---|
| `ok` | Scrub terakhir tidak menemukan kesalahan |
| `never_run` | Scrub sudah dijadwalkan tetapi belum pernah berjalan |
| `overdue` | Scrub terakhir lebih dari 14 hari yang lalu |
| `errors_found` | Checksum tidak cocok; lihat `total_errors` dan `uncorrectable` |
| `failed` | Scrub berhenti dengan kesalahan |

Blok yang tidak dapat dikoreksi (uncorrectable) tidak dapat diperbaiki, karena datastore dengan satu disk tidak menyimpan salinan kedua. Pulihkan repositori yang terdampak dari cadangan terbaru ([Pencadangan dan pemulihan](/id/docs/backup-restore)).

### Menjalankan scrub sekarang

Setelah listrik padam atau migrasi disk:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Perintah berakhir saat scrub selesai dan tidak mencetak hasil. Baca hasilnya di `scrub_status`.

## Terkait

- [Pemantauan](/id/docs/monitoring)
- [Repositori](/id/docs/repositories)
- [Batas](/id/docs/limits)
