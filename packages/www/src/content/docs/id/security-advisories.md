---
title: Advisory Keamanan
description: Cara advisory keamanan sampai ke tim, cara paparan diperiksa, siapa yang menyetujui perbaikan, dan cara mengatur apa yang diterima.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: id
sourceHash: "07c071a3bfbb96a4"
---

# Advisory keamanan

Rediacc memantau sumber kerentanan publik, mengurasi entri yang penting, dan mengirimkannya ke setiap tim sebagai kasus. Sebuah kasus mencatat apakah kontainer tim terdampak, siapa yang menanganinya, serta perbaikan mana yang dipilih dan disetujui.

## Sumber dan feed terkurasi

- **Catatan sumber** berasal dari database OSV dan daftar CISA Known Exploited Vulnerabilities. Sumber yang tidak dapat dijangkau ditampilkan sebagai belum diambil sejak suatu waktu, tidak pernah sebagai bersih.
- **Advisory terkurasi** adalah entri yang diterbitkan Rediacc: komponen dan versi yang terdampak, probe paparan, prompt perbaikan, tingkat keparahan, dan penanda sudah dieksploitasi. Advisory tiba sebagai feed bertanda tangan, dan tanda tangan setiap entri diverifikasi sebelum dipakai.

Instalasi air-gapped mengimpor file feed dengan `rdc advisory import <file>`.

## Preferensi

Kartu **Advisory keamanan** di pengaturan menetapkan tingkat keparahan minimum, komponen yang dilewati, dan apakah siaran ingin diterima. Siaran dikirim ke semua tim karena keterdampakan belum diketahui sebelum diperiksa. Secara default siaran sampai ke pemilik dan admin tim, dan setiap pengguna dapat memilih untuk tidak menerimanya. Tim dengan label stack juga menerima advisory yang cocok ([Operasi Agentik](/id/docs/agentic-operations#stack-labels)).

## Papan kasus

`/account/advisories` menampilkan kasus sebuah tim beserta tingkat keparahan, status, repositori terdampak dan hasil pemeriksaannya, siapa yang memegang klaim, obrolan bersama, dan pertanyaan yang menunggu jawaban.

| Tindakan | Efek |
|---|---|
| **Periksa sekarang** | Menjalankan pemeriksaan paparan |
| **Perbaiki dengan AI** | Klik persetujuan yang menjalankan model pada penyedia milik anggota sendiri |
| **Klaim** | Menandai anggota sebagai yang mengerjakannya; anggota lain melihat pemegangnya dan bergabung ke obrolan |
| **Lewati**, **Tunda** | Menutup kasus dengan alasan, atau menyembunyikannya selama 1, 7, atau 30 hari |

## Pemeriksaan paparan

`rdc advisory check <advisory-id> [<repo-ref>...]` menjalankan probe advisory terhadap kontainer, tanpa memanggil model, dan memberi setiap kontainer satu hasil: terpapar, rentan tetapi tak terjangkau, tidak terdampak, atau tidak diketahui (tidak pernah dianggap aman). Lihat [Advisory keamanan: pemeriksaan dan perbaikan](/id/docs/security-advisories-fixes#exposure-check).

## Strategi perbaikan

[Strategi](/id/docs/security-advisories-fixes#strategies) sudah ditetapkan, masing-masing dengan kehilangan datanya yang disebutkan. Kartu pertanyaan yang menawarkannya masih direncanakan dan belum tersedia.

## Persetujuan

Saat ini asisten bekerja di obrolan kasus seperti di obrolan lain: asisten bertanya sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan ([Obrolan Asisten](/id/docs/ai-console#assistant-chat)). Direncanakan dan belum tersedia: admin tim menjawab strategi, cakupan persetujuan, dan setiap pilihan yang berisiko kehilangan data, dan jawaban pertama yang berlaku serta disimpan beserta nama penjawabnya.

Setelah hal itu tersedia, satu persetujuan mencakup satu langkah, semua langkah yang aman bagi data dari strategi terpilih pada satu repositori, strategi yang sama pada setiap repositori terdampak, atau izin tetap untuk langkah aman advisory tersebut pada repositori yang disebutkan. Persetujuan terikat pada rencana, sehingga rencana yang berbeda memerlukan persetujuan sendiri, dan kedaluwarsa setelah 24 jam. Langkah yang dapat menghilangkan data tidak pernah disetujui di muka: langkah itu bertanya saat dijalankan dan tidak ada izin tetap yang meloloskannya.

### Menyetujui dari peringatan

1. Buka peringatan, yang menuju `/account/approve/` beserta permintaannya.
2. Baca rencananya, yang ditampilkan sebelum apa pun ditanyakan.
3. Setujui dengan passkey yang terikat pada permintaan itu. Tanpa passkey, sesi yang sudah masuk dan verifikasi tambahan yang dipakai.

Halaman yang sama menyetujui perintah yang diajukan oleh CLI, dengan kode pencocokan. Setujui hanya jika kodenya cocok dengan kode yang ditampilkan di tempat perintah dijalankan. Permintaan yang kedaluwarsa tidak dapat disetujui.

## Kurasi (root)

`/account/admin/advisories` adalah halaman penulisan pada instalasi root. Halaman ini menampilkan catatan sumber, menyunting advisory terkurasi, menampilkan pratinjaunya terhadap fixture probe, serta menerbitkan atau menariknya. **Susun dengan AI** memakai kredit Rediacc. Penanda siaran membuka kasus untuk setiap tim.

## Terkait

- [Advisory keamanan: pemeriksaan dan perbaikan](/id/docs/security-advisories-fixes)
- [Operasi Agentik](/id/docs/agentic-operations)
- [Keamanan agen AI](/id/docs/ai-agents-safety)
