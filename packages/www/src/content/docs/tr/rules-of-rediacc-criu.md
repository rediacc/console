---
title: "Canlı Taşıma Kuralları"
description: "Konteynerlerin belleği bu sürümde kaydedilmez: --checkpoint ne yapar ve bu bir uygulama için ne anlama gelir."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: tr
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Canlı Taşıma Kuralları

> Çalışan konteynerlerin belleği bu sürümde ne kaydedilir ne de geri yüklenir. Her uygulama kendi diskinden başlar.

| Komut | Etki |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo up <repo> --skip-checkpoint` | Bu sürümde etkisi yoktur: uygulama her zaman kendi diskinden başlar. |
| `renet hub start --checkpoint` ve `rediacc.hub.checkpoint` etiketi | Bu sürümde etkisi yoktur: boştaki konteyner kaldırılır, çalışma alanı kalır. |
| `rediacc.checkpoint=true` etiketi | Bu sürümde etkisi yoktur: hiçbir şey kaydetmez ve konteynere ek hak vermez. Uygulamanın başlatılması bunu bildirir. |

## Bunun bir uygulama için anlamı

- **Bellek durdurmayla sona erer.** Bir konteynerin yalnızca bellekte tuttuğu şeyler bir durdurma, bir taşıma veya başka bir makinede başlatma sonrasında kaybolur ve fork bunları almaz. Kalması gereken her şeyi bir birimde tutun.
- **Bağlantılar da sona erer.** Her kalıcı bağlantı (veritabanı havuzları, websocket'ler, kuyruklar) kendiliğinden yeniden bağlanmalıdır. Bunu yapan kütüphaneler kullanın.
- **Çalışan bir uygulamanın kopyası**, elektrik kesintisinden sonraki gibi, o anda diskte ne varsa onu içerir. Her şeyi içeren bir kopya için önce uygulamayı durdurun.
- **Haklar.** Kendisi için `NET_ADMIN` gibi bir yeteneğe ihtiyaç duyan bir servis, bunu compose dosyasında `cap_add` ile belirtir. Hangilerinin kabul edildiğini [Yetenek etiketleri](/tr/docs/services-privileges#capability-labels) bölümü açıklar.
- **Yeniden başlatma politikaları** otomatik yönetilir. Onlara dokunmayın.
- **Adresler.** Diğer servislere Docker DNS adlarıyla değil, servis adıyla bağlanın.

## Önceki bir sürümün kaydettiği bellek

Bir uygulama, önceki bir sürümün kaydettiği belleği hâlâ barındırıyor olabilir. Sonraki başlatma onu kullanmaz: birimin içinde kenara ayırır ve uygulama kendi diskinden başlar. Başlatma, onu silen komutu bildirir.

## İlgili sayfalar

- [Rediacc Kuralları](/tr/docs/rules-of-rediacc)
- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Depolar](/tr/docs/repositories)
- [Canlı taşıma eğitimi](/tr/docs/tutorial-live-migration)
