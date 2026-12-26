---
title: "Hak istimewa dan capability"
description: "Apa yang boleh dilakukan fungsi Rediaccfile, bagaimana operator memberi izin tambahan, dan label capability mana yang dapat diminta kontainer."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: id
sourceHash: "cdaecf96720e54a1"
---

# Hak istimewa dan capability

`up()` dan `down()` berjalan sebagai pengguna universal (`rediacc`), bukan sebagai root, di dalam sandbox yang membatasi tempat mereka dapat membaca dan menulis. Lingkungannya dibuat khusus untuk fungsi tersebut: variabel yang tercantum di [Layanan](/id/docs/services), nilai `REDIACC_SECRET_*` milik repositori, dan `PATH` minimal. `sudo` tidak tersedia dalam kasus apa pun. Mesin yang kernelnya tidak memiliki sandbox menolak `up()` dan `down()`, alih-alih menjalankannya tanpa pembatasan.

## Apa yang gagal dan cara memperbaikinya

Jika sebuah baris memerlukan lebih dari izin default, baris itu gagal dengan kesalahan dari sandbox. Journal dan CLI mencetak baris Rediaccfile yang bersangkutan beserta perintah pemberian izinnya.

| Isi Rediaccfile | Yang terlihat | Perbaikan |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Hilangkan `sudo`. Langkah itu tidak memerlukan root, atau memerlukan pemberian izin |
| `chown` atau `rm -rf` pada direktori milik kontainer | `Operation not permitted` | Jalankan langkah itu di kontainer sekali pakai sebagai root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Menulis `.env` atau file lain di mount | Berhasil, file menjadi milik pengguna universal | Tidak ada |
| Membaca path sistem yang dilindungi atau perangkat blok | `Permission denied` | Minta operator memberi izin path |
| Membaca rahasia berbentuk file secara langsung | `Permission denied` | Gunakan `secrets:` pada compose atau rahasia mode env |
| `nvidia-smi` tanpa izin perangkat | Perangkatnya tidak ada | Beri izin perangkat, lihat [GPU](/id/docs/gpu) |
| `sysctl -w` | `Permission denied` | Atur sekali di mesin sebagai administrator |

## Beri akses lebih

Hanya operator yang memberi akses, dari luar repositori:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` menambahkan satu path, hanya baca kecuali `:rw` diberikan. Mesin menolak path yang menjangkau repositori lain, datastore, atau konfigurasi milik Rediacc.
- `--root` menjalankan fungsi sebagai root tanpa penurunan hak istimewa. Pencadangan dingin menolak repositori seperti itu.
- Agen tidak dapat memberi `--root` kecuali operator sudah mengatur `REDIACC_ALLOW_GRAND_REPO` sebelum agen dimulai.
- Fork dimulai tanpa izin apa pun.

## Nyatakan kebutuhan Rediaccfile

Sebuah baris komentar menyatakan kebutuhan. Itu hanya permintaan dan tidak memberi izin apa pun:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` membandingkan pernyataan itu dengan izin yang diberikan. Jika ada yang kurang, `up()` ditolak sebelum satu baris pun dijalankan dan pesannya mencetak perintah pemberian izin yang tepat. `down()` tidak pernah memeriksanya, sehingga komentar yang diedit tidak dapat menghalangi `repo down` oleh operator. `machine converge` melewati repositori seperti itu sebagai `needs_lifecycle_grant`.

## Label capability

Kontainer dimulai dengan sekumpulan minimal capability Linux. Sebuah layanan meminta lebih banyak dengan label compose:

| Label | Memberikan | Dipakai untuk |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Checkpoint dan pemulihan CRIU. `--checkpoint` tidak diterima di versi ini. Lihat [Aturan Migrasi Langsung](/id/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` dan `/dev/net/tun` | Klien WireGuard di dalam kontainer |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Setiap layanan memakai jaringan host, jadi batasi terowongan WireGuard ke network namespace di dalam kontainer agar tidak mengubah perutean host. Opsi seperti `privileged: true`, `pid: host`, dan `ipc: host` ditolak apa pun isi labelnya, dan daemon Docker repositori menjawabnya dengan `403`.

## Terkait

- [Layanan](/id/docs/services)
- [GPU](/id/docs/gpu)
- [Keamanan agen AI](/id/docs/ai-agents-safety)
