---
title: Integrasi SIEM
description: Arahkan peristiwa audit Rediacc ke Splunk, OpenSearch, Sentinel, atau SIEM lain yang kompatibel dengan OpenTelemetry, dan baca peristiwa yang sama di portal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: id
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integrasi SIEM

Setiap peristiwa tingkat akun (masuk, penyimpanan konfigurasi, lisensi) dan setiap operasi CLI tingkat mesin (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) disimpan di log audit server akun dan juga dikirim sebagai log record OpenTelemetry. OpenTelemetry Collector yang diarahkan ke server akun meneruskan record tersebut ke Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch, atau SIEM lain.

Deployment referensi collector ada di repositori publik di [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atribut record

Jenis peristiwa merupakan daftar tertutup, dan menambah satu jenis memerlukan perubahan kode yang dijaga oleh CI, sehingga penulis aturan dapat mengandalkan kosakatanya.

| Atribut | Arti |
|---|---|
| `event.domain` | Selalu `rediacc.audit`; gunakan sebagai filter untuk mengabaikan log lain |
| `event.name` | Jenis peristiwa, misalnya `cli.repo.up` |
| `event.source` | `cli`, `api`, `system`, dan seterusnya |
| `enduser.id` | Pengguna yang memulai |
| `organization.id`, `team.id` | Cakupan organisasi dan tim |
| `audit.data.*` | Detail operasi dalam bentuk rata (flattened) |

## Menyiapkan pipeline

1. Deploy collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Collector mendengarkan di `:4318` (OTLP melalui HTTP) dan secara default mencetak record ke outputnya sendiri, yang berguna untuk memeriksa pipeline terlebih dahulu.

2. Arahkan server akun ke collector dengan variabel lingkungan, lalu restart server. Server on-premise menetapkannya di lingkungan prosesnya.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Di `config.yaml`, hapus tanda komentar pada satu exporter dan gunakan sebagai pengganti `debug` di pipeline `logs`, lalu restart collector. File tersebut memuat contoh untuk OpenSearch, Splunk HEC, AWS CloudWatch Logs, dan Microsoft Sentinel (melalui exporter Azure Monitor). [Contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) apa pun yang menerima log juga dapat dipakai.

Kunci sensitif seperti kata sandi, token, dan rahasia disamarkan di collector sebelum diekspor.

## Aturan deteksi

Peristiwa ini cocok untuk aturan [Sigma](https://sigmahq.io), yang dikonversi oleh `sigma-cli` menjadi kueri native untuk setiap SIEM. Aturan berikut mencocokkan fork repositori yang gagal:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Keandalan

Pengiriman bersifat fire-and-forget. Gangguan pada collector tidak pernah memblokir atau menggagalkan permintaan Rediacc, dan setiap peristiwa tetap disimpan di log audit. Batching dan percobaan ulang di collector menutupi gangguan singkat.

## Kepatuhan

Pipeline audit adalah masukan untuk kontrol pencatatan akses dan pemantauan seperti GDPR Art. 30, SOC 2 CC6.1 dan CC7.2, PCI DSS Req 10, serta NIS2 Art. 21. Lini masa insiden, tenggat waktu, dan laporan bertahap adalah fitur terpisah ([Respons insiden](/id/docs/incident-response)).

## Audit konsol

**/account/console/audit** adalah tampilan di portal untuk tindakan yang dilakukan melalui konsol web, bagi pemilik dan admin. Halaman ini menjawab siapa menjalankan apa, dan merupakan pemeriksaan tercepat sebelum menghubungkan SIEM.

1. Baca catatannya: perintah yang dijalankan, penyimpanan konfigurasi dan kebijakan, verifikasi tambahan, dan pengungkapan, dari yang terbaru, dengan waktu, jenis, pelaku, target, dan detail. Pelaku berupa agen dan dukungan diberi tanda.
2. Filter berdasarkan jenis peristiwa atau ID pengguna pelaku, dan pilih **Muat lagi** untuk catatan yang lebih lama.
3. Periksa rantai hash. Setiap hari ditampilkan utuh, rusak, atau belum dipadatkan, dan catatan yang tidak dapat dibaca dihitung.

Organisasi dengan paket tanpa audit melihat pratinjau jumlah catatan harian dan tautan ke halaman langganan.

## Terkait

- [Pemantauan](/id/docs/monitoring)
- [Forensik](/id/docs/forensics)
- [Model keamanan](/id/docs/security-model)
