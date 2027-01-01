---
title: Struktur Konfigurasi
description: File konfigurasi CLI, isi setiap bagiannya, dan cara mengeditnya dengan aman
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: id
sourceHash: "498de775a1d24bed"
---

# Struktur konfigurasi

Setiap konfigurasi adalah satu file JSON di `~/.config/rediacc/`. File default-nya `rediacc.json`, dan konfigurasi bernama memakai namanya sebagai nama file (`production.json`). Field dikelompokkan menurut fungsinya, dan `schemaVersion` di tingkat teratas (saat ini `3`) membuat CLI dapat menolak file yang tidak dipahaminya.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Bagian-bagian

| Bagian | Isi |
|---|---|
| `id`, `version` | UUID tetap dan penghitung yang naik setiap ada perubahan, dipakai untuk mendeteksi pengeditan bersamaan di penyimpanan konfigurasi |
| `defaults` | Nilai default yang tidak sensitif seperti `machine`, `language`, dan `universalUser` |
| `credentials` | Pasangan kunci SSH dan known hosts, serta token API DNS |
| `resources.machines` | Detail koneksi SSH per mesin |
| `resources.repositories` | GUID dan kunci disk setiap repositori |
| `resources.backupStrategies` | Jadwal, mode, retensi, dan tujuan |
| `infra` | Pengaturan sertifikat dan DNS |
| `encryption.mode` | `plaintext` (default) atau `master-password` |
| `remote` | Hanya ada jika konfigurasi disinkronkan ke [penyimpanan konfigurasi terenkripsi](/id/docs/config-storage) |

Dengan `master-password`, setiap rahasia dienkripsi satu per satu, dan permintaan kata sandi hanya muncul saat perintah membaca rahasia, sehingga `rdc machine list` tidak pernah memintanya.

## Mengedit dengan aman

Utamakan CLI daripada editor teks.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` mengubah satu nilai. Field sensitif memerlukan `--current`, yang membuktikan bahwa nilai lama diketahui.
- Rahasia tidak pernah ditulis di baris perintah. `-` membacanya dari stdin, sehingga rahasia tidak masuk ke riwayat shell dan daftar proses. Satu panggilan membaca satu nilai, karena itu `config field unset` menghapus nilai lama lebih dahulu, lalu `--current null` menyatakan bahwa tidak ada nilai. Nilai yang bukan rahasia, misalnya port, boleh tetap di baris perintah.
- `config edit` membuka editor untuk manusia dengan nilai sensitif disamarkan. `--dump` mencetak salinan hanya baca yang aman untuk skrip dan agen.
- `config audit` menampilkan setiap perubahan, penolakan, dan pengungkapan.

File ini menyimpan kunci SSH, kunci disk, dan token, sehingga ditulis dengan izin `0600`. Jangan pernah membagikannya atau memasukkannya ke commit. Field sensitif [disamarkan secara default](/id/docs/ai-agents-safety) dan hanya muncul dalam teks biasa dengan `--reveal` di terminal interaktif.

## Konfigurasi yang disinkronkan

Konfigurasi yang disinkronkan hanya mengirim konten terenkripsi, dan server menolak penulisan yang mencoba mengubah nilai sensitif tanpa membuktikan nilai lamanya, atau yang menghilangkan field terlindungi. Lihat [Keamanan Penyimpanan Konfigurasi](/id/docs/config-storage-security) dan [Model Keamanan](/id/docs/security-model).

## Terkait

- [Arsitektur](/id/docs/architecture)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Pendaftaran dan sinkronisasi](/id/docs/config-storage-sync)
