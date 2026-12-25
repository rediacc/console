---
title: Panduan Penyiapan Cursor
description: Konfigurasikan Cursor IDE agar bekerja dengan infrastruktur Rediacc memakai .cursorrules dan integrasi terminal.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 32
language: id
sourceHash: "edd35d6dee0db98a"
---

Singkatnya: `.cursorrules` memuat konteks Rediacc ke AI Cursor, dan lewat terminal AI itu dapat menjalankan perintah `rdc` di mesin Anda yang sebenarnya.

## Penyiapan Cepat

1. Instal CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`
2. Salin [templat AGENTS.md](/id/docs/agents-md-template) ke direktori root proyek Anda sebagai `.cursorrules`
3. Buka proyek di Cursor

Cursor membaca `.cursorrules` saat mulai berjalan. Perlu diingat: ada batas jendela konteks, jadi isi file ini dengan mesin dan repo Anda yang sebenarnya saja, bukan teks umum.

## Konfigurasi .cursorrules

Buat `.cursorrules` di direktori root proyek Anda dengan konteks infrastruktur Rediacc. Versi lengkapnya ada di [templat AGENTS.md](/id/docs/agents-md-template).

Bagian penting yang perlu dimasukkan:

- Nama alat CLI (`rdc`) dan instalasinya
- Perintah umum dengan flag `--output json`
- Gambaran arsitektur (isolasi repositori, daemon Docker)

## Integrasi Terminal

Cursor dapat menjalankan perintah `rdc` lewat terminal bawaannya. Pola yang umum:

### Memeriksa Status

Minta Cursor: *"Periksa status server produksi saya"*

Cursor menjalankan di terminal:
```bash
rdc machine status prod-1 -o json
```

### Menerapkan Perubahan

Minta Cursor: *"Deploy konfigurasi nextcloud yang sudah diperbarui"*

Cursor menjalankan di terminal:
```bash
rdc repo up nextcloud@prod-1 --yes
```

### Melihat Log

Minta Cursor: *"Tampilkan log terbaru kontainer mail"*

Cursor menjalankan di terminal:
```bash
rdc repo logs mail@prod-1 -c mail-postfix --lines 100
```

## Pengaturan Workspace

Untuk proyek tim, tambahkan pengaturan Cursor khusus Rediacc ke `.cursor/settings.json`:

```json
{
  "terminal.defaultProfile": "bash",
  "ai.customInstructions": "Use rdc CLI for all infrastructure operations. Always use --output json when parsing results."
}
```

## Tips

- Mode Composer di Cursor cocok untuk tugas infrastruktur yang terdiri dari beberapa langkah
- Gunakan `@terminal` di obrolan Cursor untuk merujuk keluaran terminal terbaru
- Perintah `rdc --help-all` memberi Cursor referensi perintah yang lengkap
- Gabungkan `.cursorrules` dengan file `CLAUDE.md` agar dapat dipakai oleh sebanyak mungkin alat AI
