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
sourceHash: "d9a509cf877e79ad"
sourceCommit: "0eb7a1dfb98a45a151eee6938f761aa536c07264"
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

1. Yürürlükteki politikayı ve nereden geldiğini `rdc backup retention my-app` ile okuyun.
2. Bir sonraki süpürmenin neyi sileceğini ve ne kadar alan açacağını görmek için `preview` çalıştırın. Hiçbir şey silinmez.
3. En az bir kuralla `set` çalıştırın. `set` her kuralın yerini alır; bu yüzden her seferinde politikanın tamamını verin. Kuralsız `set` reddedilir.
4. Varsayılana dönmek için `clear` çalıştırın. Bu hiçbir zaman hiçbir şeyi saklama veya her şeyi saklama anlamına gelmez.

| Kural | Saklar |
|------|-------|
| `--keep-last <n>` | En son anlık görüntüleri |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | O sayıda dönemin her birinin en yeni anlık görüntüsünü |
| `--keep-within <duration>` | Akışın en yenisinden başlayarak o süre içindeki her anlık görüntüyü, örneğin `24h` |
| `--stream <id>` | Politikayı tek bir akışa uygular |

Bir strateji, depoları için politikayı taşıyabilir: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`; `--retention none` onu kaldırır. Denetimlerini geçen anlık görüntüler de korunur, bkz. [Doğrulama ve onarım](/tr/docs/backup-restore-verify).

Tek bir anlık görüntü `rdc backup snapshots delete my-app <snapshot-id>` ile silinir ve yalnızca onun kullandığı veriler bir sonraki çöp toplamayla serbest bırakılır. Bir fork'un anlık görüntüsünü uygulamasının adıyla silme isteği reddedilir; bu yüzden fork'u `my-app:test` olarak adlandırın. Bir anlık görüntünün deposu artık yapılandırmada yoksa, onu bir insan terminalde kimliğini yazarak siler. Uygulamadan yalnızca fork'lar kaldığında `rdc backup purge --lineage <id>` için de aynısı geçerlidir.

## Geciktirilmiş yok etme

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

`D` günlük (0 ile 30 arası) bir pencerede, bir anlık görüntü silme, bir depo temizliği (`rdc backup purge`) ve daha azını saklayan bir saklama değişikliği `D` gün bekler ve o zamana kadar `undelete` veya `purge --cancel` ile geri alınabilir. Silinen bir anlık görüntü beklerken geri yüklenmeye devam eder ve sahip ile yöneticiler hemen bilgilendirilir. Daha fazlasını saklayan bir değişiklik hemen uygulanır. Baytlar, istekten `D + 7` gün sonra kaldırılır.

Sınırlar: pencereyi nesne deposu değil, hesap sunucusu uygular; bu yüzden bu WORM depolama değildir. Süreyi bekleyen bir sahibe veya yöneticiye karşı, tek bir hedef varken de depolamanın kendisinin kaybına karşı koruma sağlamaz.

## Canlı ve bekleyen depolama

`rdc backup usage` iki rakam bildirir. Canlı, saklanan anlık görüntülerin geri yükleyebildiği miktardır ve plan kotasına yalnızca o sayılır. Bekleyen, artık hiçbir saklanan anlık görüntünün adlandırmadığı, silinmeden önce 7 günlük bir ek süre boyunca tutulan ve ücretlendirilmeyen depolamadır.

Bekleyen depolama, plan kotasının iki katıyla sınırlıdır. Sınırın üzerinde, 60 dakikadan kısa süre önce kayıt yapmış bir akışın yeni yüklemesi boşalana kadar reddedilir ve çalıştırma ıskalanmış hedef sayılır. Saatlik veya daha yavaş çalışan bir akış hiçbir zaman reddedilmez. `rdc backup reconcile --check`, saklanan bayt defterini depoyla karşılaştırır ve fark varsa 1 koduyla çıkar.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Temizleme](/tr/docs/pruning)
- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
