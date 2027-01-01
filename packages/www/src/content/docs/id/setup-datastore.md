---
title: "Datastore"
description: "Tentukan ukuran, perbesar, dan pilih backend untuk kumpulan penyimpanan yang menampung repositori terenkripsi."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: id
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Datastore

Datastore adalah kumpulan penyimpanan di sebuah mesin yang menampung repositori terenkripsinya. `rdc machine setup` secara default membuat datastore lokal, di disk milik server itu sendiri. Backend ini cocok untuk hampir semua deployment satu mesin dan tidak memerlukan apa pun selain server.

## Menentukan ukuran datastore

`--datastore-size` pada `rdc machine setup` menerima persentase dari disk yang tersedia (`95%`, default) atau ukuran mutlak seperti `50G` atau `1T`. Ukuran repositori ditentukan terpisah saat `repo create` dan dapat bertambah selagi berjalan, sehingga Anda tidak perlu mengalokasikan ruang berlebih.

Periksa ruang kosong di sebuah mesin:

```bash
rdc machine status server-1 --system
```

## Memperbesar datastore

Datastore lokal tambahan, yaitu yang ditampilkan `rdc datastore list`, diubah ukurannya secara offline. Hentikan repositorinya, lepaskan, ubah ukurannya, lalu sambungkan kembali:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Jika perubahan ukuran terputus, jalankan lagi perintah yang sama. Perintah itu menyelesaikan sisanya.

Datastore di Ceph hanya dapat diperbesar, dan diperbesar selagi tersambung. Jalankan ini di mesin yang memegangnya:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Datastore yang dibuat `rdc machine setup` tidak ada dalam daftar tersebut. Perbesar selagi digunakan, langsung di mesinnya:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Volume repositori di dalam datastore diperbesar terpisah dengan `rdc repo expand` (sedang berjalan) atau `rdc repo resize` (dihentikan).

## Memakai Ceph untuk penyimpanan bersama

Untuk penyimpanan bersama atau penyimpanan yang diperluas dengan menambah mesin (scale-out), buat datastore di klaster Ceph eksternal sebagai gantinya. Datastore berada di image blok Ceph (RBD), dapat berpindah antarmesin, dan fork di atasnya sama cepatnya dengan di datastore lokal.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Opsi | Keterangan |
|--------|-------------|
| `--backend <type>` | `local` (di disk milik mesin, tetap di mesin itu) atau `rbd` (Ceph, dapat dipindahkan antarmesin) |
| `--pool <name>` | Pool Ceph, default `rbd` |
| `--image <name>` | Nama image RBD, default nama datastore |
| `--cluster <name>` | Ikat datastore ke klaster Kubernetes; datastore itu lalu hanya menampung repositori Kubernetes |

Konfigurasi hanya menyimpan nama pool dan image. Keyring Ceph tetap berada di mesin.

## Membuat repositori di datastore tertentu

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Memindahkan atau menghentikan pemakaian datastore

| Tugas | Perintah |
|------|---------|
| Tampilkan keadaan | `rdc datastore status <datastore>` |
| Sambungkan ke mesin lain | `rdc datastore attach <datastore> --to <machine>` |
| Ambil alih dari mesin yang sudah tidak ada | `rdc datastore attach <datastore> --to <machine> --force` |
| Lepaskan dari mesinnya | `rdc datastore detach <datastore>` |
| Fork datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Hapus | `rdc datastore delete <datastore>` |

Datastore di Ceph dimiliki satu mesin pada satu waktu. `--force` menutup akses mesin lama, dan ketika mesin itu kembali, ia tidak menyentuh datastore tersebut. Untuk itu diperlukan versi terkini di setiap mesin yang memakai datastore tersebut: perbarui masing-masing dengan `rdc machine setup <machine>` dan restart satu kali. Versi lama tidak tahu milik siapa datastore itu dan dapat memasangnya untuk kedua kalinya, yang menghancurkan datanya. Versi lama juga memakai satu koneksi Ceph untuk semua datastore-nya, sehingga menutup aksesnya dari satu datastore akan menghentikan yang lain juga.

Jika tidak ada mesin yang tercatat sebagai pemilik, bisa jadi versi lama yang terakhir memakai datastore itu, dan `--force` saja ditolak. Tambahkan `--old-machine-is-gone` hanya jika mesin itu tetap mati atau tidak akan pernah menjalankan versi lamanya lagi. Fork tidak dapat diambil alih dari mesin yang sudah tidak ada: buat fork baru dari induknya.

Kunci Ceph setiap mesin memerlukan caps `mon 'profile rbd'` dan `osd 'profile rbd pool=<pool>'`. Dengan kunci yang lebih sempit, datastore tetap terlepas setelah restart, dan `--force` ditolak.

## Terkait

- [Penyiapan Mesin](/id/docs/setup) untuk memulai dengan tiga perintah
- [Arsitektur](/id/docs/architecture) untuk perbandingan kedua backend
- [Kubernetes](/id/docs/kubernetes) untuk klaster dan persistent volume
- [Repositori](/id/docs/repositories) untuk membuat dan mengubah ukuran repositori
