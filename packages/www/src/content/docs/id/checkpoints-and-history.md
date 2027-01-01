---
title: "Checkpoint dan riwayat"
description: "Apa yang disimpan checkpoint, cara membaca riwayat dan perubahan, cara kembali ke keadaan lama di salinan baru, dan berapa kuota paket yang dipakai setiap checkpoint."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: id
sourceHash: "895d77c23b59d58b"
---

# Checkpoint dan riwayat

**Checkpoint** adalah keadaan tersimpan dari seluruh repositori: aplikasi, database, dan filenya, sekaligus. `rdc repo commit` membuatnya dalam sekejap pada ukuran repositori berapa pun, karena checkpoint berbagi semua data yang tidak berubah dengan salinan kerja. Checkpoint memberi operator, atau agen AI yang bekerja untuknya, riwayat untuk dibaca, cara melihat apa yang berubah, dan cara aman untuk kembali.

## Apa itu checkpoint

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Salinan kerja harus dipasang, dan boleh sedang berjalan. Checkpoint mencatat pesan, penulis, waktu, dan checkpoint induknya, sehingga checkpoint membentuk sebuah riwayat. Salinan kerja terus berjalan tanpa perubahan. Perintah ini menampilkan GUID checkpoint dan mencatat di konfigurasi lokal tempat checkpoint itu berada.

Checkpoint bersifat hanya baca. Checkpoint tidak dapat dipasang atau dimulai, dan tidak ada yang dapat mengubahnya kemudian, sehingga menjadi titik kembali yang dapat diandalkan. Untuk menjalankan atau mengeditnya, lakukan checkout ke salinan baru (lihat [Kembali](#go-back)).

## Konsisten terhadap crash

Checkpoint dari aplikasi yang sedang berjalan bersifat crash-consistent: isinya sama dengan yang akan tersisa di disk setelah listrik mendadak padam. Database dengan journal atau write-ahead log (PostgreSQL, MySQL, SQLite, dan sebagian besar lainnya) pulih dari keadaan itu saat dimulai berikutnya, seperti setelah listrik padam. Data yang masih berada di memori aplikasi dan belum ditulis tidak ada dalam checkpoint. Agar tidak ada penulisan sama sekali, hentikan aplikasi dengan `rdc repo down` sebelum commit.

## Membaca riwayat

```bash
rdc repo log my-app:work
```

`log` menampilkan daftar checkpoint di balik sebuah salinan kerja, dari yang terbaru, beserta pesan, penulis, dan waktunya. Perintah ini hanya membaca catatan riwayat, sehingga tidak membuka kunci apa pun dan tetap cepat berapa pun jumlah checkpoint.

## Melihat apa yang berubah

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` menampilkan file yang ditambahkan, diubah, dihapus, atau diganti nama di antara dua keadaan yang berkaitan, misalnya checkpoint dan salinan kerja, atau dua checkpoint. Perintah ini bekerja tanpa membaca data repositori, sehingga biayanya mengikuti ukuran perubahan, bukan ukuran repositori. `--content <path>` menampilkan diff per baris dari satu file teks. Lihat [rdc repo diff](/id/docs/repo-diff) untuk semua opsi.

## Kembali

Kembali ke keadaan lama tidak pernah menimpa apa pun. `checkout` menyalin checkpoint ke salinan **baru** yang dapat ditulisi, sedangkan salinan kerja dan semua checkpoint tetap seperti semula:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Argumen pertama adalah nama branch pada salinan kerja (lihat [Nama branch](#branch-names)) atau, tanpa `--from`, GUID lengkap sebuah checkpoint, seperti yang ditampilkan `rdc repo commit` dan `rdc repo log`. Jika ditulis sebagai `<guid>@<machine>`, argumen itu juga menyebutkan mesin yang menyimpan checkpoint. Mulai salinan baru, periksa, lalu simpan atau hapus. Jika salinan itu harus menggantikan produksi, `rdc repo promote my-app:rollback-test` menjadikannya repositori produksi. Promote bersifat destruktif, karena menggantikan isi produksi, sehingga perintah ini mengubah repositori grand dan selalu meminta persetujuan, yaitu ketukan passkey jika konfigurasi berada di [Penyimpanan Konfigurasi](/id/docs/config-storage).

## Merge

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Merge sengaja hanya bekerja secara garis besar. Tanpa `--resolve`, tujuan mengambil seluruh keadaan sumber. Dengan `--resolve ours` atau `--resolve theirs`, file yang berubah di satu sisi diambil dari sisi itu, dan file yang berubah di kedua sisi diambil utuh dari sisi yang disebut flag. Tidak ada merge per baris dan tidak ada penanda konflik. Lihat [Menggabungkan dan membersihkan commit](/id/docs/repo-branching-merge).

## Membersihkan

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Tidak ada yang dihapus secara otomatis: tidak ada kebijakan retensi. Checkpoint memakai disk hanya untuk data yang berubah setelahnya, tetapi jumlahnya menumpuk, sehingga penyimpanan bertambah dengan setiap checkpoint sampai `gc` dijalankan. `gc` menghapus checkpoint yang tidak dicapai oleh nama branch mana pun maupun `HEAD`, dan hanya dengan `--apply`. Perintah ini tidak menyentuh apa yang telah digantikan oleh promote, yaitu entri yang bertanda `pre-promote-`.

## Nama branch

```bash
rdc repo branch my-app:work --branch before-migration
```

Nama branch menunjuk ke checkpoint terbaru dari sebuah salinan kerja, sehingga `checkout` dapat menyebutnya sebagai pengganti GUID. Nama branch, `HEAD`, dan catatan posisi sebelumnya berada di konfigurasi CLI lokal, bukan di mesin, sama seperti git memisahkan object dan ref. Saat checkpoint di-push ke mesin lain, yang terkirim adalah checkpoint-nya, bukan nama branch-nya.

## Untuk agen AI

[Server MCP](/id/docs/ai-agents-mcp) menawarkan operasi yang sama sebagai alat: `repo_commit`, `repo_log`, `repo_diff`, dan `repo_checkout`. Agen dapat membuat checkpoint sebelum langkah berisiko, membaca apa yang diubah pekerjaannya, dan memulai lagi dari checkpoint pada salinan baru, tanpa menyentuh produksi. Mengubah repositori produksi tetap ditolak kecuali manusia mengizinkannya; lihat [Keamanan agen AI](/id/docs/ai-agents-safety).

## Biaya sebuah checkpoint

Setiap checkpoint adalah repositori baru dengan lisensinya sendiri, begitu pula setiap checkout.

- **Dengan akun** (akun Free atau paket berbayar), setiap checkpoint dan setiap checkout memakai satu setup server dari kuota bulanan paket. [Batas paket](/id/docs/subscription-licensing) mencantumkan jumlah setup per bulan. Satu checkpoint memakai tepat satu setup, dan memperpanjang lisensinya kemudian tidak memakai setup.
- **Checkpoint tidak dihitung dalam batas repositori.** Batas tersebut hanya menghitung repositori asli, sehingga riwayat yang panjang tidak pernah membuat paket melampauinya.
- **Tanpa akun** (lisensi gratis), setiap checkpoint dan setiap checkout memakai salah satu dari 3 lisensi gratis yang boleh dimiliki sebuah mesin pada satu waktu, masing-masing berlaku selama 48 jam.

Kebutuhan akan lebih banyak checkpoint adalah salah satu alasan untuk pindah ke paket berbayar: kuota setup yang lebih besar mencukupi untuk sering membuat checkpoint, misalnya satu sebelum setiap proses agen.

**Terkait:** [Branching ala Git](/id/docs/repo-branching), [rdc repo diff](/id/docs/repo-diff), [Tutorial branching](/id/docs/tutorial-branching), [Keamanan agen AI](/id/docs/ai-agents-safety).
