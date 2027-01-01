---
title: Log Audit untuk Tindakan Agen AI
description: Baca dan verifikasi log audit lokal yang membuat manipulasi terlihat dan mencatat setiap perubahan konfigurasi, penolakan, dan pengungkapan melalui rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: id
sourceHash: "e4ad9668090b51c9"
---

Setiap perubahan konfigurasi, setiap penolakan, dan setiap pemberian izin `--reveal` melalui `rdc` menulis satu baris ke log audit lokal. Setiap baris membawa hash dari baris sebelumnya, sehingga mengedit atau menghapus satu baris memutus rantai untuk semua baris sesudahnya. Log ini tidak pernah menyimpan nilai rahasia, sehingga aman dibagikan kepada peninjau keamanan atau dilampirkan pada laporan bug. Rantai ini punya batas: log ini adalah file di komputer tempat `rdc` berjalan, sehingga orang yang mengendalikan komputer itu tetap bisa mengganti seluruh filenya.

## Isi setiap baris

Setiap baris berupa JSON dengan waktu, pelaku (`human`, atau `agent` beserta sinyal yang mengidentifikasinya), perintah, path konfigurasi yang disentuh, hasil, dan hash baris sebelumnya. Hasilnya adalah `ok`, `refused` (dengan alasan), atau `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Log ini berada di direktori konfigurasi Rediacc milik pengguna, hanya dapat dibaca oleh pengguna tersebut, dan dirotasi pada 10 MB. Untuk organisasi yang memakai penyimpanan konfigurasi terenkripsi, server menyimpan rantai kedua per organisasi dan per hari.

## Membaca log

1. Tampilkan entri terbaru: `rdc config audit log --since 24h`.
2. Persempit berdasarkan path: `rdc config audit log --path '/credentials/*'`.
3. Tampilkan hanya tindakan agen: `rdc config audit log --actor agent`.
4. Ikuti entri baru secara langsung: `rdc config audit tail` (Ctrl+C menghentikannya).

## Memverifikasi rantai

Jalankan `rdc config audit verify`. Hasilnya menyatakan bahwa rantai utuh pada N entri, atau menunjukkan baris pertama tempat file diedit atau rusak.

## Yang tidak pernah ada di log

- Nilai rahasia dalam teks biasa, frasa sandi, token, dan kunci SSH.
- Nilai lama dan baru dari pemeriksaan `--current` yang gagal. Hanya awalan digest sepanjang 8 karakter yang muncul.

## Terkait

- [Keamanan Agen AI](/id/docs/ai-agents-safety)
- [Rahasia, penyamaran, dan fork](/id/docs/ai-agents-safety-secrets)
- [Model keamanan](/id/docs/security-model)
