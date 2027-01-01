---
title: Keamanan & Pagar Pengaman Agen AI
description: >-
  Cara Rediacc mencegah asisten coding AI membocorkan rahasia, menimpa
  kredensial, atau menaikkan hak akses: satu keputusan untuk semua antarmuka,
  opt-in ditambah batas atas kebijakan, dan log audit berantai hash.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: id
sourceHash: "deb45322557afc46"
---

Saat Claude Code, Cursor, Gemini CLI, Copilot CLI, atau asisten serupa menjalankan `rdc`, CLI mendeteksinya dan menerapkan aturan yang lebih ketat daripada untuk manusia di depan keyboard. Pagar pengaman tetap berlaku walaupun agen mencoba berdalih untuk melewatinya.

## Apa yang boleh dan tidak boleh dilakukan agen

- **Diizinkan:** membaca konfigurasi dengan rahasia disamarkan (`config show`, `config field get`), dan `config field set` jika hanya field publik yang berubah, atau jika `--current` yang benar disertakan.
- **Ditolak, dengan alternatif untuk manusia:** `--reveal` apa pun (gunakan `--digest`), dan `term connect <machine>` tanpa repositori (buat fork sebuah repositori lalu hubungkan ke fork tersebut).
- **Ditolak, tanpa pengecualian:** `config edit` dalam bentuk apa pun, `config field rotate`, memulihkan cadangan konfigurasi, dan `vault disable`. Begitu pula mengubah kebijakan, server akun, tautan ke penyimpanan konfigurasi, alamat penyedia AI, sumber modul penyedia cloud, atau path program yang dipasang rdc di mesin. Manusia melakukan hal-hal ini di terminal.
- **Ditolak tanpa opt-in:** mengubah repositori grand (produksi), mengubah siapa yang boleh login ke mesin (`config access`, `machine access`), serta operasi siklus hidup klaster atau datastore.

Setiap penolakan ditulis ke [log audit](/id/docs/ai-agents-safety-audit). Tidak ada jalur bagi agen untuk mengedit seluruh dokumen konfigurasi, karena konfigurasi memuat kunci disk setiap repositori.

## Cara agen dideteksi

CLI memperlakukan sebuah proses sebagai agen jika `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI`, atau `COPILOT_CLI` bernilai `1`, atau `CURSOR_TRACE_ID` diatur, di lingkungannya sendiri atau, di Linux, di lingkungan proses induk mana pun. Jadi agen yang menghapus variabelnya sendiri tetap terdeteksi. Deteksi tidak dapat dinonaktifkan, dan panggilan MCP jarak jauh selalu dihitung sebagai panggilan agen.

## Satu keputusan: opt-in dan batas atas kebijakan

CLI, kedua server MCP, `rdc --proxy`, dan konsol web memakai satu keputusan yang sama, sehingga semuanya menolak dan mengizinkan hal yang sama. Agen hanya bertindak jika kedua syarat terpenuhi.

1. **Batas atas kebijakan.** Kebijakan organisasi, yang dipersempit oleh kebijakan tim, menentukan perintah, mesin, dan repositori mana yang boleh dipakai pemanggil, serta apakah perubahan repositori grand dan operasi klaster diizinkan sama sekali. Tanpa catatan kebijakan, pemilik dan admin boleh bertindak dan anggota tidak. Melalui layanan perintah, perubahan pada aplikasi asli kemudian memerlukan passkey seseorang untuk satu langkah itu. Tidak ada AI terhubung yang melakukan perubahan semacam itu, begitu pula tugas yang berjalan tanpa orang. Hanya pemilik dan admin yang menulis kebijakan organisasi dari konfigurasi yang disimpan, admin tim juga dapat menulis kebijakan timnya, dan file konfigurasi lokal dapat membawa kebijakannya sendiri, yang oleh `rdc` hanya boleh diubah oleh manusia ([Model keamanan](/id/docs/security-model#policy)).
2. **Opt-in dari manusia.** Di dalam batas atas tersebut, manusia menyebutkan repositori grand atau klaster yang boleh diubah agen.
   - **Agen lokal:** ekspor `REDIACC_ALLOW_GRAND_REPO` (nama repositori, atau `*`) atau `REDIACC_ALLOW_CLUSTER_OPS` (nama klaster, atau `*`) di terminal, lalu jalankan agen. Variabel yang diatur agen di tengah sesi tidak dihitung.
   - **Agen jarak jauh:** opt-in merupakan bagian dari izin akses ([Server MCP jarak jauh](/id/docs/ai-agents-mcp-remote)).

Opt-in tidak pernah memperlebar batas atas. Fork tidak memerlukan opt-in, dan repositori yang tidak dapat dikenali CLI dianggap grand.

Pemeriksaan ini lebih lemah di Windows daripada di Linux dan macOS. Jika CLI tidak dapat memverifikasi sebuah opt-in, CLI menolaknya dan memberi tahu bahwa verifikasi tidak tersedia; menginstal ulang `rdc` akan memperbaikinya.

Perubahan destruktif pada repositori grand, seperti `repo delete`, tetap meminta konfirmasi lebih dulu: klien MCP menampilkan prompt, dan di CLI manusia menjalankan ulang perintah dengan `--confirm-grand <repo>`.

Setiap penolakan membawa kode kesalahan yang stabil seperti `POLICY_DENIED`, `GRAND_REPO_DENIED`, atau `AGENT_OPT_IN_MISSING`, sehingga skrip dapat menentukan langkah berdasarkan kode itu ([Keluaran JSON](/id/docs/ai-agents-json-output)).

## Batas model perilaku

Pagar pengaman ini bersifat perilaku, bukan kriptografis. Agen yang berjalan sebagai pengguna yang sama dengan pemilik file konfigurasi dapat membaca dan mengubah file itu secara langsung, termasuk kebijakan lokalnya. Untuk penegakan kriptografis, gunakan [penyimpanan konfigurasi terenkripsi](/id/docs/config-storage), di mana server menolak penulisan yang prasyarat `--current`-nya tidak cocok.

## Yang tidak diisolasi Rediacc

Pagar pengaman melindungi sumber daya milik Rediacc, bukan layanan pihak ketiga yang kredensialnya berada di dalam repositori. Fork menyalin disk induk, termasuk file `.env`. Lihat [Rahasia, penyamaran, dan fork](/id/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Terkait

- [Rahasia dan penyamaran](/id/docs/ai-agents-safety-secrets)
- [Log audit](/id/docs/ai-agents-safety-audit)
- [Penyiapan Server MCP](/id/docs/ai-agents-mcp)
- [Model keamanan](/id/docs/security-model)
