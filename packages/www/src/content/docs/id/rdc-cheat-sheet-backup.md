---
title: Contekan Pencadangan
description: "Referensi cepat untuk perintah rdc untuk pencadangan, pemulihan, retensi, jadwal, dan migrasi."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: id
sourceHash: "22a622101e3c983b"
---

# Contekan Pencadangan

Perintah untuk snapshot, pemulihan, retensi, jadwal, dan pemindahan repositori antarmesin. Snapshot dikirim ke penyimpanan chunk, yang memerlukan server akun dan repositori berlisensi. Jalankan perintah apa pun dengan `--help` untuk melihat semua opsi. Perintah umum ada di [Contekan CLI RDC](/id/docs/rdc-cheat-sheet).

## Snapshot dan pemulihan

| Perintah | Keterangan |
|---------|-------------|
| `rdc backup snapshot <repo>` | Unggah snapshot: inventaris lengkap dulu, setelah itu data yang berubah |
| `rdc backup snapshot <repo> --dry-run` | Laporkan apa yang akan diunggah |
| `rdc backup manifests <repo> -o json` | Tampilkan snapshot yang tersimpan beserta repositori dan mesinnya |
| `rdc backup browse <repo>` | Tampilkan file yang ada di repositori |
| `rdc backup verify <repo>` | Verifikasi cadangan terhadap penyimpanan chunk |
| `rdc backup usage` | Byte yang tersimpan dibandingkan kuota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Pulihkan snapshot dengan nama baru dan jalankan |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Hapus satu snapshot; garbage collection berikutnya membebaskan datanya |

## Retensi

| Perintah | Keterangan |
|---------|-------------|
| `rdc backup retention <repo>` | Tampilkan kebijakan yang berlaku untuk silsilah repositori |
| `rdc backup retention preview <repo>` | Tampilkan apa yang akan dihapus pada pembersihan berikutnya |
| `rdc backup retention set <repo> --keep-daily 7` | Tetapkan kebijakan; `--stream <id>` membatasinya pada satu aliran |
| `rdc backup retention clear <repo>` | Hapus kebijakan, sehingga semua snapshot disimpan |

## Strategi dan jadwal

Strategi menggabungkan tujuan, jadwal, dan mode. `backup schedule` men-deploy strategi yang terikat ke mesin sebagai timer.

| Perintah | Keterangan |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Buat atau perbarui strategi |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Periksa atau hapus strategi |
| `rdc backup schedule -m <machine>` | Deploy strategi; `--dry-run` menampilkan pratinjau timer |
| `rdc backup run [<name>] -m <machine>` | Jalankan strategi sekarang |
| `rdc backup status [<name>] -m <machine>` | Status timer, hasil terbaru, dan repositori yang pencadangannya berhenti |
| `rdc backup cancel [<name>] -m <machine>` | Batalkan pencadangan yang sedang berjalan |

## Memindahkan repositori antarmesin

| Perintah | Keterangan |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Salin ke mesin lain sebagai artefak cadangan |
| `rdc repo pull <repo>@<machine> --from <machine>` | Tarik dari mesin lain; `--up` menjalankannya |
| `rdc repo migrate <repo> --to <machine>` | Pindahkan repositori dan perbarui DNS |
| `--checkpoint` | Pada push, pull, atau migrate: pertahankan keadaan memori proses |
| `--provision <provider>` | Buat tujuan di penyedia cloud |
| `--bwlimit <limit>` | Batasi bandwidth transfer, misalnya `10M` |
| `--skip-dns` | Pada migrate: biarkan DNS tidak berubah |

Salinan hasil push adalah artefak cadangan. Nyalakan dengan `rdc backup restore`.

## Terkait

- [Pencadangan & Pemulihan](/id/docs/backup-restore)
- [Tujuan Cadangan](/id/docs/backup-destinations)
- [Contekan CLI RDC](/id/docs/rdc-cheat-sheet)
