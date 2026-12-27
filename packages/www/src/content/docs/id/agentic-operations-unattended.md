---
title: Jendela Waktu Tanpa Pengawasan dan Kunci Mesin
description: "Biarkan agen bekerja semalaman saat tidak ada orang: jendela waktu 8, 12, atau 24 jam atau kunci mesin, beserta risiko masing-masing."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: id
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Secara default tidak ada yang terjadi pada mesin sebuah tim saat tidak ada orang. Admin tim dapat mengizinkan agen terus bekerja tanpa pengawasan selama jendela waktu tetap, dan pemilik organisasi sebagai gantinya dapat memilih kunci mesin, yang berlaku paling lama 30 hari. Keduanya hanya berlaku untuk perbaikan yang aman dijalankan otomatis ([Operasi Agentik](/id/docs/agentic-operations#findings)).

## Buka jendela waktu

1. Saat membuka kunci, admin tim mencentang **Biarkan agen bekerja saat tidak ada orang di sini**.
2. Pilih 8, 12, atau 24 jam.
3. Baca peringatan di bawahnya dan centang kotaknya. Kotak itu awalnya tidak tercentang, dan jendela waktu baru terbuka setelah kotak dicentang. Persetujuannya dicatat beserta versi teks, waktu, pengguna, dan organisasi. Versi teks yang baru meminta persetujuan lagi sebelum pemakaian berikutnya.

Selama jendela waktu berlangsung:

- Eksekutor membuka di memori kerjanya mesin dan repositori yang disetujui, kunci SSH, dan pengaturan konfigurasi ([detail](/id/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Persetujuan tersimpan tersegel di server akun sampai kedaluwarsa.
- Eksekutor menjalankan pemeriksaan sesuai interval tim dan hanya menerapkan perbaikan yang aman dijalankan otomatis.
- Setiap perbaikan lain dan setiap pilihan yang dapat menghilangkan data menunggu sebagai kartu pertanyaan di obrolan otomatis, dan admin tim menerima pemberitahuan serta peringatan.
- Eksekutor melapor setiap 2 menit. Jendela yang tidak melapor selama 10 menit ditandai berhenti, temuan "agen berhenti" dibuka, dan admin yang membuka jendela serta admin tim diberi peringatan.

## Akhir jendela waktu

Saat jendela waktu berakhir, eksekutor tidak memulai pekerjaan baru dan meminta admin yang membuka jendela memilih satu dari dua jawaban. **Lanjutkan sampai tugas saat ini selesai (paling lama 2 jam)** membiarkan tugas yang sedang berjalan berlanjut sampai selesai, paling lambat sampai persetujuan kedaluwarsa, lalu menghapus kontainer. **Hapus kontainer sekarang** menghapusnya seketika. Ketika pekerjaan telah berakhir, eksekutor membuang bagian-bagian konfigurasi yang dibuka. Riwayat obrolan agen disimpan.

## Risiko

Saat tidak ada yang mengawasi, agen dapat menghentikan layanan, menghapus data yang tersentuh oleh perbaikan, atau menerapkan perubahan yang salah. Rediacc menggunakan AI, dan AI dapat membuat kesalahan. Ketentuan Rediacc berlaku untuk semua yang dilakukan agen dalam jendela waktu.

Langkah yang menghilangkan data tidak pernah dicakup oleh jendela waktu, izin, atau pemberian akses. Setiap langkah seperti itu mengajukan pertanyaan sendiri saat dijalankan. Mode ini tetap mati untuk setiap instalasi sampai teks persetujuan yang berlaku ditandai sudah ditinjau oleh Rediacc, dan sampai saat itu opsinya dinonaktifkan dengan alasan tersebut.

## Kunci mesin

Pemilik organisasi dapat memilih memakai kunci yang disimpan di mesin. Kunci itu dipakai untuk pemeriksaan tanpa pengawasan tanpa jendela waktu. Kunci itu membuka mesin dan repositori yang disetujui, kunci SSH, dan pengaturan konfigurasi, dan tidak memegang kunci organisasi. Batasnya sama, yaitu hanya perbaikan yang aman dijalankan otomatis, dan syarat peninjauannya juga sama.

Teks peringatan bahayanya lebih tegas: sampai dicabut atau kedaluwarsa (paling lama setelah 30 hari), kunci di mesin itu dapat membuka mesin dan repositori yang disetujui beserta rahasianya. Persetujuan dicatat terpisah, dan kunci tercantum dengan tombol **Cabut**. Kunci yang dicuri adalah pelanggaran keamanan, dan pemilik diberi tahu melalui pemberitahuan pelanggaran. Aktifkan hanya pada mesin yang tepercaya secara fisik dan administratif.

## Terkait

- [Operasi Agentik](/id/docs/agentic-operations)
- [Advisory keamanan](/id/docs/security-advisories)
- [Model keamanan](/id/docs/security-model)
