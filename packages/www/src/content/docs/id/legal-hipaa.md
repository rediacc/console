---
title: "Kepatuhan HIPAA"
description: "Bagaimana arsitektur enkripsi dan isolasi Rediacc dipetakan ke persyaratan pengamanan HIPAA untuk melindungi informasi kesehatan."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: id
sourceHash: "25d5c42c279aecac"
---

Health Insurance Portability and Accountability Act (HIPAA) menetapkan standar AS untuk melindungi protected health information (PHI, informasi kesehatan yang dilindungi) yang dipegang oleh covered entity dan business associate mereka. Teks lengkap: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc menyediakan pengamanan teknis. Kepatuhan HIPAA juga memerlukan kebijakan, analisis risiko, pelatihan, dan perjanjian yang tidak disediakan perangkat lunak mana pun.

## Pengamanan teknis

| Persyaratan | Rujukan | Kemampuan Rediacc |
|-------------|-----------|--------------------|
| Kontrol akses | 45 CFR 164.312(a) | Autentikasi kunci SSH, token API dengan cakupan terbatas dan pengikatan IP, isolasi antarrepositori. |
| Kontrol audit | 45 CFR 164.312(b) | Log audit mencakup autentikasi, token API, penyimpanan konfigurasi, lisensi, dan operasi mesin, dengan peninjauan per pengguna dan per tim serta ekspor JSON. |
| Integritas | 45 CFR 164.312(c) | Fork menyimpan salinan data asli sebelum ada perubahan. `rdc repo admin validate` memeriksa repositori terenkripsi, sistem filenya, dan konfigurasinya. |
| Enkripsi | 45 CFR 164.312(a)(2)(iv) | Setiap repositori dienkripsi saat tersimpan dengan kuncinya sendiri. Penyimpanan konfigurasi dienkripsi di sisi klien. |
| Keamanan transmisi | 45 CFR 164.312(e) | Operasi jarak jauh berjalan lewat SSH, dan pencadangan mentransfer volume terenkripsi. |

## Pengamanan administratif dan fisik

| Persyaratan | Kemampuan Rediacc |
|-------------|--------------------|
| Akses tenaga kerja | Token API dengan cakupan terbatas dan akses berbasis tim, dengan token dicabut saat anggota dikeluarkan dari tim. |
| Insiden keamanan | Log audit mencatat siapa melakukan apa untuk operasi yang dicakupnya. Catatan aliran untuk paket berbayar, yang menunjukkan volume dan tujuan, bukan isinya, direncanakan dan belum tersedia pada akun yang di-hosting Rediacc. Tidak ada laporan khusus HIPAA yang dibuat. |
| Perencanaan kontingensi | Pencadangan terenkripsi ke banyak tujuan dengan `rdc repo push` dan `rdc repo pull`, serta fork untuk pemulihan. |
| Keamanan fasilitas dan perangkat | Pelanggan menguasai mesinnya. Repositori yang tidak dipasang adalah volume terenkripsi yang tidak dapat dibaca tanpa kredensial. |

## Business Associate Agreement

Perangkat lunak Rediacc berjalan di infrastruktur pelanggan. Data repositori tidak melewati sistem Rediacc, kecuali cadangan yang di-hosting, yang dienkripsi dengan kunci yang dipegang pelanggan, serta apa yang dibaca [layanan perintah yang di-hosting](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) dan obrolan AI ketika pelanggan menggunakannya. Rediacc sendiri tidak menawarkan BAA. Rediacc AI tidak boleh digunakan dengan data kesehatan. BAA biasanya diperlukan dengan penyedia infrastruktur, misalnya host cloud atau colocation.

Penyimpanan konfigurasi, yang opsional, menyinkronkan konfigurasi yang sudah dienkripsi di sisi klien melalui server akun Rediacc, yang tidak dapat mendekripsinya. Apakah layanan akun Rediacc memerlukan BAA bergantung pada apa yang disimpan organisasi di dalamnya. Jauhkan PHI dari entri konfigurasi, nama repositori, dan tag, lalu pastikan posisinya dengan penasihat hukum.

## Salinan pengembangan

Fork dari repositori berisi PHI juga berisi PHI. Hook `up()` pada Rediaccfile dapat menjalankan skrip milik organisasi setelah fork untuk menghapus PHI dan token. Rediacc tidak melakukan de-identifikasi data sendiri, jadi verifikasi hasilnya sebelum developer memakai salinan tersebut.

## Terkait

- [Ikhtisar kepatuhan](/id/docs/legal-overview)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
- [Model Keamanan](/id/docs/security-model)
