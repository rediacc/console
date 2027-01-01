---
title: "Batas sumber daya repositori"
description: "Batasi memori, CPU, I/O disk, dan jumlah proses sebuah repositori, serta beri volume RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: id
sourceHash: "800e04c1387146a5"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Batas sumber daya repositori

Secara default sebuah repositori tidak memiliki batas memori, CPU, atau I/O, sehingga satu repositori yang sibuk dapat mengambil sumber daya dari host dan dari setiap repositori lain di atasnya. Batas berlaku untuk repositori secara keseluruhan: kontainernya, `up()` dan `down()` di Rediaccfile-nya, serta volume RAM-nya.

## Menetapkan batas

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Flag | Arti |
|---|---|
| `--memory-max` | Batas memori (`10G`). Saat batas tercapai, salah satu kontainer repositori dimatikan oleh OOM killer dan tidak ada yang di luar repositori yang terkena |
| `--memory-high` | Titik pelambatan di bawah batas; di atas titik ini memori diambil kembali dengan lebih agresif |
| `--cpu-max` | Batas CPU dalam core (`4`, `2.5`) atau persentase (`250%`) |
| `--io-max` | Batas disk: kombinasi apa pun dari `rbps=`, `wbps=` (byte per detik), `riops=`, `wiops=` (operasi per detik) |
| `--pids-max` | Batas jumlah proses |
| `--ram-volume` | Ukuran volume RAM (lihat di bawah) |
| `--clear-limits` | Hapus setiap batas dan volume RAM |
| `--force` | Izinkan batas memori di bawah pemakaian repositori saat ini |

- Nilai `max` menghapus satu batas, misalnya `--memory-max max` atau `--io-max wbps=max`.
- Perubahan langsung berlaku pada repositori yang sedang berjalan, tanpa restart.
- Saat batas tercapai, hanya kontainer yang memiliki proses terbesar yang dimatikan. Kontainer lain dan semua repositori lain tetap berjalan.
- `rdc machine status` menampilkan pemakaian memori terhadap batas, penghentian oleh OOM killer, dan volume RAM, serta menyebut setiap repositori yang tidak memiliki batas memori.

## Siapa yang dapat mengubah batas

Kontainer repositori, Rediaccfile, dan sesi terminalnya tidak dapat membaca maupun mengubah batasnya. Agen AI yang mengubah batas sebuah repositori grand memerlukan `REDIACC_ALLOW_GRAND_REPO`, sama seperti untuk izin path. Fork tidak memerlukan apa pun.

Fork mewarisi batas dan volume RAM induknya, sehingga fork dari repositori yang dibatasi tidak pernah berjalan tanpa batas.

## Volume RAM

`--ram-volume 8G` memberi repositori disk RAM di `.ram` di dalam mount-nya. Kontainer mengikat path di dalamnya seperti path repositori biasa, misalnya `./.ram/data:/var/lib/data`.

Halaman memorinya dihitung ke dalam batas memori, sehingga batas harus tetap minimal 1 GB di atas ukuran volume. `--memory-max 10G --ram-volume 8G` diterima, dan `--memory-max 8G --ram-volume 8G` ditolak.

| Peristiwa | Yang hilang |
|---|---|
| `repo down --unmount`, reboot terencana | Apa pun yang tidak disimpan oleh `down()` |
| Crash, listrik padam, reboot tak terencana | Semua sejak `down()` terakhir |
| Cadangan atau fork | Volume ini bukan bagian dari image. `up()` pada fork memulihkan data dari simpanan terakhir induknya |

Selama volume terpasang, `up()` dan `down()` menerima `REDIACC_RAM_DIR`. Polanya: di `up()`, pulihkan data tersimpan ke `$REDIACC_RAM_DIR` hanya jika `$REDIACC_RAM_DIR/.restored` tidak ada, lalu buat penanda tersebut. Di `down()`, hentikan layanan, lalu salin data dari volume RAM ke direktori simpanan di repositori.

## Egress fork

`--egress <policy>` menetapkan apa yang boleh dijangkau sebuah fork di jaringan: `none`, `registry`, `open`, atau daftar host yang dipisahkan koma. Image sebuah fork diunduh oleh daemon Docker miliknya, dari registry kontainer yang dikenal, pada setiap kebijakan kecuali `none`. `--egress-shells bound|exempt` memilih apakah shell terminal dan VS Code mengikuti kebijakan itu.

Fork yang tidak diberi kebijakan oleh siapa pun memakai `registry`: fork itu sendiri tidak menjangkau apa pun di luar, dan hanya daemon Docker-nya yang mengunduh image. Agar sebuah fork dapat menghubungi ke luar, sebutkan alamat yang dibutuhkannya: `rdc repo policy set orders:test --egress api.example.com`. Program di dalam fork yang menghubungi registry sendiri memerlukan host registry itu juga di sana. Fork tetap dapat mencari nama host melalui server nama mesinnya, dan dapat membaca metrik mesin dengan token. `--egress none` juga mengakhiri pencarian nama.

Fork menyimpan data dan kata sandi asli aplikasi, sehingga penting siapa yang boleh membuka jaringannya:

| Apa | Orang di terminal | Agen AI, skrip |
|---|---|---|
| Nama tunggal dan alamat tunggal untuk kontainer | Ya | Ya, hingga 16, kecuali seseorang sudah menetapkan `none` |
| Seluruh internet (`open`) atau rentang seperti `10.0.0.0/8` | Ya | Tidak |
| Internet untuk terminalnya sendiri (`--egress-shells exempt`) | Ya | Ya |
| Membiarkan pengirim email, jadwal, dan worker berjalan (`--workers run`) | Ya | Tidak |
| Menutup jaringan, menahan worker | Ya | Ya |

Agen juga dapat menyebutkan alamat sebuah layanan email sungguhan. `rdc repo policy get orders:test` dan `rdc machine status <machine>` menunjukkan siapa yang menyebutkan alamat mana, dan kapan.

Nama harus berupa nama satu host: `com`, `github.io`, atau `127.1` ditolak bagi agen. Satu nama yang diberikan agen membuka paling banyak 32 alamat publik, dan dicari ulang setiap beberapa menit. Kebijakan ini bekerja berdasarkan alamat. Nama di belakang front end bersama, seperti CDN, juga membuka situs-situs lain di sana.

Fork juga tidak dapat menjangkau bagian lain dari mesinnya sendiri: baik repositori lain, router, maupun server email milik host. Aplikasi yang memanggil nama publiknya sendiri, misalnya halaman login di `auth-test.example.com`, memerlukan nama itu dalam kebijakan. Jika nama tersebut mengarah ke mesin ini dan diberikan oleh agen, hanya port 80 dan 443 yang dibuka. Mesin di belakang router sendiri (NAT) tidak mengetahui alamat publiknya, sehingga di sana setiap port pada alamat itu dibuka. Fork kemudian dapat memakai apa pun yang ditawarkan aplikasi mana pun di mesin ini kepada publik di web, termasuk aplikasi yang asli.

Kebijakan ini mencakup kontainer. Terminal fork memiliki pengaturan sendiri: `--egress-shells bound`, yang merupakan default, menjaganya di bawah kebijakan yang sama. Biarkan demikian jika agen AI bekerja di dalam fork.

Kontainer di dalam fork memakai `--network host` atau `none`. Jaringan Docker lain ditolak selama jaringannya dibatasi.

## Worker pada fork

Fork menahan layanan yang mengirim email, menjalankan jadwal, atau bekerja melalui antrean. `renet compose up` tidak menyertakannya, dan Docker menolak setiap cara lain untuk menjalankannya. Jika sebuah `up()` memerlukan salah satunya, misalnya dengan `renet compose exec worker`, fungsi itu gagal dan menyebut layanannya. Perintah tersendiri tetap berjalan di image sebuah worker, misalnya migrasi: `renet compose run worker bin/migrate`. Layanan dikenali dengan dua cara:

- Layanan itu memiliki label `rediacc.park`.
- Namanya memuat salah satu dari kata berikut sebagai kata utuh: `cron`, `crond`, `cronjob`, `scheduler`, `mailer`, `smtp`, `worker`, `queue`, `webhook`, `celery`, `celerybeat`, `celeryworker`, `beat`, `sidekiq`. Bentuk jamak atau angka di belakang kata juga dihitung, seperti pada `mail-worker-2` atau `webhooks`. Begitu pula `mail` yang diikuti kata lain, seperti pada `mail-sender`. Bagian dari sebuah kata tidak dihitung: `micronaut` tetap berjalan.

Layanan yang tidak dikenali tidak ditahan, meskipun ia mengirim email sendiri. Beri label `rediacc.park` untuk menandainya. Sebaliknya, layanan yang hanya memiliki nama seperti worker, misalnya message broker bernama `queue`, memerlukan label `rediacc.park: none` agar dijalankan.

`rdc repo policy set orders:test --workers run` membiarkan layanan itu berjalan di satu fork tersebut mulai saat fork dijalankan berikutnya, dan `--workers held` menahannya kembali. Jaringannya tetap sesuai kebijakannya, sehingga pengirim email yang berjalan di bawah `registry` tetap tidak menjangkau server email mana pun. Hanya orang di terminal yang dapat memerintahkan `run`. Perintah ini menolak agen AI, skrip, dan `--yes`.

Pada klaster Kubernetes, saat dijalankan berikutnya, CronJob dan worker yang sebelumnya dihentikan Rediacc dilanjutkan lagi. CronJob yang ditangguhkan oleh orang lain tetap ditangguhkan, dan perintah tersebut menyebut namanya. Kebijakan jaringan fork tidak mencakup klaster: `--egress` tidak berpengaruh pada pod-nya.

| Yang terjadi pada fork | Kebijakan jaringan dan worker-nya |
|---|---|
| Di-fork lagi, atau di-push ke mesin lain | Salinan baru mulai dengan `registry` dan `held` |
| Dipindahkan dengan `rdc repo migrate` | Keduanya ikut pindah. Jika pemindahan tidak diperintahkan oleh seseorang, worker tetap ditahan dan jaringan yang terbuka tidak ikut pindah. Jika seseorang telah menetapkan salah satunya di masing-masing dari kedua mesin, pengaturan yang lebih ketat yang berlaku |
| Dipromosikan | Aplikasi itu menjadi aplikasi asli dan menjalankan worker-nya. Data lamanya menjadi fork dengan `registry` dan `held` |

## Fork yang dibuat dengan versi lama

Fork yang dibuat dengan versi lama belum memiliki kebijakan, dan mungkin ada yang memakainya setiap hari. Saat sebuah mesin diperbarui, setiap fork diperiksa satu kali:

| Fork pada saat itu | Yang terjadi |
|---|---|
| Sedang berjalan | Tetap seperti adanya: terbuka, dengan worker-nya |
| Dihentikan oleh crash atau reboot, dan memiliki autostart | Sama |
| Sedang mati | Mendapat `registry` dan `held` saat dijalankan berikutnya, yang memberi tahu bahwa sebelumnya fork itu terbuka |
| Sedang mati, dan lisensinya sendiri atau catatannya di mesin menyatakan bahwa ini aplikasi | Tidak ada, kecuali image-nya menunjukkan bahwa ia disalin dari aplikasi tersebut. `rdc` menyebut namanya, dan bertanya saat berikutnya dijalankan di terminal |

Mesin yang di-restart tidak memeriksa apa pun. Fork yang berjalan sendiri tetap berjalan seperti sebelumnya sampai `rdc` bekerja lagi dengan mesin itu.

Sampai seseorang memutuskan tentang fork seperti itu, `rdc machine status` dan `rdc repo list` menyebut namanya. Putuskan satu kali:

- `rdc repo policy set orders:test --egress open --workers run` membiarkannya tetap terbuka.
- `rdc repo policy set orders:test --egress registry --workers held` menyegelnya.

## Fork atau aplikasi yang dipulihkan

Repositori yang dibuat dengan `rdc repo fork` diketahui sebagai fork. Sebuah cadangan terlihat sama, baik ia akan menjadi salinan maupun aplikasi itu sendiri. Salinan mulai dalam keadaan terbatas, seperti fork, dan cadangan dari sebuah fork selalu menjadi salinan. Untuk cadangan sebuah aplikasi, `rdc backup restore` terlebih dahulu memeriksa apakah aplikasi itu masih ada di mesinnya:

| Aplikasi itu | Di terminal | Di skrip |
|---|---|---|
| Masih ada di mesinnya | Ditanyakan. Enter berarti salinan | Salinan, sehingga tidak ada yang mengirim emailnya dua kali |
| Sudah tidak ada di sana | Ditanyakan. Enter berarti aplikasi itu sendiri | Aplikasi itu sendiri |
| Ada di mesin yang tidak merespons | Ditanyakan. Enter berarti aplikasi itu sendiri | Aplikasi itu sendiri, dengan peringatan |

`--lineage fork` atau `--lineage original` menyatakannya di awal. Jika mesin tidak merespons, konsol web meminta pilihan tersebut, dan agen AI ditolak. Agen AI hanya dapat menyatakan `fork`. Aplikasi itu sendiri mulai dengan jaringan terbuka dan dengan semua worker-nya.

Repositori yang sebelumnya dipulihkan atau diunggah ke sebuah tag dari aplikasi yang sudah ada, seperti `orders:old`, bisa jadi salah satunya. Sampai seseorang menyatakan apa ia sebenarnya, repositori itu mempertahankan jaringan dan worker-nya, dan setiap kali dijalankan mencetak peringatan. Nyatakan satu kali:

- `rdc repo policy set orders:old --lineage original` untuk aplikasi asli.
- `rdc repo policy set orders:old --lineage fork` untuk salinan.

Hanya orang di terminal yang dapat menyatakannya. Perintah ini menolak agen AI, skrip, dan `--yes`, dan dalam hal itu tidak mengubah apa pun. Menyatakannya sebagai salinan juga membuat agen AI dapat mengubah atau menghapusnya seperti fork lainnya, sehingga perintah ini bertanya sebelum melakukannya.

Sebelum itu, seseorang juga dapat membatasi jaringannya dengan `--egress`. Yang ditetapkan untuk sebuah fork tetap berlaku ketika mesin kehilangan catatannya: fork yang menahan worker-nya terus menahannya.

`rdc machine status <machine>` menampilkan kebijakan setiap fork, apakah worker-nya berjalan, serta siapa yang menyatakannya dan kapan. Perintah ini menyebut setiap repositori yang masih menunggu jawaban. Aturan ini berlaku untuk apa yang diperintahkan melalui `rdc`. Siapa pun yang menjadi root di mesin tidak terikat olehnya, jadi akses root hanya untuk orang yang boleh memutuskan hal ini.

## Terkait

- [Repositori](/id/docs/repositories)
- [Penyimpanan dan ukuran repositori](/id/docs/repositories-storage)
- [Layanan](/id/docs/services)
