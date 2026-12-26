---
title: Referensi Keluaran JSON
description: Referensi untuk amplop keluaran JSON rdc, field kesalahan, petunjuk tindakan berikutnya, dan keluaran dry run.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: id
sourceHash: "baed6a002b65c46c"
---

Setiap perintah `rdc` dapat mencetak hasilnya sebagai satu amplop JSON, sehingga skrip atau agen AI mengurai bentuk yang tetap, bukan teks. Keluaran beralih ke JSON dengan sendirinya ketika `rdc` berjalan tanpa terminal (melalui pipe, dalam subshell, atau dijalankan oleh agen). Tambahkan `--output json` (atau `-o json`) untuk memaksanya.

## Amplop

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Field | Tipe | Deskripsi |
|-------|------|-------------|
| `success` | boolean | Apakah perintah selesai |
| `command` | string | Path perintah lengkap, misalnya `repo up` |
| `data` | object, array, atau null | Muatan jika berhasil, `null` jika gagal |
| `errors` | array atau null | Objek kesalahan jika gagal, `null` jika berhasil |
| `warnings` | string[] | Peringatan yang tidak fatal |
| `metrics` | object | Metadata proses seperti `duration_ms` |

Untuk menghemat token, batasi muatan ke kunci yang dipilih dengan `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Kesalahan

Perintah yang gagal mengembalikan `success: false`, `data: null`, dan satu atau beberapa objek kesalahan.

| Field | Tipe | Deskripsi |
|-------|------|-------------|
| `code` | string | Kode stabil yang dapat dibaca mesin, misalnya `NOT_FOUND` |
| `message` | string | Deskripsi yang dapat dibaca manusia |
| `retryable` | boolean | Apakah perintah yang sama mungkin berhasil jika diulang |
| `guidance` | string | Petunjuk berupa teks bebas (bentuk lama; utamakan `next`) |
| `next` | object | Petunjuk terstruktur untuk tindakan berikutnya, hanya ada pada kesalahan yang cara pemulihannya sudah ditentukan |

Hanya `NETWORK_ERROR`, `RATE_LIMITED`, dan `API_ERROR` yang dapat diulang, begitu juga `REDIACC_RATE_LIMITED` dari server MCP yang di-hosting setelah jumlah detik yang disebut dalam pesannya. Kesalahan autentikasi, sumber daya tidak ditemukan, dan argumen tidak valid harus diperbaiki dulu.

### Kode dari panggilan alat MCP

Hasil alat MCP membawa kode kesalahan yang sama di `structuredContent.code`. Selain kode dari kontrak CLI, lapisan MCP memunculkan lima kodenya sendiri, dan server yang di-hosting menambahkan `REDIACC_RATE_LIMITED`.

| Kode | Arti |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Izin akses sudah kedaluwarsa. Hasilnya membawa `reauthUrl` untuk izin akses baru. |
| `REDIACC_GRANT_REVOKED` | Izin akses telah dicabut di akun. |
| `REDIACC_KEY_ROTATED` | Kunci konfigurasi dirotasi sejak izin akses dibuat, sehingga izin akses perlu diotorisasi ulang. |
| `POLICY_DENIED` | Opt-in atau batas atas kebijakan organisasi tidak mengizinkan alat tersebut. |
| `NEEDS_CONFIRMATION` | Panggilan memerlukan konfirmasi pengguna sebelum dijalankan. |
| `REDIACC_RATE_LIMITED` | Lebih dari 60 panggilan dalam satu menit atau lebih dari 5 panggilan sekaligus, untuk satu izin akses. Pesannya menyebutkan berapa detik harus menunggu. |

Eksekutor yang menjalankan perintah pengubah konfigurasi juga dapat menjawab `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED`, atau `AUDIT_UNAVAILABLE`, dan sesi yang hilang dari eksekutor menjawab `EXECUTOR_SESSION_UNKNOWN`. Lihat [Proxy & Eksekutor](/id/docs/proxy-and-executor).

### Petunjuk terstruktur untuk tindakan berikutnya

Untuk kesalahan seperti `PRECONDITION_MISMATCH`, `next` mencantumkan perintah persis yang perlu ditawarkan kepada pengguna. Agen meneruskan `next.options[].run` apa adanya dan tidak pernah mengarang perintah sendiri.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` adalah keputusan dalam satu baris, `next.options[]` memuat alternatifnya, dan setiap opsi memiliki `description` dan perintah `run`.

### Petunjuk kegagalan dan umpan balik

Setelah perintah gagal (kode keluar apa pun selain nol, kecuali kesalahan pemakaian), `rdc` mencetak `Unexpected? rdc feedback report --last` ke stderr. Dalam keluaran JSON, petunjuk yang sama ditambahkan ke `next.options[]`. Petunjuk ini tidak muncul untuk kesalahan pemakaian dan untuk perintah `rdc feedback` yang gagal. Mengatur `REDIACC_FEEDBACK_HINT=0` akan mematikannya.

`rdc feedback report` mencetak persis apa yang akan dikirim. Tidak ada yang dikirim sampai `--yes` diberikan atau seseorang mengonfirmasi.

## Dry run

Perintah berikut menerima `--dry-run` dan melaporkan apa yang akan terjadi dengan `"dryRun": true` di `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload`, dan `repo sync download`. Perintah lain yang menerimanya tercantum di `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Mengurai amplop

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Terkait

- [Keamanan Agen AI](/id/docs/ai-agents-safety)
- [Templat AGENTS.md](/id/docs/agents-md-template)
- [Penyiapan server MCP](/id/docs/ai-agents-mcp)
- [Server MCP jarak jauh](/id/docs/ai-agents-mcp-remote)
