---
title: "Kepatuhan ISO 27001"
description: "Bagaimana Rediacc dipetakan ke kontrol Annex A ISO 27001 untuk pengelolaan aset, kriptografi, pencadangan, pencatatan log, dan keamanan jaringan."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: id
sourceHash: "086627cc925428f5"
---

ISO/IEC 27001:2022 adalah standar internasional untuk sistem manajemen keamanan informasi (ISMS). Referensi: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc adalah salah satu komponen kontrol teknis dalam sebuah ISMS. Rediacc tidak mencakup semua kontrol dan tidak menyertifikasi organisasi. Tabel berikut memetakan kontrol yang didukungnya.

## Pemetaan Annex A

Edisi 2022 mengelompokkan Annex A menjadi kontrol organisasi, orang, fisik, dan teknologi. Label di bawah ini menyebut topik kontrolnya.

| Topik kontrol | Kemampuan Rediacc |
|---------------|--------------------|
| Inventaris aset | Setiap repositori memiliki GUID unik. `rdc machine status <machine> --repositories` menampilkan repositori di sebuah mesin. |
| Kriptografi | Setiap repositori dienkripsi saat disimpan dengan kuncinya sendiri. Operasi jarak jauh berjalan melalui SSH. Penyimpanan konfigurasi dienkripsi di klien. |
| Kontrol akses | Kunci SSH, token API dengan pengikatan IP dan pembatasan cakupan tim, autentikasi dua faktor opsional. |
| Pencadangan | `rdc repo push` dan `rdc repo pull` ke tujuan terenkripsi. `rdc repo admin validate` memeriksa integritas. Lihat [Tujuan Cadangan](/id/docs/backup-destinations). |
| Pencatatan log dan pemantauan | Log audit mencatat autentikasi, token API, penyimpanan konfigurasi, lisensi, dan operasi mesin. `rdc machine status` menampilkan kesehatan mesin. |
| Keamanan jaringan | Satu daemon Docker dan jaringan per repositori, sehingga repositori tidak saling berkomunikasi. |
| Pengembangan yang aman | Fork menyediakan lingkungan uji yang setara dengan produksi. Fork tetap memuat data produksi kecuali disanitasi. |

## Pengelolaan Aset

Setiap repositori adalah aset tersendiri:

- Repositori mendapat GUID saat dibuat.
- `rdc machine status <machine> --repositories` menampilkan repositori per mesin.
- Hubungan fork mencatat asal lingkungan yang dikloning.

## Manajemen Perubahan

Alur kerja fork cocok dengan proses perubahan:

1. **Fork.** `rdc repo fork` menyalin repositori produksi.
2. **Uji.** Terapkan dan validasi perubahan pada fork.
3. **Promote.** `rdc repo promote` menukar fork itu menjadi produksi.
4. **Audit.** Log audit mencatat setiap operasi beserta stempel waktu dan identitas pelakunya.

Log audit menunjukkan apa yang dilakukan, bukan apakah perubahan itu disetujui. Persetujuan tetap berada dalam proses organisasi sendiri.

## Pemantauan

- Ekspor log audit mendukung tinjauan keamanan berkala.
- `rdc machine status <machine> --system` menampilkan kesehatan mesin.
- `rdc repo admin validate` memverifikasi integritas repositori setelah mesin mati mendadak atau setelah pencadangan.

## Pengaturan Keamanan Organisasi

Pemilik dan admin menetapkan kontrol berikut untuk seluruh organisasi di halaman **Keamanan organisasi** pada portal. **Ekspor kepatuhan** di halaman itu mencantumkan setiap pengaturan dengan nilai saat ini, nilainya pada setiap tingkat keamanan, dan kontrol Annex A di bawah ini, sehingga auditor dapat mencocokkan sampel ekspor dengan tabel ini. Lihat [Keamanan Organisasi](/id/docs/organization-security).

| Pengaturan | Kunci ekspor | Kontrol Annex A |
|---|---|---|
| Wajibkan dua faktor | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Tenggang dua faktor (hari) | `identity.twoFactorGraceDays` | A.8.5 |
| Batas tidak aktif sesi (menit) | `session.idleMinutes` | A.8.5 |
| Umur sesi (jam) | `session.absoluteHours` | A.8.5 |
| Maksimum token API (hari) | `token.apiMaxDays` | A.5.17, A.8.5 |
| Token API harus kedaluwarsa | `token.apiExpiryRequired` | A.5.18 |
| Maksimum izin agen (hari) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| AI yang terhubung tidak boleh meminta penghapusan aplikasi asli | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Maksimum jendela waktu tanpa pengawasan (jam) | `console.unattendedMaxHours` | A.8.2 |
| Email keamanan wajib | `notice.mandatorySecurityMails` | A.8.15 |
| Domain undangan | `membership.inviteDomains` | A.5.16 |
| Maksimum kunci tidak aktif penyimpanan (menit) | `config.maxIdleLockMinutes` | A.8.5 |
| Maksimum jendela persetujuan (menit) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Izin berbahaya | `config.dangerousAllow` | A.8.2 |
| Undang ulang setelah kunci berubah | `config.reinviteAfterKeyChange` | A.5.18 |
| Minimum verifikasi tambahan | `config.stepupMinimum` | A.5.17, A.8.5 |
| Mode AI dinonaktifkan | `console.aiModesDisabled` | A.8.2 |
| Masa berlaku pas SSH (hari) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Pengambilalihan repositori oleh organisasi lain | `repository.takeover` | A.5.15, A.5.18 |
| Keadaan paling terbuka saat salinan aplikasi dimulai | `exposure.copiesStart` | A.5.15 |
| Tutup setiap aplikasi secara otomatis saat ada celah kritis | `exposure.autoClose` | A.8.16 |
| Keadaan paling terbuka sebuah aplikasi (belum ditawarkan) | `exposure.appState` | A.5.15 |
| Wajibkan passkey untuk membuka kunci | `config.requirePasskey` | A.8.5 |
| Kunci persetujuan terpisah | `config.requireSeparateApprovalKey` | A.8.2 |
| Isolasi tim | `config.teamIsolation` | A.5.15 |
| Kontak keamanan | `notice.securityContact` | A.5.24 |

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Arsitektur](/id/docs/architecture)
- [Repositori](/id/docs/repositories)
