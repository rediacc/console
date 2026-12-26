---
title: "Kanal Rilis"
description: "Perbedaan Edge dan Stable, serta kanal mana yang sebaiknya dipakai."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: id
sourceHash: "ae269d80d87b7991"
---

Rediacc mengirim pembaruan CLI lewat dua kanal, **Stable** dan **Edge**. Keduanya terhubung ke produk yang sama, sehingga akun, paket, dan batasnya identik di kanal mana pun. Kedua kanal hanya berbeda dalam seberapa cepat sebuah rilis sampai ke instalasi.

## Perbandingan kanal

| | Stable | Edge |
|---|---|---|
| **Frekuensi deployment** | Setelah 7 hari diuji di Edge | Setiap merge ke main |
| **Paling cocok untuk** | Produksi dan beban kerja berbayar | Akses awal dan evaluasi |
| **Konsekuensi** | Fitur terbaru datang hingga 7 hari lebih lambat | Kode lebih baru dan belum banyak diuji |
| **Paket, batas, akun, dan data** | Sama | Sama |

Edge adalah default: skrip instalasi dan `rdc update` memakainya kecuali sebuah kanal dipilih atau sudah tersimpan di konfigurasi. Produksi dan beban kerja berbayar memilih Stable. Hotfix kritis dapat dirilis ke Stable tanpa menunggu masa uji.

## Cara promosi bekerja

1. Setiap merge ke main langsung dirilis ke Edge.
2. Setelah 7 hari di Edge, rilis dipromosikan ke Stable.
3. Hotfix kritis dapat dikirim ke kedua kanal sekaligus.

Karena itu, Stable tertinggal dari Edge paling lama 7 hari, dan masa uji menangkap regresi sebelum sampai ke Stable.

## Satu produk, dua kanal

Akun berada di wilayah datanya (`eu.rediacc.cloud`, `us.rediacc.cloud`, atau `asia.rediacc.cloud`), kanal mana pun yang dipakai. Berganti kanal tidak pernah mengubah akun, datanya, atau langganannya. Lihat [Wilayah Data](/id/docs/data-regions).

## Berganti kanal

CLI memakai kanal yang dipilih saat instalasi. Perintah instalasi, penyiapan pengelola paket, dan tag Docker per kanal ada di [Instalasi](/id/docs/installation). Untuk mengganti kanal pada CLI yang sudah terpasang:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Kebijakan versi

Administrator root sebuah deployment menetapkan versi klien tertua yang diterima layanan di **/account/admin/version-policy**, sehingga sebuah rilis dapat dihentikan tanpa menunggu setiap instalasi diperbarui. Setiap jenis klien (CLI, desktop, dan web) memiliki barisnya sendiri.

1. **Add** dengan nama jenis klien, di samping **Add policy for:**, membuka baris baru untuk jenis klien yang belum memiliki kebijakan.
2. **Edit** menetapkan **Min Version**, yaitu batas versi yang di bawahnya klien ditolak layanan, dan **Warn Version**, yaitu batas versi yang di bawahnya klien diminta memperbarui.
3. **Save**, atau **Add** di baris baru, mencatat perubahan beserta waktu dan administrator yang membuatnya.

## Terkait

- [Instalasi](/id/docs/installation)
- [Wilayah Data](/id/docs/data-regions)
