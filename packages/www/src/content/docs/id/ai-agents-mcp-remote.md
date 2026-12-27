---
title: Server MCP Jarak Jauh
description: "Hubungkan claude.ai tanpa memasang apa pun di komputer: server MCP jarak jauh, cara masuk, apa yang dibolehkan izin akses, masa berlaku token, wilayah, dan batas."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: id
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Untuk menghubungkan claude.ai atau aplikasi AI serupa, buat izin akses di portal, berikan URL-nya kepada aplikasi, lalu masuk. Tidak ada yang perlu dipasang di komputer. Server MCP jarak jauh memungkinkan agen menjangkau satu konfigurasi tanpa `rdc` terpasang di mesin agen. Setiap agen terhubung ke URL sebuah izin akses, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Izin akses menyebutkan satu konfigurasi, waktu kedaluwarsa, dan cakupan: tanda hanya baca, daftar alat yang diizinkan, serta pola nama mesin dan repositori. Panggilan alat berjalan di eksekutor organisasi. Eksekutor yang di-hosting Rediacc membuka di memori kerjanya mesin dan repositori dari izin akses beserta rahasianya, serta kunci SSH dan pengaturan konfigurasi. Eksekutor dapat membiarkannya terbuka di antara panggilan sampai izin akses berakhir ([detail](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Menghubungkan agen

1. Buat izin akses untuk konfigurasi tersebut di portal akun, lalu salin URL-nya.
2. Tambahkan URL itu ke klien MCP.
3. Masuk saat klien memintanya (OAuth), atau kirim token bearer agen milik izin akses.

Kedua bentuk kredensial mengidentifikasi izin akses. ID izin akses di dalam URL hanya menunjukkan izin akses mana yang dimaksud.

| Bentuk | Penggunaan | Dikirim sebagai |
|---|---|---|
| Token akses OAuth | Klien interaktif seperti claude.ai | `Authorization: Bearer <token>` |
| Bearer agen `rmcp_<grantId>.<secret>` | Agen headless | `Authorization: Bearer` atau `x-api-key` |

Kredensial di query string ditolak dengan 400. Token OAuth yang tidak ada, kedaluwarsa, atau diterbitkan untuk izin akses lain mendapat 401 dengan header `WWW-Authenticate` yang menunjuk ke dokumen protected-resource milik izin akses tersebut, sehingga klien memperbarui token atau masuk lagi. Izin akses yang tidak dikenal, rahasia yang salah, dan bearer untuk izin akses lain semuanya mendapat 401 polos yang sama.

## OAuth

Server ini adalah server otorisasi OAuth 2.1 dengan PKCE (hanya S256). Klien mendaftar melalui Client ID Metadata Document atau pendaftaran klien dinamis. Discovery dimulai di `/.well-known/oauth-authorization-server` dan, per izin akses, di `/.well-known/oauth-protected-resource/g/<grantId>`.

Klien mengirim `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Otorisasi hanya selesai untuk izin akses yang disebut oleh resource, dan token hanya berfungsi di URL izin akses tersebut.

| Token | Masa berlaku |
|---|---|
| Token akses | Yang lebih singkat antara 1 jam dan sisa waktu izin akses |
| Token penyegaran | Yang lebih singkat antara 30 hari dan sisa waktu izin akses |

Token tidak pernah berlaku lebih lama daripada izin aksesnya. Token penyegaran selalu diganti setelah dipakai, dan memakai satu token dua kali akan mencabut sesi OAuth izin akses tersebut.

## Cakupan

Izin akses hanya melayani satu konfigurasi yang disebutkannya. Panggilan alat yang menyebut konfigurasi lain ditolak dengan `REDIACC_GRANT_SCOPE` sebelum apa pun dijalankan. Pengguna dengan beberapa konfigurasi mengotorisasi satu izin akses per konfigurasi. Alat di luar daftar yang diizinkan, atau alat tulis pada izin akses hanya baca, tidak muncul di daftar alat dan ditolak saat dipanggil.

Agen yang boleh bekerja pada aplikasi asli tetap memerlukan persetujuan untuk setiap perubahan. Agen menampilkan sebuah tautan dan kode kepada orang yang membuat izin akses, lalu orang itu menyetujui perintah yang persis tersebut dengan passkey-nya. Perubahan pada salinan tidak memerlukan persetujuan.

Menghapus aplikasi asli memerlukan lebih dari itu. Saat membuat izin akses, seseorang dapat mencentang bahwa agen boleh meminta penghapusan kepadanya. Setiap kali, ia lalu melihat halaman tersendiri, mengonfirmasi dengan passkey-nya, dan mengetik nama aplikasi. Saat dihapus, aplikasi langsung berhenti, dan mesin menyimpan disknya minimal tujuh hari. Sampai saat itu `rdc repo undelete` mengembalikannya dan `rdc repo up` menjalankannya; halaman mesinnya di portal mencantumkannya di bawah “Terhapus”. Setelah itu, hanya cadangan yang dapat mengembalikannya, jika ada. Izin akses tanpa centang itu tidak pernah menghapus aplikasi asli, dan organisasi dapat melarangnya untuk semua anggotanya. Di server yang di-host sendiri, centang ini tidak ada, dan tidak ada agen terhubung yang menghapus aplikasi asli.

## Wilayah

ID izin akses diawali wilayahnya, misalnya `eu_`. Permintaan untuk izin akses itu di server wilayah lain dijawab dengan 421 dan URL yang benar:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Izin akses kedaluwarsa dan batas

Izin akses yang kedaluwarsa, dicabut, atau kehilangan kuncinya karena rotasi kunci konfigurasi masih menjawab `initialize` dan daftar alat. Setiap panggilan alat lalu mengembalikan `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED`, atau `REDIACC_KEY_ROTATED` dengan `reauthUrl` yang dibuka pengguna untuk melakukan otorisasi ulang.

Setiap izin akses memperbolehkan 60 panggilan per menit dan 5 panggilan yang sedang berjalan. Panggilan yang melampaui salah satu batas mengembalikan `REDIACC_RATE_LIMITED` dengan `retryAfterSeconds`.

## Terkait

- [Penyiapan Server MCP](/id/docs/ai-agents-mcp)
- [Referensi alat](/id/docs/ai-agents-mcp-tools)
- [Keamanan Agen AI](/id/docs/ai-agents-safety)
