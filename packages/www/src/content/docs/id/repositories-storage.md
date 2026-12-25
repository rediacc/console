---
title: "Penyimpanan dan ukuran repositori"
description: "Ubah ukuran repositori, kembalikan ruang yang dibebaskan ke pool dengan trim, dan biarkan mesin memperbesar serta melakukan trim repositori secara otomatis."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: id
sourceHash: "b29fc2faf638eb21"
---

# Penyimpanan dan ukuran repositori

Ukuran repositori adalah batas maksimum, bukan alokasi: repositori hanya memakai ruang datastore untuk data yang benar-benar ditulis. Tiga alat mengelolanya: resize untuk ukuran maksimum, trim untuk mengembalikan blok yang dibebaskan ke pool, dan kebijakan ukuran yang melakukan keduanya secara otomatis.

## Mengubah ukuran

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` bekerja saat repositori dipasang dan tidak dapat memperkecil. `repo resize` memerlukan repositori dilepas dulu (`rdc repo down my-app --unmount`).

## Mengklaim kembali ruang dengan trim

Menghapus file di dalam repositori membebaskan ruang hanya untuk repositori itu. `repo trim` mengembalikan blok tersebut ke pool datastore bersama, secara online dan tanpa waktu henti.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Repositori yang sedang dicadangkan dilewati dan dilaporkan, karena cadangan masih merujuk bloknya.
- Trim kedua yang dijalankan tepat setelah yang pertama melaporkan 0 byte. Itu wajar.
- `--docker` tidak pernah menghapus image yang memiliki tag. `--docker-volumes` juga menghapus volume yang tidak dipakai, yang berarti menghapus data, dan hanya tersedia dari CLI. `--docker` berjalan bahkan selama pencadangan.

Untuk pembersihan penyimpanan Docker repositori yang lebih menyeluruh, gunakan `rdc repo prune` (hanya simulasi sampai `--apply`).

## Kebijakan ukuran otomatis

Sebuah kebijakan mengaktifkan pembesaran otomatis secara online dan trim terjadwal. Mesin menerapkan kebijakan setiap beberapa menit.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Flag | Arti | Default |
|---|---|---|
| `--auto-grow` | Perbesar secara online saat filesystem melewati ambang batas | off |
| `--max-quota` | Batas atas pembesaran otomatis. Wajib dengan `--auto-grow`: menetapkannya berarti menyetujui over-provisioning pool | none |
| `--grow-threshold` | Persentase filesystem terpakai yang memicu pembesaran | 85 |
| `--grow-step` | Pertambahan per langkah: nilai mutlak (`10G`) atau persentase (`20%`) | 20% |
| `--grow-when-free-bytes` | Perbesar juga saat ruang kosong turun di bawah ukuran ini | off |
| `--auto-trim` | Jalankan trim terjadwal | off |
| `--trim-interval` | Jarak minimum antar-trim dalam jam | 24 |

Pagar pengaman:

- Pembesaran otomatis tidak dilakukan jika ruang kosong pool berada di bawah batas minimum yang disisihkan.
- Pembesaran otomatis memberi jeda antara dua pembesaran pada repositori yang sama dan tidak pernah melewati `--max-quota`.
- Tidak ada yang diperkecil secara otomatis. Mengurangi ukuran maksimum tetap dilakukan manual dengan `repo resize` saat repositori tidak dipasang.
- Pengaturan per repositori didahulukan dari default seluruh mesin, dan `policy set` yang diulang hanya mengubah flag yang diberikan.

Perintah yang sama menetapkan [batas sumber daya](/id/docs/repositories-limits).

## Terkait

- [Repositori](/id/docs/repositories)
- [Pruning](/id/docs/pruning)
- [Pemantauan](/id/docs/monitoring)
