---
title: "Yedek Saklama ve Depolama"
description: "Ne kadar anlık görüntü geçmişinin saklanacağını belirleyin, yıkıcı istekleri geciktirin ve canlı ile bekleyen depolamayı okuyun."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: tr
sourceHash: "c50ad125a89c5353"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Yedek Saklama ve Depolama

Sunucu, saklamayı parça deposu üzerinde uygular; bu yüzden istemci tarafında temizlik gerekmez. Bir politika bir depo soy hattına aittir: bir depo ve fork'ları tek bir geçmişi paylaşır ve ada konan bir politika aileyi kapsar. Her yedek akışı (bir makinedeki bir depo) ayrıca kendi başına korunur; bu yüzden saklama bir akışın en yeni anlık görüntülerini veya mevcut çapasını asla kaldırmaz ve geçmişini temizleyen bir fork başka bir akışın tabanını tüketemez.

Politika tanımlanmamışsa sunucu veya plan varsayılanı uygulanır.

## Politika tanımlama

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Yürürlükteki politikayı ve nereden geldiğini `rdc backup retention my-app` ile okuyun. Ad verilmezse komut yalnızca ayarlanmış politikaları, bir uygulama ve fork'ları tek satırda olacak şekilde listeler.
2. Bir sonraki süpürmenin neyi sileceğini ve ne kadar alan açacağını görmek için `preview` çalıştırın. Hiçbir şey silinmez.
3. En az bir kuralla `set` çalıştırın. `set` her kuralın yerini alır; bu yüzden her seferinde politikanın tamamını verin. Kuralsız `set` reddedilir.
4. Varsayılana dönmek için `clear` çalıştırın. Bu durumda varsayılan uygulanır ve o da eski yedekleri siler. Geciktirilmiş silme penceresi varsa değişiklik daha sonra yürürlüğe girebilir.

| Kural | Saklar |
|------|-------|
| `--keep-last <n>` | En son anlık görüntüleri |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | O sayıda dönemin her birinin en yeni anlık görüntüsünü |
| `--keep-within <duration>` | Akışın en yenisinden başlayarak o süre içindeki her anlık görüntüyü, örneğin `24h` |
| `--stream <id>` | Politikayı tek bir akışa uygular |

Bir strateji, depoları için politikayı taşıyabilir: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`; `--retention none` onu kaldırır. Politika, stratejinin kendisinin kapsadığı uygulamalara gider. Yalnızca bir fork'u kapsayan bir strateji politika ayarlamaz, çünkü fork, geçmişini uygulamasıyla paylaşır. Aynı nedenle, bir uygulamadaki politika onun fork'larının eski yedeklerini de kaldırır.

Farklı politikalara sahip iki strateji aynı uygulamayı kapsadığında iki politika da gönderilmez ve `rdc backup schedule` iki stratejinin de adını verir. Onlara aynı `--retention` değerini verin, uygulamayı birinden çıkarın ya da `retention set` ile uygulamanın kendisi için bir politika ayarlayın. Zaten yürürlükte olan bir politika o zamana kadar kalır ve `rdc backup retention clear my-app` varsayılana döner.

Bir denetimi geçen en yeni anlık görüntüler de korunur, bkz. [Doğrulama ve onarım](/tr/docs/backup-restore-verify).

Tek bir anlık görüntü `rdc backup snapshots delete my-app <snapshot-id>` ile silinir ve yalnızca onun kullandığı veriler bir sonraki çöp toplamayla serbest bırakılır. Bir fork'un anlık görüntüsünü uygulamasının adıyla silme isteği reddedilir; bu yüzden fork'u `my-app:test` olarak adlandırın. Bir anlık görüntünün deposu artık yapılandırmada yoksa, onu bir insan terminalde kimliğini yazarak siler. Uygulamadan yalnızca fork'lar kaldığında `rdc backup purge --lineage <id>` için de aynısı geçerlidir.

## Bir depo silindikten sonra

| Silinen | Bulut yedekleri |
|---------|-------------------|
| Bir uygulama | Makinesi diski sakladığı sürece, yani en az 7 gün, oldukları gibi kalırlar. Bunun ve [silme gecikmesinin](#delayed-destruction) ardından en yeni anlık görüntüler 90 gün saklanır, ardından süreleri dolar. `rdc repo delete my-app --now --purge-backups` kullanılırsa, gecikme sona erdiğinde tümü silinir |
| Bir fork | Silinene kadar kalır ve plan kotasına sayılır |

Silinen bir fork'un anlık görüntüleri, uygulamasınınkilerle birlikte saklanır. Bunları yukarıdaki gibi bir kişi tek tek siler. `rdc backup purge my-app`, silme gecikmesi sona erdiğinde, uygulamanın tüm yedekleriyle birlikte hepsini topluca siler.

## Geciktirilmiş yok etme

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D` günlük (0 ile 30 arası, varsayılan 7) bir pencerede, bir anlık görüntü silme, bir depo temizliği (`rdc backup purge`) ve daha azını saklayan bir saklama değişikliği `D` gün bekler ve o zamana kadar `undelete` veya `purge --cancel` ile geri alınabilir. Silinen bir anlık görüntü beklerken geri yüklenmeye devam eder ve sahip ile yöneticiler hemen bilgilendirilir. Daha fazlasını saklayan bir değişiklik hemen uygulanır. Bir temizlik, pencere sona erdiğinde verileri siler. Bir anlık görüntü silindikten veya daha azını saklayan bir değişiklik yapıldıktan sonra veriler, istekten `D + 7` gün sonra kaldırılır.

Sınırlar: pencereyi nesne deposu değil, hesap sunucusu uygular; bu yüzden bu WORM depolama değildir. Süreyi bekleyen bir sahibe veya yöneticiye karşı, tek bir hedef varken de depolamanın kendisinin kaybına karşı koruma sağlamaz.

## Canlı ve bekleyen depolama

`rdc backup usage` iki rakam bildirir. Canlı, saklanan anlık görüntülerin geri yükleyebildiği miktardır ve plan kotasına yalnızca o sayılır. Bekleyen, artık hiçbir saklanan anlık görüntünün adlandırmadığı, silinmeden önce 7 günlük bir ek süre boyunca tutulan ve ücretlendirilmeyen depolamadır.

Bekleyen depolama, plan kotasının iki katıyla sınırlıdır. Sınırın üzerinde, 60 dakikadan kısa süre önce kayıt yapmış bir akışın yeni yüklemesi boşalana kadar reddedilir ve çalıştırma [koruma hedefini](/tr/docs/backup-restore-critical) kaçırır. Saatlik veya daha yavaş çalışan bir akış hiçbir zaman reddedilmez. `rdc backup reconcile --check`, saklanan bayt defterini depoyla karşılaştırır ve fark varsa 1 koduyla çıkar.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Temizleme](/tr/docs/pruning)
- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
