---
title: "Canlı Taşıma Kuralları"
description: "Konteynerleri kontrol noktası ve geri yükleme için etiketleyin ve bir geri yüklemeden sağ çıkan uygulamalar yazın."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: tr
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Canlı Taşıma Kuralları

Kontrol noktası ve geri yükleme (CRIU), çalışan konteynerlerin bellek durumunu kaydeder; böylece konteynerler kaldıkları yerden, aynı makinede ya da başka bir makinede devam eder. Konteyner başına isteğe bağlıdır ve uygulamalar, bir geri yüklemenin neden olduğu bağlantı sıfırlamalarına dayanabilmelidir.

## Bir etiketle katılma

Süreç durumunun korunması gereken her konteynere `rediacc.checkpoint=true` ekleyin. Veritabanları ve önbellekler gibi etiketsiz konteynerler sıfırdan başlar ve kendi mekanizmalarıyla (bir write-ahead log veya yalnızca eklemeli bir dosya) kurtarılır. CRIU, `rdc machine setup` tarafından kurulur.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU yeteneklerini elle ayarlamayın. `renet compose`, etiketli bir konteynerin ihtiyaç duyduğu en azı ekler: küçük bir ek yetenek kümesi, AppArmor kısıtlaması olmaması ve ana makine kullanıcı ad alanı. Etiketsiz konteynerler daha sıkı varsayılan duruşunu korur. Docker'ın varsayılan seccomp profili yerinde kalır.

## Kontrol noktası akışları

| Komut | Etki |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Durdurmadan önce süreç durumunu kaydeder. Sonraki `repo up` onu geri yükler. Aynı makinedeki ana akış budur. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Etiketli konteynerlerin bellek ve disk durumunu yakalar ve birimi aktarır. Hedefte geri yükleyin. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Çalışan üst deponun durumunu bir fork'a klonlar. Fork'un `repo up` işlemi, üst depo çalışmaya devam ederken onu geri yükler. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Bir depoyu süreç durumuyla birlikte taşır. |
| `rdc repo up <repo> --skip-checkpoint` | Kayıtlı durumu yok sayar ve sıfırdan başlar. |

`repo up`, kontrol noktası verisi varsa onu otomatik geri yükler. Geri yükleme compose `depends_on` sırasını izler: önce veritabanları başlar ve sağlıklı hâle gelir, ardından etiketli uygulama konteynerleri geri yüklenir.

Üst deponun loopback adreslerini tutan geri yüklenmiş süreçler fork'un kendi adreslerine yönlendirilir; böylece fork'un verisini kullanır ve üst deponunkini asla kullanmaz.

## Geri yüklemeden sağ çıkan uygulamalar yazma

- **TCP bağlantıları geri yüklemeden sonra bayattır.** Desteklenen hiçbir akış kurulmuş bağlantıları korumaz; bu yüzden her kalıcı bağlantı (veritabanı havuzları, websocket'ler, kuyruklar) `ECONNRESET` durumunu işlemeli ve yeniden bağlanmalıdır.
- Otomatik yeniden bağlanan bağlantı havuzu kütüphaneleri kullanın.
- Kütüphane iç yapıları tarafından oluşturulan bayat soket hataları için Node.js'teki bir `uncaughtException` işleyicisi gibi bir güvenlik ağı ekleyin.
- Yeniden başlatma politikalarına dokunmayın. Otomatik yönetilirler.
- Diğer servislere Docker DNS adlarıyla değil, servis adıyla bağlanın.

[Kalp atışı şablonu](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) bir başvuru uygulamasıdır.

## İlgili sayfalar

- [Rediacc Kuralları](/en/docs/rules-of-rediacc)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Depolar](/en/docs/repositories)
- [Canlı taşıma eğitimi](/en/docs/tutorial-live-migration)
