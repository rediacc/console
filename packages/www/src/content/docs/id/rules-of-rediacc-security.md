---
title: "Aturan Keamanan"
description: "Kebijakan enkripsi, kredensial, sandbox, dan keamanan host untuk repositori Rediacc."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: id
sourceHash: "92afe2bc30b4bc06"
---

# Aturan Keamanan

Repositori dienkripsi saat disimpan dan diisolasi satu sama lain. Beberapa konsekuensinya memengaruhi cara aplikasi dan operator bekerja, dan semuanya dikumpulkan di sini.

## Enkripsi dan kredensial

- **Enkripsi wajib** untuk repositori standar, dan setiap repositori memiliki kuncinya sendiri.
- **Kredensial berada di konfigurasi CLI**, `~/.config/rediacc/rediacc.json` untuk konfigurasi default. Kehilangan konfigurasi berarti kehilangan akses ke volume terenkripsi, jadi cadangkan konfigurasi itu.
- **Jangan pernah meng-commit kredensial.** Gunakan `env_file`, rahasia per repositori (lihat [Rahasia repositori](/id/docs/repositories-secrets)), dan rahasia yang dibuat di `up()`.
- **Isolasi.** Daemon Docker, jaringan, dan penyimpanan setiap repositori terpisah dari repositori lain di mesin tersebut.

## Sandbox

Agen AI secara default bekerja dalam mode hanya fork. Setiap repositori memiliki kunci SSH sendiri, dan setiap koneksi berada dalam sandbox: repositori lain tidak dapat dibaca, penulisan ke direktori home dipisahkan per repositori, dan kernel menegakkan batasnya.

`sudo` gagal di dalam sandbox dengan `no new privileges flag is set`. Ini disengaja: sandbox melarang peningkatan hak istimewa, dan pemilik repositori sudah memiliki semua izin yang diperlukan di dalam repositori. Jalankan pekerjaan host yang memerlukan hak istimewa di luar sandbox, atau dari `up()` dalam Rediaccfile yang di-deploy melalui `rdc repo up`.

## Kebijakan keamanan host

`rdc machine setup` tidak memasang kebijakan SELinux atau profil AppArmor khusus. Kontainer berjalan di bawah kebijakan default host pada setiap OS yang didukung. Host yang memerlukan pembatasan lebih ketat di lapisan kontainer harus mengonfigurasinya sebelum deployment.

| OS | Kebijakan default |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor dengan profil kontainer Docker standar |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, konteks kontainer standar; tanpa kebijakan tambahan |
| Debian 13 | AppArmor tersedia tetapi tidak diberlakukan pada semua domain; profil Docker tetap berlaku |

Satu-satunya pengecualian adalah kontainer berlabel `rediacc.checkpoint=true`, yang berjalan tanpa pembatasan AppArmor (lihat [Aturan Migrasi Langsung](/id/docs/rules-of-rediacc-criu)). Jika penyiapan gagal karena penolakan SELinux, lihat [Pemecahan Masalah](/id/docs/troubleshooting).

## Terkait

- [Aturan Rediacc](/id/docs/rules-of-rediacc)
- [Persyaratan](/id/docs/requirements)
- [Model Keamanan](/id/docs/security-model)
