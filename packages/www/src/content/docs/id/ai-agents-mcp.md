---
title: Penyiapan Server MCP
description: Hubungkan agen AI ke infrastruktur Rediacc dengan server Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: id
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) memungkinkan agen AI memanggil operasi `rdc` sebagai alat, bukan mengetik perintah shell. Rediacc menawarkan dua server MCP yang berasal dari satu registri alat: server lokal yang berjalan di mesin pengguna, dan server jarak jauh yang melayani satu izin akses per agen.

| Server | Transport | Dimulai dengan | Alat |
|---|---|---|---|
| Lokal | stdio | `rdc mcp serve`, dijalankan oleh agen | Semua alat |
| Jarak jauh | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Semua kecuali [alat khusus lokal](/id/docs/ai-agents-mcp-tools#local-only-tools) |

Server lokal memerlukan `rdc` yang sudah terpasang dan dikonfigurasi dengan sedikitnya satu mesin. Server jarak jauh memerlukan izin akses pada sebuah konfigurasi.

## Server lokal

`rdc mcp serve` memulai server MCP melalui stdio. Agen menjalankannya sebagai subproses, dan setiap pemanggilan alat menjalankan perintah `rdc` yang sesuai dengan konfigurasi dan kunci SSH yang ada. Tidak ada yang disimpan antarpemanggilan.

### Claude Code

1. Tambahkan server ke `.mcp.json` milik proyek:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Untuk memakai konfigurasi bernama, tambahkan `"--config", "production"` ke `args`.
3. Mulai ulang Claude Code agar server dimuat.

### Cursor

1. Buka Settings, lalu MCP Servers, lalu Add Server.
2. Isi nama dengan `rdc`, perintah dengan `rdc mcp serve`, dan transport dengan stdio.

### Opsi

| Opsi | Default | Deskripsi |
|--------|---------|-------------|
| `--config <name>` | Konfigurasi default | Konfigurasi bernama untuk setiap perintah |
| `--timeout <ms>` | `120000` | Batas waktu perintah dalam milidetik |

Perintah yang berjalan melampaui batas waktunya mengembalikan pegangan pekerjaan (job handle). Agen mengikutinya dengan `job_wait` dan `job_logs` sampai pekerjaan selesai.

## Server jarak jauh

Satu server MCP berjalan per wilayah. Setiap agen terhubung ke URL satu izin akses, yang menyebutkan konfigurasi, masa berlaku, dan cakupan: penanda hanya baca, daftar alat yang diizinkan, serta pola nama mesin dan repositori. Klien interaktif seperti claude.ai masuk dengan OAuth, dan agen tanpa browser mengirim token bearer agen. Kredensial, masa berlaku token, wilayah, dan batas laju ada di [Server MCP jarak jauh](/id/docs/ai-agents-mcp-remote).

## Alat

[Referensi alat](/id/docs/ai-agents-mcp-tools) memuat setiap alat beserta deskripsinya dan apakah alat itu bersifat merusak, ditambah contoh percakapan.

Saat agen terhubung, server mengirim pengantar singkat: apa itu repositori asli dan apa itu fork, apa yang boleh dilakukan koneksi ini, dan apa yang harus dilakukan setelah penolakan. Alat `help` mencari di semua perintah `rdc` dan dokumentasi bahasa Inggris. Jawabannya berisi baris perintah yang tepat, alat yang menjalankannya jika ada, dan halaman dokumentasinya. Setiap koneksi memilikinya, dan alat ini tidak mengubah apa pun.

Beberapa aplikasi AI memuat semua alat dari sebuah server sekaligus. Untuk aplikasi seperti itu, pilih **Isikan 20 alat terpenting** saat membuat izin akses. Aplikasi yang mencari alat saat membutuhkannya bekerja paling baik dengan daftar lengkap.

Pemanggilan yang ditolak menyebutkan apa yang kurang dan, jika ada yang dapat dilakukan manusia, menyebutkan perintah atau halamannya.

## Keamanan

Repositori grand (asli) tetap tertutup bagi agen kecuali seorang manusia memberi persetujuan sebelum agen dimulai, dan hanya jika kebijakan organisasi mengizinkannya. Fork tidak memerlukan persetujuan.

1. Ekspor persetujuan itu di terminal sebelum menjalankan agen yang menjadi host server:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Jalankan agen dari terminal yang sama.

Variabel yang diatur agen di tengah sesi tidak dihitung. Rahasia per repositori dapat dibaca sebagai digest tetapi tidak pernah dapat ditulis melalui MCP: agen meneruskan perintah dari field `next.options[].run` dalam pesan kesalahan kepada manusia. Lihat [Keamanan Agen AI](/id/docs/ai-agents-safety) dan [Rahasia repositori](/id/docs/repositories-secrets).

Teks yang dibaca agen, seperti file atau log, dapat berisi instruksi yang ditulis orang lain. Di dalam fork, agen dapat mengikutinya tanpa ada orang yang ditanya, dan fork berisi salinan data dari repositori asli. Untuk agen yang membaca file dari sumber yang tidak tepercaya, gunakan server jarak jauh dengan izin akses hanya baca. Server itu menolak setiap perubahan, dan agen tidak dapat menjalankan perintahnya sendiri di dalam repositori. Agen dapat memulai pemeriksaan kesehatan milik repositori itu sendiri.

## Terkait

- [Keamanan Agen AI](/id/docs/ai-agents-safety)
- [Penyiapan Claude Code](/id/docs/ai-agents-claude-code)
- [Referensi Keluaran JSON](/id/docs/ai-agents-json-output)
