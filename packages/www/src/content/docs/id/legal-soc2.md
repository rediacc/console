---
title: "Kepatuhan SOC 2"
description: "Cara log audit, alur perubahan, dan kontrol akses Rediacc mendukung bukti untuk Trust Services Criteria SOC 2."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: id
sourceHash: "b4bfa4f041eeec7f"
---

SOC 2 adalah kerangka atestasi dari AICPA. Auditor menguji apakah kontrol sebuah organisasi berfungsi terhadap lima Trust Services Criteria: keamanan, ketersediaan, integritas pemrosesan, kerahasiaan, dan privasi. Referensi: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc tidak memiliki laporan SOC 2 untuk alat self-hosted-nya dan tidak dapat membuat sebuah organisasi patuh. Rediacc menyediakan kontrol teknis dan bukti yang dapat diambil sebagai sampel oleh auditor.

## Pemetaan Kriteria

| Kriteria | Kemampuan Rediacc |
|----------|--------------------|
| Keamanan (CC6) | Enkripsi data tersimpan per repositori, akses mesin dengan kunci SSH, satu daemon Docker dan jaringan per repositori. Kredensial disimpan di konfigurasi pelanggan. |
| Ketersediaan (A1) | Cadangan terenkripsi dengan `rdc repo push` dan `rdc repo pull`, serta fork untuk rollback. Lihat [Tujuan Cadangan](/id/docs/backup-destinations). |
| Integritas pemrosesan (PI1) | Hook `up` dan `down` di Rediaccfile membuat deployment dapat diulang. `rdc repo admin validate` memeriksa integritas repositori. |
| Kerahasiaan (C1) | Enkripsi dan isolasi per repositori. Penyimpanan konfigurasi dienkripsi di klien, dan server hanya menyimpan ciphertext. |
| Privasi (P1-P8) | Data repositori tetap berada di mesin pelanggan, kecuali cadangan yang di-hosting, yang terenkripsi, serta apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI. Kredensial enkripsi disimpan di konfigurasi pelanggan. |

## Jejak Audit

Log audit mencatat:

- **Autentikasi.** Masuk, keluar, perubahan kata sandi, perubahan dua faktor, dan pencabutan sesi.
- **Otorisasi.** Pembuatan dan pencabutan token API, perubahan peran, dan keanggotaan tim.
- **Konfigurasi.** Push dan pull penyimpanan konfigurasi, pengelolaan anggota, dan kegagalan akses.
- **Lisensi.** Penerbitan lisensi dan perubahan langganan.
- **Operasi mesin.** Pembuatan, start, stop, dan penghapusan repositori, fork, push dan pull cadangan, sinkronisasi file, dan sesi terminal.

Admin organisasi memfilter berdasarkan jenis dan tanggal di halaman aktivitas portal dan mengekspor JSON untuk alat mereka sendiri. Lihat [Keamanan Akun](/id/docs/account-security).

## Manajemen Perubahan

Fork memberikan jalur perubahan yang dapat ditinjau dari keadaan produksi.

1. Fork repositori produksi dengan `rdc repo fork`.
2. Terapkan dan uji perubahan pada fork.
3. Promote fork dengan `rdc repo promote`.

Operasi mesin dicatat di log audit dengan stempel waktu dan identitas pelakunya. Langkah persetujuan dan peninjauan merupakan proses organisasi sendiri, karena log menunjukkan apa yang dilakukan, bukan apakah hal itu disetujui.

## Kontrol Akses

- **Mesin.** Autentikasi dengan kunci SSH.
- **Token API.** Izin terbatas cakupannya dan pengikatan IP opsional. Token dicabut saat seorang anggota keluar dari tim.
- **Repositori.** Akses ke satu repositori tidak memberikan akses ke repositori lain di mesin yang sama.
- **Penyimpanan konfigurasi.** Token yang berganti dan pencabutan anggota yang langsung berlaku. Lihat [Penyimpanan Konfigurasi](/id/docs/config-storage).

## Pengaturan Keamanan Organisasi

Pemilik dan admin mengatur kontrol ini untuk seluruh organisasi di halaman Keamanan organisasi pada portal. Ekspor kepatuhan di halaman itu memuat setiap pengaturan beserta nilai saat ini, nilainya pada setiap tingkat keamanan, dan kriteria di bawah, sehingga auditor dapat mengambil sampel ekspor dan membandingkannya dengan tabel ini. Lihat [Keamanan Organisasi](/id/docs/organization-security).

| Pengaturan | Kunci ekspor | Kriteria SOC 2 |
|---|---|---|
| Wajibkan dua faktor | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Tenggang dua faktor (hari) | `identity.twoFactorGraceDays` | CC6.1 |
| Batas tidak aktif sesi (menit) | `session.idleMinutes` | CC6.1 |
| Umur sesi (jam) | `session.absoluteHours` | CC6.1 |
| Maksimum token API (hari) | `token.apiMaxDays` | CC6.1, CC6.2 |
| Token API harus kedaluwarsa | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Maksimum izin agen (hari) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| AI yang terhubung tidak boleh meminta penghapusan aplikasi asli | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Maksimum jendela waktu tanpa pengawasan (jam) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Email keamanan wajib | `notice.mandatorySecurityMails` | CC7.2 |
| Domain undangan | `membership.inviteDomains` | CC6.2 |
| Maksimum kunci tidak aktif penyimpanan (menit) | `config.maxIdleLockMinutes` | CC6.1 |
| Maksimum jendela persetujuan (menit) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Izin berbahaya | `config.dangerousAllow` | CC6.3, CC8.1 |
| Undang ulang setelah kunci berubah | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Minimum verifikasi tambahan | `config.stepupMinimum` | CC6.1 |
| Mode AI dinonaktifkan | `console.aiModesDisabled` | CC6.3, CC8.1 |
| Masa berlaku pas SSH (hari) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Pengambilalihan repositori oleh organisasi lain | `repository.takeover` | CC6.2, CC6.3 |
| Keadaan paling terbuka saat salinan aplikasi dimulai | `exposure.copiesStart` | CC6.1, CC6.6 |
| Tutup setiap aplikasi secara otomatis saat ada celah kritis | `exposure.autoClose` | CC6.6, CC7.3 |
| Keadaan paling terbuka sebuah aplikasi (belum ditawarkan) | `exposure.appState` | CC6.6 |
| Wajibkan passkey untuk membuka kunci | `config.requirePasskey` | CC6.1 |
| Kunci persetujuan terpisah | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Isolasi tim | `config.teamIsolation` | CC6.1, CC6.3 |
| Kontak keamanan | `notice.securityContact` | CC7.3 |

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Model Keamanan](/id/docs/security-model)
- [Repositori](/id/docs/repositories)
