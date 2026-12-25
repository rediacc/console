---
title: Operasi Agentik
description: Temuan, pengawas tim, obrolan otomatis, label stack, dan Bagikan umpan balik di portal web Rediacc.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 14
language: id
sourceHash: "65ce84b8bfcd76de"
---

Operasi agentik mengubah masalah pada mesin tim menjadi pekerjaan yang dapat dilihat dan ditindaklanjuti oleh tim. Setiap masalah yang ditemukan pemeriksaan, misalnya kontainer yang berhenti atau pencadangan yang terlambat, membuka satu obrolan bersama. Advisory keamanan membuka kasus, dan obrolannya dimulai saat seorang anggota memilih **Perbaiki dengan AI**. Pemeriksaan yang menemukan masalah bersifat deterministik dan tidak memanggil model. Model hanya berjalan setelah seseorang mengklik.

## Temuan

Setiap masalah adalah temuan dengan sumber (advisory, health, backup, forensics, atau feedback), kode, tingkat keparahan (info, warning, error, atau critical), dan subjek. Status temuan adalah open, fixing, fixed, snoozed, atau dismissed. Temuan yang sudah hilang menandai obrolannya sebagai selesai, dan obrolan itu tetap disimpan.

Setiap kode dipetakan ke kelas perbaikan yang membatasi otonomi agen:

- **Auto-safe.** Perbaikan berisiko rendah seperti memulai ulang kontainer atau membersihkan image yang tidak terpakai. Perbaikan ini berjalan saat ada anggota tim yang hadir, dan juga di dalam [jendela waktu tanpa pengawasan](/id/docs/agentic-operations-unattended).
- **Auto-with-backup.** Hanya berjalan setelah snapshot berhasil dan setelah seseorang menjawab kartu pertanyaan.
- **Operator-only.** Obrolan menampilkan perintah persisnya dan tidak pernah menjalankannya.

Perbaikan advisory tidak pernah otomatis ([Advisory Keamanan](/id/docs/security-advisories)).

Server hanya menyimpan kode, tingkat keparahan, status, dan subjek dalam bentuk hash. Nama repositori, nama kontainer, dan baris log tetap berada di isi obrolan yang terenkripsi, dan hanya dapat dibaca setelah konfigurasi dibuka kuncinya. Kegagalan pencadangan datang sebagai kode alasan, dan rincian teks bebasnya dienkripsi di mesin.

## Mengaktifkan pengawas tim

1. Admin tim membuka pengaturan tim.
2. Atur interval pemeriksaan: nonaktif (default), 15 menit, 30 menit, 1 jam, atau 4 jam.

Pemeriksaan berjalan di browser satu anggota tim yang membuka konsol dan sudah membuka kuncinya. Tanpa anggota seperti itu, tidak ada yang berjalan. Dengan interval 1 jam, kontainer yang berhenti pada 09.10 membuka obrolan paling lambat pada 10.10. Pada satu waktu, hanya satu sesi yang kuncinya terbuka yang menjalankan pemeriksaan.

## Obrolan otomatis

Setiap temuan terbuka yang baru atau berubah membuka atau memperbarui satu obrolan, yang diawali teks deterministik seperti kontainer, kode keluar, dan baris log terakhir. Obrolan otomatis dibagikan dengan tim dan tercantum di bagian **Otomatis** pada riwayat obrolan, di atas Disematkan.

Balasan merupakan klik persetujuan yang menjalankan model pada penyedia AI yang sedang digunakan. Untuk perbaikan auto-safe, **Perbaiki** menandai temuan sebagai sedang diperbaiki untuk seluruh tim dan membuka obrolannya. Asisten bertanya kepada anggota sebelum beberapa langkah, sedangkan langkah lain dapat berjalan tanpa pertanyaan ([Obrolan asisten](/id/docs/ai-console#assistant-chat)).

## Label stack

Label stack menamai komponen yang dijalankan sebuah repositori, seperti nginx, postgres, atau php. Label ini mengarahkan peringatan keamanan ke tim yang tepat. Label disimpan tanpa enkripsi dan berasal dari daftar komponen yang tetap.

1. Pilih **Propose labels** (usulkan label) pada sebuah repositori. Percakapan agen yang singkat membaca file compose, image, dan proses yang sedang berjalan. Sebuah label memerlukan proses yang berjalan, lapisan image, atau paket terpasang sebagai bukti, dan setiap label membawa satu baris dari bukti itu.
2. Setujui, edit, atau tolak setiap label. Tidak ada yang disimpan sebelum itu.
3. Atau tambahkan dan hapus komponen dari daftar secara manual, tanpa agen.

## Bagikan umpan balik

**Bagikan umpan balik** ada di menu plus pada kotak penulisan pesan. Setelah eksekutor crash, giliran gagal, atau terjadi kesalahan halaman, obrolan juga menampilkan kartu yang menawarkannya, dan model tidak dipanggil sebelum kartu itu diklik. Agen mengajukan beberapa pertanyaan, lalu menyusun laporan dengan detail sensitif yang sudah disamarkan. Tidak ada yang dikirim sebelum draf disetujui.

Satu baris di bawah bilah obrolan berbunyi "Rediacc memakai AI dan bisa keliru." dan menaut ke halaman ini.

## Terkait

- [Jendela waktu tanpa pengawasan dan kunci mesin](/id/docs/agentic-operations-unattended)
- [Advisory Keamanan](/id/docs/security-advisories)
- [AI di Portal Web](/id/docs/ai-console)
