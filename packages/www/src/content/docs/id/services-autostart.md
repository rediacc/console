---
title: "Autostart saat boot"
description: "Pasang repositori dan jalankan layanannya secara otomatis saat mesin boot."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: id
sourceHash: "9bc1fad33a3b86cb"
---

# Autostart saat boot

Tanpa autostart, repositori harus dipasang (mount) dan dijalankan secara manual setelah mesin di-reboot. Dengan autostart aktif, mesin memasang repositori, menjalankan daemon Docker-nya, dan menjalankan `up()` saat boot. Saat shutdown, mesin menjalankan `down()`, menghentikan daemon, dan menutup volume terenkripsi.

Mengaktifkan autostart menyimpan file kunci untuk repositori di disk mesin. Siapa pun yang memiliki akses root ke mesin kemudian dapat memasang repositori tanpa kunci disk. Pertimbangkan risiko ini menurut model ancaman Anda sebelum mengaktifkannya.

## Mengaktifkan dan menonaktifkan

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Kunci disk tetap berlaku selama autostart aktif. Menonaktifkan autostart menghapus kunci yang tersimpan.

## Setelah transfer antarmesin

Setelah `repo push`, `repo pull`, atau migrasi, file kunci di mesin baru tidak lagi cocok. Saat autostart aktif, `rdc repo up` mendeteksinya dan membuat ulang file kunci, sambil menampilkan `Refreshing keyfile credential for <guid>`. Kunci disk tidak pernah diubah. Saat autostart nonaktif, pemeriksaan ini dilewati, dan kegagalan tidak menghalangi deployment.

## Pemulihan setelah boot

Proses berkala (reconciler) memulihkan repositori yang mati setelah boot. Lihat [Autostart & Pemulihan](/id/docs/autostart-recovery).

## Terkait

- [Layanan](/id/docs/services)
- [Autostart & Pemulihan](/id/docs/autostart-recovery)
- [Repositori](/id/docs/repositories)
