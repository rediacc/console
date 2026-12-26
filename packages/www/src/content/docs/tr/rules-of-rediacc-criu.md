---
title: "Canlı Taşıma Kuralları"
description: "rdc'nin bu sürümde --checkpoint ve --skip-checkpoint ile ne yaptığı ve seçeneğin şimdiye kadar neler gerektirdiği."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: tr
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Canlı Taşıma Kuralları

> `--checkpoint` bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar. Bu sayfa, sonraki bir sürümde geri gelebilecekleri anlatır.

| Komut | Etki |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Bu sürümde reddediliyor. Uygulama kendi diskinden başlar. |
| `rdc repo up <repo> --skip-checkpoint` | Bu sürümde etkisi yoktur: uygulama her zaman kendi diskinden başlar. |

## Sonraki bir sürümde

Seçenek sonraki bir sürümde geri gelebilir. Şimdiye kadar gerektirdikleri şunlardı.

Kontrol noktası ve geri yükleme (CRIU), çalışan konteynerlerin bellek durumunu kaydeder; böylece konteynerler kaldıkları yerden, aynı makinede ya da başka bir makinede devam eder. Konteyner başına isteğe bağlıdır ve uygulamalar, bir geri yüklemenin neden olduğu bağlantı sıfırlamalarına dayanabilmelidir.

### Bir etiketle katılma

Süreç durumunun korunması gereken her konteynere `rediacc.checkpoint=true` ekleyin. Veritabanları ve önbellekler gibi etiketsiz konteynerler sıfırdan başlar ve kendi mekanizmalarıyla (bir write-ahead log veya yalnızca eklemeli bir dosya) kurtarılır. CRIU, `rdc machine setup` tarafından kurulur.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

CRIU yeteneklerini elle ayarlamayın. `renet compose`, etiketli bir konteynerin ihtiyaç duyduğu en azı ekler: küçük bir ek yetenek kümesi, AppArmor kısıtlaması olmaması ve ana makine kullanıcı ad alanı. Etiketsiz konteynerler daha sıkı varsayılan duruşunu korur. Docker'ın varsayılan seccomp profili yerinde kalır.

### Kontrol noktası akışları

`repo up`, kontrol noktası verisi varsa onu otomatik geri yükler. Bellek görüntüsü, yalnızca alındığı andan beri diskte hiçbir şey çalışmadıysa geri yüklenir. Aksi halde uygulama kendi diskinden başlar ve rdc bunu bildirir. Geri yükleme compose `depends_on` sırasını izler: önce veritabanları başlar ve sağlıklı hâle gelir, ardından etiketli uygulama konteynerleri geri yüklenir.

Üst deponun adreslerini tutan geri yüklenmiş süreçler bunun yerine fork'un kendi servislerine ulaşır; böylece fork'un verisini kullanır ve üst deponunkini asla kullanmaz.

### Geri yüklemeden sağ çıkan uygulamalar yazma

- **TCP bağlantıları geri yüklemeden sonra bayattır.** Desteklenen hiçbir akış kurulmuş bağlantıları korumaz; bu yüzden her kalıcı bağlantı (veritabanı havuzları, websocket'ler, kuyruklar) `ECONNRESET` durumunu işlemeli ve yeniden bağlanmalıdır.
- Otomatik yeniden bağlanan bağlantı havuzu kütüphaneleri kullanın.
- Kütüphane iç yapıları tarafından oluşturulan bayat soket hataları için Node.js'teki bir `uncaughtException` işleyicisi gibi bir güvenlik ağı ekleyin.
- Yeniden başlatma politikalarına dokunmayın. Otomatik yönetilirler.
- Diğer servislere Docker DNS adlarıyla değil, servis adıyla bağlanın.

[Kalp atışı şablonu](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) bir başvuru uygulamasıdır.

### Kontrol noktası ve geri yükleme limitleri

Kontrol noktalarının şu kısıtları vardır:

- **Çekirdek.** Her iki makinede de Linux 6.1 veya daha yenisi.
- **Ana makine ağı.** Özel ağ yapılandırmalarındaki konteynerler kontrol noktasına alınamaz.
- **Bellek.** Kontrol noktası, sürecin yerleşik belleği kadar büyüktür. 4 GB önbelleğe alan bir süreç 4 GB'lık bir kontrol noktası üretir.
- **Aynı makinede canlı fork.** `rdc repo fork <name> --tag <tag> --checkpoint` ve ardından `rdc repo up`, üst depo çalışırken çalışır. Geri yüklenen süreçler üst deponun adreslerinden fork'un kendi adreslerine yönlendirilir ve geri yüklenen bir TCP bağlantısının ilk yeniden kullanımı yine de başarısız olur.

## İlgili sayfalar

- [Rediacc Kuralları](/en/docs/rules-of-rediacc)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Depolar](/en/docs/repositories)
- [Canlı taşıma eğitimi](/en/docs/tutorial-live-migration)
