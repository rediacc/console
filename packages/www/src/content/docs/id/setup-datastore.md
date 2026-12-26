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
sourceHash: "8b5c69a747065ee2"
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

Ubah ukurannya secara online, dengan menyebut datastore yang ditampilkan `rdc datastore list`:

```bash
rdc datastore resize ds-server-1 --size 200G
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
| Lepaskan dari mesinnya | `rdc datastore detach <datastore>` |
| Fork datastore | `rdc datastore fork <datastore> --tag <tag>` |
| Hapus | `rdc datastore delete <datastore>` |

## Terkait

- [Penyiapan Mesin](/id/docs/setup) untuk memulai dengan tiga perintah
- [Arsitektur](/id/docs/architecture) untuk perbandingan kedua backend
- [Kubernetes](/id/docs/kubernetes) untuk klaster dan persistent volume
- [Repositori](/id/docs/repositories) untuk membuat dan mengubah ukuran repositori
