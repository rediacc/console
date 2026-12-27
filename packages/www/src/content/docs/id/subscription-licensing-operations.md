---
title: "Yang Diperlukan Setiap Operasi"
description: "Operasi repositori mana yang memerlukan lisensi yang valid, apa yang tetap berfungsi setelah langganan berakhir, dan cara memulihkan kegagalan lisensi."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: id
sourceHash: "2aae94fb62c6febe"
---

# Yang Diperlukan Setiap Operasi

Lisensi repositori mengikat satu repositori ke satu mesin dan satu langganan. Operasi diperiksa pada salah satu dari empat tingkat, dan tingkat itu menentukan apa yang dihentikan oleh lisensi yang kedaluwarsa atau langganan yang sudah habis.

| Tingkat | Operasi | Masa berlaku diperiksa |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Ya, dan lisensi diterbitkan lebih dulu |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, pencadangan terjadwal | Ya |
| Operate | `repo up`, `repo up --all`, `repo exec`, autostart saat mesin dimulai ulang | Tidak |
| None | `repo down`, `repo delete`, perintah daftar dan hanya baca | Tidak perlu lisensi |

Tanda tangan, pengikatan ke mesin, dan pengikatan ke repositori diperiksa di setiap tingkat. Hanya batasan waktunya yang dilonggarkan untuk operate, sehingga lisensi yang kedaluwarsa tidak pernah dapat menghalangi repositori untuk berjalan atau dimatikan.

Mesin yang melebihi batas paket tidak menerima pekerjaan baru; yang sudah berjalan tetap berjalan. Lihat [Mesin dan Klaster](/id/docs/subscription-licensing-slots).

## Setelah langganan berakhir

Repositori yang sedang berjalan tetap berfungsi. Untuk hal lainnya berlaku dua aturan:

- **Operasi yang memerlukan server akun** langsung berhenti, karena server menolak menandatangani: `create`, `fork`, serta penyegaran atau perpanjangan apa pun.
- **Operasi yang hanya memerlukan lisensi terpasang yang valid** tetap berjalan sampai lisensi itu kedaluwarsa mutlak (hard-expire): `resize`, `expand`, dan transfer cadangan. Lisensi repositori kedaluwarsa mutlak 60 hari setelah tanggal berakhirnya langganan. Lisensi fork berlaku paling lama 7 hari, sehingga mesin yang banyak memakai fork mengandalkan [perpanjangan mandiri](/id/docs/subscription-licensing-renewal).

Karena itu, langganan yang habis langsung menghentikan pertumbuhan armada, dan setelah 60 hari menghentikan pertumbuhan repositori yang sudah ada.

## Mesin offline

Validasi dilakukan di mesin, sehingga perintah yang berjalan tidak memerlukan koneksi ke server akun. Verifikasi tanda tangan tidak dapat dinonaktifkan. Lisensi yang kedaluwarsa harus diganti sebelum `resize` atau `expand`, baik dari workstation maupun oleh mesin yang memperpanjang sendiri.

## Memindahkan VM

Machine ID dibentuk dari pengenal perangkat keras dan berubah saat penyedia memigrasikan VM. Lisensi diterima selama 40 hari sejak tanggal diterbitkan, juga ketika machine ID tidak lagi cocok. Penyegaran dalam jangka waktu tersebut mengikatnya ke ID baru. Pada paket yang diberikan tanpa biaya kepada organisasi yang belum pernah membayar, masa tenggang tersebut adalah 72 jam. Dalam jangka waktu tersebut repositori tetap berjalan tanpa langkah manual, dan setelah penyegaran mesin yang dipindahkan dihitung sebagai mesin yang sama untuk [jumlah mesin](/id/docs/subscription-licensing-slots). Periksa dengan `rdc machine status <machine> --system --licenses`.

## Pemulihan dari kegagalan

| Hasil | Perilaku |
|---|---|
| `missing` | `rdc` melakukan otorisasi jika perlu, menyegarkan lisensi, dan mencoba sekali lagi. Wajar pada pemakaian pertama di dalam datastore yang baru di-fork |
| `expired` | `rdc` menyegarkan lisensi dan mencoba sekali lagi |
| `machine_mismatch` | Gagal; terbitkan ulang dari mesin saat ini |
| `repository_mismatch` | Gagal; segarkan lisensi secara eksplisit dengan `rdc plan refresh` |
| `identity_mismatch` | Gagal; repositori tidak cocok dengan lisensi terpasang, misalnya file yang disalin dari datastore lain |
| `invalid_signature`, `sequence_regression` | Gagal sebagai masalah integritas |
| `cert_expired` | Setiap operasi pada level Provisioning dan Full gagal, sementara `repo up` dan autostart tetap berfungsi. Perpanjang sertifikat delegasi |
| `cert_invalid` | Gagal; terbitkan ulang sertifikat setelah memperbaiki batas yang dilanggar |

Kasus gagal tidak menghabiskan jatah panggilan penyegaran atau penerbitan di akun.

## Terkait

- [Langganan & Lisensi](/id/docs/subscription-licensing)
- [Rantai Lisensi & Delegasi](/id/docs/license-chain)
- [Repositori](/id/docs/repositories)
