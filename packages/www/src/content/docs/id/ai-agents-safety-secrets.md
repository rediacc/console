---
title: Rahasia, Penyamaran, dan Fork untuk Agen AI
description: Bagaimana prasyarat --current, penyamaran, dan rahasia per repositori mencegah agen AI membaca atau mengganti kredensial, serta apa yang tetap diwarisi fork.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: id
sourceHash: "3b6944cdcea76b02"
---

Perubahan sensitif mengikuti aturan `passwd(1)`: untuk mengubah rahasia, buktikan bahwa Anda tahu nilai yang sekarang. Manusia dan agen melewati gerbang yang sama, tanpa jalan pintas lewat keyboard. Rahasia juga disamarkan saat dibaca, sehingga agen dapat melacak sebuah nilai tanpa melihatnya.

## Prasyarat `--current`

1. Pemanggil menyerahkan teks asli yang sekarang dengan `--current -`, melalui stdin.
2. CLI menghitung hash-nya dan membandingkannya dengan digest nilai yang tersimpan.
3. Jika cocok, perubahan ditulis. Jika tidak cocok, perubahan ditolak dan dicatat di audit.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` membaca nilai dari stdin, sehingga nilai itu tidak masuk ke riwayat shell dan daftar proses. Satu panggilan membaca satu nilai, jadi nilai lama dihapus terlebih dahulu, lalu `--current null` menyatakan bahwa tidak ada nilai. Untuk rahasia per repositori, kedua perintahnya adalah `rdc repo secret unset <repo> --key <KEY> --current -` dan `rdc repo secret set <repo> --key <KEY> --value - --current ""`.

Agen yang tidak pernah memiliki nilai lama tidak dapat melewati gerbang ini. Gerbang ini mencegah rotasi diam-diam, mencegah upaya mengorek teks asli (respons digest tidak membawanya), dan menangkap penyetelan nilai uji dari shell produksi.

Untuk merotasi tanpa nilai lama, manusia di terminal interaktif menjalankan `rdc config field rotate --pointer <pointer> --new -`, atau menambahkan `--rotate-secret` pada `rdc repo secret set`. Agen dan skrip tanpa terminal tetap memerlukan `--current`.

Untuk menampilkan field yang harus diperlakukan sensitif oleh pemanggil, jalankan `rdc config field list --sensitive --output json`. Perintah ini mengembalikan setiap templat pointer beserta jenisnya (`secret`, `credential`, `pii`, atau `identifier`).

### Petunjuk tindakan berikutnya

Prasyarat yang gagal mengembalikan objek `errors[].next` dalam amplop JSON. Agen meneruskan `next.options[].run` apa adanya kepada manusia, bukan mengarang perintah. Opsi rotasi ditujukan untuk dijalankan manusia, dan ditolak bagi agen. Susunan field dijelaskan di [Keluaran JSON](/id/docs/ai-agents-json-output#structured-next-action-hints).

## Penyamaran

Pembacaan seperti `config show`, `config field get`, dan `config edit --dump --redacted` mengembalikan pengganti untuk field rahasia:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

Akhiran 8 karakter adalah digest singkat. Akhiran ini membedakan dua nilai dan tidak dapat dibalik. `--reveal` hanya berfungsi untuk manusia di terminal interaktif. Agen ditolak, dan setiap pemberian atau penolakan dicatat di audit.

[Obrolan di portal web](/id/docs/ai-console) juga menutupi rahasia dalam keluaran alat sebelum model membacanya. Penyamar mengetahui nilai persis dari rahasia yang sudah dibuka dalam percakapan (field konfigurasi berjenis `secret` atau `credential`, dan rahasia repositori yang terdaftar), termasuk bentuk penulisannya yang umum. Penyamar juga menutupi nilai yang cocok dengan pola rahasia yang dikenal, seperti pasangan kunci-nilai, flag baris perintah, dan kredensial di dalam URL. Model membaca placeholder sebagai pengganti setiap nilai.

Pemeriksaan kedua memindai seluruh prompt keluar untuk mencari nilai yang diketahui. Nilai yang lolos dari penyamaran pertama diganti di sana, dan kejadiannya dihitung sebagai `secret_redacted_late`.

Orang yang membaca obrolan tetap melihat keluaran asli. Setiap nilai yang ditutupi ditampilkan sebagai label kecil bertuliskan "Disembunyikan dari AI: " diikuti label rahasianya. Mengklik label itu akan menampilkan nilainya di tempat yang sama. Nilai tersebut diambil dari salinan keluaran yang sudah ada di halaman, dan tidak ada permintaan yang dikirim untuk mengambilnya.

Obrolan menyatakan sendiri batasannya: rahasia yang dikenal disembunyikan dari AI, dan itu bukan janji bahwa semua rahasia disembunyikan. Rahasia yang nilai atau polanya tidak dimiliki penyamar sampai ke model sebagai teks biasa. Karena itu, sebisa mungkin jauhkan kredensial dari file dan keluaran perintah ([rahasia per repositori](/id/docs/repositories-secrets)). Rahasia dengan kurang dari enam karakter tidak selalu ditutupi.

## Yang tidak diisolasi Rediacc

Fork berawal sebagai salinan persis dari repositori induk. Kode, data, dan file `.env` di fork sama persis. Karena itu, kredensial berumur panjang untuk layanan pihak ketiga (kunci pembayaran, kunci akses cloud) di dalam repositori dapat dibaca oleh agen yang bekerja di fork, dan layanan pihak ketiga tidak dapat membedakan fork dari produksi.

| Batas | Penanggung jawab |
|---|---|
| Data repositori, cakupan akses, pagar pengaman agen, log audit, penyuntikan rahasia saat deployment | Rediacc |
| Kode aplikasi yang memakai rahasia, dan kredensial yang tertanam di image | Developer repositori |

Mitigasi bawaannya adalah [rahasia per repositori](/id/docs/repositories-secrets). Rahasia ini disimpan terpisah dari disk repositori dan tidak disalin ke fork, sehingga fork mulai berjalan tanpa rahasia apa pun. Gerbang `--current` yang sama melindunginya. File compose di satu repositori tidak dapat merujuk rahasia milik repositori lain.

Dua praktik berikut menutup celah yang tersisa:

1. Jauhkan kredensial produksi dari file milik repositori. File `.env` yang ikut masuk ke image, atau kredensial yang ditulis ke volume saat `up()`, akan tersalin ke setiap fork. Pindahkan yang sudah ada ke rahasia per repositori.
2. Batasi jaringan keluar fork jika aplikasi mengizinkannya. Fork baru mendapat kebijakan `registry`: fork itu sendiri tidak menjangkau apa pun di luar, dan hanya daemon Docker-nya yang mengunduh image. Fork itu sendiri tetap dapat mencari nama host melalui server nama mesinnya, dan `none` juga mengakhiri hal itu. `rdc repo policy set <fork> --egress` mempersempitnya menjadi `none` atau memperluasnya ke daftar host ([Egress fork](/id/docs/repositories-limits#fork-egress)).

## Terkait

- [Keamanan Agen AI](/id/docs/ai-agents-safety)
- [Log audit](/id/docs/ai-agents-safety-audit)
- [Penyimpanan Konfigurasi](/id/docs/config-storage)
