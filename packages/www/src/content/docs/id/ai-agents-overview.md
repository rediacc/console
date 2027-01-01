---
title: Ikhtisar Integrasi Agen AI
description: "Cara Claude Code, Cursor, dan Cline mengelola infrastruktur Rediacc melalui rdc: keluaran JSON, introspeksi agen, dan pagar pengaman."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: id
sourceHash: "4c3c7484defc7ea3"
---

Terus terang, `rdc` memang dirancang untuk mengenali agen. Claude Code, Cursor, Cline: asisten AI apa pun yang memanggil `rdc` di subshell mendapat keluaran JSON terstruktur, kesalahan yang dapat dibaca mesin, dan pagar pengaman yang Anda perlukan untuk pengelolaan infrastruktur Rediacc secara otonom. Berikut cara kerja integrasinya.

## Mengapa Self-Hosted + Agen AI

Arsitektur Rediacc cocok untuk agen:

- **Mengutamakan CLI**: Setiap operasi adalah perintah `rdc`, tanpa perlu GUI
- **Berbasis SSH**: Protokol yang paling dikenal agen dari data latihnya
- **Keluaran JSON**: Semua perintah mendukung `--output json` dengan amplop yang konsisten
- **Isolasi Docker**: Setiap repositori mendapat daemon dan network namespace sendiri
- **Dapat dibuat skrip**: `--yes` melewati konfirmasi, `--dry-run` menampilkan pratinjau operasi destruktif

## Pendekatan Integrasi

### 1. Templat AGENTS.md / CLAUDE.md

Cara tercepat untuk memulai. Salin [templat AGENTS.md](/id/docs/agents-md-template) kami ke root proyek Anda:

- `CLAUDE.md` untuk Claude Code
- `.cursorrules` untuk Cursor
- `.windsurfrules` untuk Windsurf

Letakkan di sana, dan agen mendapat referensi perintah lengkap, konteks arsitektur, serta konvensi yang dibutuhkan untuk bekerja tanpa menebak.

### 2. Alur Keluaran JSON

Saat agen memanggil `rdc` di subshell, keluaran otomatis beralih ke JSON (deteksi non-TTY). Setiap respons JSON memakai amplop yang konsisten:

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

Respons kesalahan menyertakan field `retryable` dan `guidance`:

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## Flag Penting untuk Agen

| Flag | Kegunaan |
|------|---------|
| `--output json` / `-o json` | Keluaran JSON yang dapat dibaca mesin |
| `--yes` / `-y` | Lewati konfirmasi interaktif |
| `--quiet` / `-q` | Sembunyikan keluaran informasi di stderr |
| `--fields name,status` | Batasi keluaran ke field tertentu |
| `--dry-run` | Pratinjau operasi destruktif tanpa menjalankannya |

## Keamanan & Pagar Pengaman

CLI tidak memperlakukan agen sama seperti manusia di terminal. Operasi sensitif memerlukan bukti keadaan saat ini (flag `--current`), pengeditan seluruh konfigurasi ditolak tanpa bisa dikesampingkan, dan setiap penolakan dicatat di log audit. Referensi [Keamanan & Pagar Pengaman Agen AI](/id/docs/ai-agents-safety) memuat tabel firewall lengkap, model knowledge-gate, aturan opt-in DAN batas atas kebijakan, serta log audit berantai hash.

## Langkah Berikutnya

- [Keamanan & Pagar Pengaman Agen AI](/id/docs/ai-agents-safety): apa yang boleh dan tidak boleh dilakukan agen, knowledge-gate, log audit
- [Panduan Penyiapan Claude Code](/id/docs/ai-agents-claude-code): konfigurasi Claude Code langkah demi langkah
- [Panduan Penyiapan Cursor](/id/docs/ai-agents-cursor): integrasi Cursor IDE
- [Referensi Keluaran JSON](/id/docs/ai-agents-json-output): dokumentasi lengkap keluaran JSON
- [Templat AGENTS.md](/id/docs/agents-md-template): templat konfigurasi agen siap salin
