---
title: Yedek Limitleri ve Kotası
description: Rediacc yedekleri için eşzamanlılık, saklama ve depolama kotası limitleri.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: tr
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# Yedek Limitleri ve Kotası

Yedekler eşzamanlılık kurallarıyla, saklama politikasıyla ve abonelik başına bir depolama kotasıyla sınırlanır.

## Limitler

| Limit | Değer |
|---|---|
| Depo başına anlık görüntü | Depolama kotası dışında sınır yok. Her anlık görüntü bağımsız olarak geri yüklenir |
| Bir deponun eşzamanlı anlık görüntüleri | 1. İkinci bir çalıştırma kuyruğa alınmaz, atlanır. Sonrasında yeniden çalıştırın |
| Eşzamanlı soğuk anlık görüntüler | Veri deposu başına 1. İkinci bir `rdc backup snapshot --cold` hemen reddedilir ve hiçbir şeyi durdurmaz |
| Yedekleme sıklığı | En az aralık yok. Yükleme hızını `rdc backup strategy set <name> --bwlimit "6M"` ile sınırlayın |
| Makineler arası yedekleme | Desteklenir. Hedefin yeterli veri deposu alanına ihtiyacı vardır |

## Saklama

Saklamayı `rdc backup retention set` ile ve `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` veya `--keep-within` bayraklarıyla tanımlayın. Saklama sunucu tarafında uygulanır. Bir politikayı `rdc backup retention preview` ile önizleyin. `rdc backup retention clear` politikayı kaldırır ve planın veya sunucunun varsayılanı yeniden geçerli olur. Her planın bu değerler için kendi üst sınırı vardır.

## Depolama kotası

Anlık görüntüler, tekilleştirmeden sonra tutulan **fiziksel benzersiz saklanan baytlar** cinsinden abonelik başına ölçülen barındırılan parça depolamaya gider. Veri paylaşan anlık görüntüler ve tek bir fork ailesindeki depolar, o veriyi bir kez sayar. Plan başına kota [fiyatlandırma sayfasındadır](/tr/pricing). Bir abonelik kendi geçersiz kılmasını taşıyabilir; bu yüzden gerçek rakamı denetleyin:

```bash
rdc backup usage
```

Kayıtlı (ücretsiz) hesapların barındırılan depolaması yoktur ve kendi S3 depolarına yedekler.

Kota, veri taşınmadan önce denetlenir. Kotayı aşacak bir anlık görüntü, makine yükleme istediğinde reddedilir. Tam kotaya ulaşmaya izin verilir, bir bayt fazlası reddedilir. Hâlâ süren yüklemeler kullanılmış sayılır. Kotanın aşılması hiçbir şeyi silmez: yeni yüklemeler durur ve mevcut anlık görüntüler kalır.

## Bir abonelik sona erdiğinde

Yedek depolama salt okunur olur. Mevcut anlık görüntüler okunabilir kalır ve yenileri yüklenmez. Ücretli bir plan sona erip hesap Ücretsiz plana geçtiğinde veri en az **30 gün** saklanır ve sonra silinir. Bir aboneliğin süresi bu geçiş olmadan dolarsa veri **60 gün** saklanır. Askıya alma tek başına hiçbir şeyi silmez. Abonelikteki bir iade silmeyi duraklatır.

`rdc repo push` ile yapılan makineler arası kopyalar bu kotayı kullanmaz. Hedef veri deposuna iner ve onun boş alanıyla sınırlıdır.

## İlgili sayfalar

- [Yedekleme Hedefleri](/en/docs/backup-destinations)
- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Sınırlar ve Kotalar](/en/docs/limits)
