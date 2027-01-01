---
title: "Referensi Server: Penyimpanan"
description: "Backend datastore di server: disk lokal atau Ceph, biaya fork pada masing-masing, dan perintah deployment untuk node klaster."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: id
sourceHash: "fbbb0debae14fc8c"
---

# Referensi Server: Penyimpanan

Datastore menampung repositori milik sebuah mesin. Datastore bisa lokal, di disk mesin itu sendiri dan menjadi default, atau didukung klaster Ceph eksternal. Backend dipilih saat datastore dibuat. Perintah repositori berperilaku sama pada keduanya. Untuk ikhtisar perintah, lihat [Referensi Server: perintah](/id/docs/server-reference-commands).

## Menginisialisasi datastore

```bash
# Backend lokal (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Backend Ceph: datastore berada di sebuah image dalam klaster Ceph eksternal
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Opsi serta perintah untuk memindahkan dan memensiunkan datastore ada di [Penyiapan Mesin: datastore](/id/docs/setup-datastore).

## Perbedaan fork

- **Lokal:** setiap repositori di-fork sendiri dengan `rdc repo fork`.
- **Ceph:** repositori di-fork dengan cara yang sama, dan seluruh datastore juga dapat di-fork sekaligus dengan `rdc datastore fork {datastore} --tag {tag}`.

Pada keduanya, fork berbagi data yang tidak berubah dengan sumbernya, sehingga siap dalam hitungan detik berapa pun ukurannya, dan baru memakai disk tambahan saat datanya berubah. Untuk modelnya, lihat [Arsitektur](/id/docs/architecture).

Pada kedua backend, setiap repositori dienkripsi dengan kuncinya sendiri. Volume Ceph di bawahnya tidak dienkripsi untuk kedua kalinya. Memori node pada backend Ceph mengikuti penyetelan klaster Ceph itu sendiri. Datastore yang sama dapat disambungkan ke mesin kedua dalam mode hanya baca. Ini cocok untuk membagi beban kerja yang sebagian besar membaca data.

## Paket Ceph di openSUSE Leap

Di openSUSE Leap 16.0, Rediacc menginstal build `ceph-common` dan `cephadm` dengan versi yang dipatok dari repositori OBS hulu. OBS hanya menyimpan build terbarunya, sehingga build yang dipatok hilang saat OBS membangun ulang. Untuk menginstal dari salinan, taruh satu URL di baris pertama `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Mirror harus menyajikan repositori OBS tanpa modifikasi, karena pemeriksaan tanda tangan tetap aktif. Repositori yang ditandatangani ulang akan ditolak. Variabel lingkungan `REDIACC_CEPH_ZYPPER_MIRROR` mengalahkan file tersebut, dan nilai yang tidak valid diabaikan dengan satu baris log.

## Node klaster

Tidak ada yang perlu diketik di node klaster. `rdc repo up` menerapkan file di folder `manifests/` repositori ke namespace-nya. Untuk memakai `kubectl`, jalankan di workstation dengan kubeconfig klaster:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Alur kerja pengguna ada di [Kubernetes](/id/docs/kubernetes), yang dijalankan dengan `rdc cluster` dan perintah repositori.

## Terkait

- [Referensi Server](/id/docs/server-reference)
- [Platform Kubernetes](/id/docs/kubernetes-platform)
- [Penyiapan Mesin](/id/docs/setup)
