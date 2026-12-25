---
title: "Pemantauan"
description: "Periksa kesehatan mesin, kesehatan repositori, kontainer, layanan, dan penyimpanan, serta jalankan diagnostik dari CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: id
sourceHash: "3f198cf606092ff9"
---

# Pemantauan

CLI melaporkan kesehatan mesin, repositori, kontainer, dan layanannya, serta lingkungan lokal. Setiap pemeriksaan hanya membaca dan mengembalikan kode keluar, sehingga perintah yang sama dapat dipakai secara manual maupun di CI.

## Kesehatan mesin

```bash
rdc machine health server-1
```

Laporan ini mencakup sumber daya sistem, kontainer, layanan systemd, kesehatan disk, pemasangan dan pemakaian repositori, cadangan, lisensi, proses agen Rediacc yang usang, kesehatan repositori, dan sertifikat proxy. Setiap temuan memiliki kode, tingkat keparahan (`info`, `warning`, `error`, atau `critical`), subjek, dan detail. Temuan yang memiliki perbaikan aman juga memuat `fix`.

| Kode keluar | Arti |
|---|---|
| `0` | Tidak ada temuan |
| `1` | Peringatan |
| `2` | Kesalahan |
| `3` | Kritis: disk yang rusak, atau kontainer atau layanan yang terus-menerus restart |

Tambahkan `--output json` untuk laporan lengkap, termasuk `findings` dan satu entri `repo_health` per repositori.

Sertifikat yang tinggal kurang dari 21 hari sebelum kedaluwarsa memunculkan `cert.expiry.near` (peringatan, dan kesalahan jika kurang dari 7 hari). Proxy memperpanjang 30 hari lebih awal, sehingga munculnya peringatan ini berarti perpanjangan sudah gagal selama berhari-hari. `acme.challenge.cname-shared` menandai record DNS yang membuat perpanjangan bertabrakan. Keduanya diperbaiki dengan [perbaikan](/id/docs/monitoring-repair).

## Kesehatan repositori

Rediaccfile dapat mendefinisikan fungsi `health()`: exit `0` berarti ok, `1` peringatan, dan `2` kesalahan ([Layanan](/id/docs/services)).

```bash
rdc repo health my-app@server-1
```

Repositori tanpa pemeriksaan `health()` menampilkan **no check** dan keluar dengan `0`; repositori itu tidak pernah dilaporkan sehat. Pemeriksaan yang melewati batas waktu, dimatikan paksa, atau tidak dapat menjangkau mesin dianggap kesalahan. `rdc machine health` menjalankan pemeriksaan setiap repositori yang terpasang dan memasukkan tingkat terburuk ke kode keluar-nya sendiri.

## Kontainer, layanan, dan repositori

`rdc machine status` menerima satu flag per tampilan. Setiap tampilan menerima `--output json`.

| Perintah | Menampilkan |
|---|---|
| `rdc machine status server-1` | Ikhtisar host, memori, disk, datastore, dan per repositori |
| `rdc machine status server-1 --containers` | Status kontainer, kesehatan, CPU, memori, dan repositori pemilik |
| `rdc machine status server-1 --services` | Unit systemd, status, dan jumlah restart |
| `rdc machine status server-1 --repositories` | Ukuran, status pemasangan, daemon Docker, kontainer, dan pemakaian disk |

`--health-check` menambahkan pemeriksaan aktif pada kontainer. `--stability-check` menandai unit yang gagal dan unit dengan lebih dari 3 restart. `--search <text>` menyaring repositori menurut nama atau path pemasangan.

## Kesehatan penyimpanan

`rdc machine status server-1 --storage-health` melaporkan kuota, alokasi, data unik dan data bersama, serta ruang yang dapat diambil kembali per repositori, ditambah ringkasan pool. Lihat [Kesehatan penyimpanan dan scrub](/id/docs/monitoring-storage).

## Perbaikan

`rdc machine repair` menerapkan perbaikan aman untuk temuan kesehatan lalu memeriksa ulang. Kelas, jendela pemeliharaan, perbaikan repositori, dan anchor ACME dijelaskan di [Perbaikan](/id/docs/monitoring-repair).

## Diagnostik

```bash
rdc doctor
```

`rdc doctor` memeriksa CLI, Node.js, agen Rediacc, Docker, konfigurasi aktif, kunci SSH, dan dukungan mesin virtual lokal. Setiap pemeriksaan melaporkan OK, Warning, atau Error, dan kode keluar-nya masing-masing `0`, `1`, atau `2`. Jalankan ini lebih dulu saat ada yang gagal.

## Kesiapan layanan saat deployment

Selama `repo up`, layanan yang dilaporkan sehat oleh Docker langsung dipercaya. Layanan HTTP lainnya diperiksa lewat TCP hingga 15 detik. [Health check Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) pada layanan yang lambat berjalan memberi deployment sinyal siap yang jelas.

## Terkait

- [Pemantauan: perbaikan](/id/docs/monitoring-repair)
- [Pemantauan: kesehatan penyimpanan dan scrub](/id/docs/monitoring-storage)
- [Pemecahan masalah](/id/docs/troubleshooting)
- [Layanan](/id/docs/services)
- [Integrasi SIEM](/id/docs/siem-integration)
