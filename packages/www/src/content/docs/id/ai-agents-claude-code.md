---
title: Panduan Penyiapan Claude Code
description: Panduan langkah demi langkah untuk mengonfigurasi Claude Code agar mengelola infrastruktur Rediacc secara otonom.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: id
sourceHash: "3202010b720b586d"
---

Claude Code bekerja dengan Rediacc melalui CLI `rdc`. Satu file proyek memberinya perintah dan aturan sekali saja, lalu CLI mengenali Claude Code sebagai agen dan menerapkan [pagar pengaman agen](/id/docs/ai-agents-safety): perubahan sensitif memerlukan `--current`, `rdc config edit` ditolak, dan repositori grand tetap tertutup kecuali seorang manusia mengizinkannya secara eksplisit.

## Penyiapan

1. Instal CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Salin [templat AGENTS.md](/id/docs/agents-md-template) ke root proyek sebagai `CLAUDE.md`.
3. Jalankan Claude Code di direktori proyek. Claude Code membaca `CLAUDE.md` saat mulai dan menyimpannya sebagai konteks.

`CLAUDE.md` minimal memerlukan operasi umum dan tiga aturan:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Izinkan lebih dulu perintah hanya baca

Claude Code meminta izin sebelum menjalankan `rdc`. Agar pemeriksaan hanya baca tidak memunculkan pertanyaan itu, izinkan pola berikut di pengaturan Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Jangan cantumkan `rdc repo up` dan `rdc repo delete` agar Claude Code selalu bertanya.

## Contoh tugas

Memeriksa mesin: minta status `prod-1`. Claude Code menjalankan `rdc machine status prod-1 -o json` dan membaca data mesin, repositori, kontainer, dan layanan.

Men-deploy repositori:

1. Minta agar `mail` di-deploy ke `prod-1`.
2. Claude Code melihat pratinjaunya dengan `rdc repo up mail@prod-1 --dry-run -o json`.
3. Setelah disetujui, Claude Code menjalankan `rdc repo up mail@prod-1 --yes`.

Mendiagnosis kontainer yang tidak sehat:

1. Claude Code menampilkan keadaan kontainer dengan `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Claude Code membaca log terbaru dengan `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sinkronisasi file: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` menampilkan pratinjau, dan perintah yang sama tanpa `--dry-run` mentransfer file.

## Tips

- Claude Code berjalan tanpa terminal, sehingga keluarannya sudah berupa JSON dan `-o json` bersifat opsional.
- `rdc --help-all` memungkinkan Claude Code menemukan semua perintah.
- `--fields` menjaga pemakaian konteks tetap rendah jika hanya beberapa kunci yang diperlukan.
- Saat suatu prasyarat tidak terpenuhi, Claude Code meneruskan perintah di kolom `next.options[].run` pada pesan kesalahan kepada pengguna.

## Terkait

- [Keamanan Agen AI](/id/docs/ai-agents-safety)
- [Penyiapan server MCP](/id/docs/ai-agents-mcp)
- [Referensi Keluaran JSON](/id/docs/ai-agents-json-output)
