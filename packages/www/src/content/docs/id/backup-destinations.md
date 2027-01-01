---
title: "Tujuan Cadangan"
description: "Kirim setiap strategi pencadangan ke lebih dari satu penyimpanan, pulihkan dari penyimpanan yang memiliki snapshot terbaik, dan baca satu baris status per tujuan."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: id
sourceHash: "b01b885de3164b32"
---

# Tujuan Cadangan

Satu strategi pencadangan dapat menulis ke lebih dari satu penyimpanan. Setiap tujuan adalah titik pemulihan terpisah dengan snapshot dan baris statusnya sendiri, sehingga penyimpanan yang gagal tidak pernah merusak penyimpanan lain. Semua penyimpanan milik satu akun.

## Penyimpanan

Setiap langganan memiliki penyimpanan bernama `home`, yang dipakai oleh tujuan yang tidak menyebut penyimpanan. Dua jenis penyimpanan lain dapat didaftarkan.

- `hosted-r2`: penyimpanan kedua yang di-hosting, di wilayah lain. Pendaftaran memerlukan id dan wilayahnya.
- `customer-s3`: bucket di S3, RustFS, atau layanan apa pun yang kompatibel dengan S3. Pendaftaran memerlukan id, endpoint HTTPS, bucket, wilayah penandatanganan (default `us-east-1`), dan satu pasang kunci akses.

Mesin tidak pernah memegang kunci bucket pelanggan, hanya URL berumur pendek untuk satu penyimpanan.

Pendaftaran dilakukan lewat panggilan API akun, bukan perintah `rdc`: `POST /backups/stores` mendaftarkan, `GET /backups/stores` menampilkan daftar, dan `DELETE /backups/stores/<id>` menghentikan pemakaiannya. Perubahan memerlukan token API dengan cakupan `backup:manage`, yang dibuat oleh pemilik atau admin organisasi saat ini, dan menampilkan daftar memerlukan `backup:read`. Setiap perubahan diaudit, dan tidak ada daftar yang menampilkan rahasia.

Server memeriksa penyimpanan sebelum menerimanya. Penyimpanan yang tidak mewajibkan checksum ditolak, endpoint harus memakai HTTPS pada port 443 dan tidak boleh berada di jaringan internal, dan penyimpanan yang menolak penghapusan didaftarkan dengan pembersihan dinonaktifkan. Mendaftarkan id yang sudah ada akan mengganti kredensialnya. Pemakaian sebuah penyimpanan tidak dapat dihentikan selama masih disebut oleh tujuan yang aktif, dan pemakaian `home` tidak dapat dihentikan sama sekali.

Paket membatasi jumlah penyimpanan, termasuk `home`: 1 dengan lisensi gratis, 2 pada paket Free, 3 pada Professional, 5 pada Business, dan 10 pada Enterprise.

## Menentukan penyimpanan suatu tujuan

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` memerlukan `--destination` dan secara default bernilai `home`. Dua tujuan aktif dalam satu strategi tidak dapat menyebut penyimpanan yang sama, dan penyimpanan yang tidak terdaftar ditolak disertai daftar id yang terdaftar.

Setiap proses terjadwal mengambil satu snapshot per tujuan aktif, sesuai urutan deklarasi. Tujuan yang gagal tidak membuat tujuan berikutnya dilewati, dan proses tetap berakhir dengan kode keluar bukan nol. `--replicate-from <storeId>` menjadikan suatu tujuan sebagai replika yang diisi oleh server akun dari penyimpanan lain, sehingga mesin tidak mengunggah apa pun ke sana.

## Memulihkan dari penyimpanan tertentu

`backup restore`, `backup browse --at`, dan `backup download --store` menerima `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Tanpa `--from`, server akun mengurutkan penyimpanan yang memiliki silsilah tersebut. Urutan pertama adalah penyimpanan yang snapshot terbarunya lulus verifikasi terakhir. Perintah mulai dari sana dan pindah ke berikutnya jika kegagalan berasal dari penyimpanan itu: kesalahan server, izin yang ditolak, atau endpoint yang tidak merespons. Snapshot yang hilang, kedaluwarsa, atau rusak terlihat sama di mana pun, sehingga kesalahan tersebut yang ditampilkan. Dengan `--from`, hanya penyimpanan itu yang dibaca. Jika urutan itu tidak dapat dibaca, `home` yang dipakai.

## Status per tujuan

`rdc backup status` menampilkan satu baris per tujuan: penyimpanan, proses terakhir beserta hasilnya, snapshot terbaru, hasil verifikasi terakhir, dan apakah pembersihan aktif. Snapshot terbaru bisa milik repositori mana pun di mesin, jadi dua kolom lain menyebut repositori satu per satu: `stopped` mencantumkan repositori yang pencadangannya sendiri sudah terlambat, dan `noBackup` yang tidak memiliki cadangan sendiri. Jika ada pencadangan yang berhenti, perintah berakhir dengan kode keluar 1. Cadangan yang tidak ada tidak berakibat demikian, karena jadwal bisa saja sengaja melewatkan sebuah repositori. Penyimpanan yang tidak dapat dilaporkan oleh akun menampilkan `-`, dan pemeriksaan proses yang terlewat berjalan per penyimpanan.

## Kuota dan pembersihan

Penyimpanan yang di-hosting dihitung ke kuota paket menurut byte fisik unik yang tersimpan, ditampilkan oleh `rdc backup usage`. Byte di bucket pelanggan tidak dihitung, tetapi metadata yang disimpan untuknya diukur seperti pada penyimpanan yang di-hosting.

Penyimpanan dengan pembersihan dinonaktifkan menyimpan setiap objek. Snapshot yang kedaluwarsa tidak lagi ditawarkan untuk dipulihkan, dan bucket terus membesar sampai id yang sama didaftarkan lagi dengan kunci yang boleh menghapus.

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Retensi dan Penyimpanan Cadangan](/id/docs/backup-restore-retention)
- [Pencadangan Terjadwal](/id/docs/backup-restore-schedules)
