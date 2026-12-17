---
title: "Makine Yuvaları ve Kümeler"
description: "Kayan lisansların makine yuvalarını nasıl aldığı ve bıraktığı, düzenlemenin yenilemeden nasıl farklılaştığı ve kümelerin nasıl ölçüldüğü."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: tr
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Makine Yuvaları ve Kümeler

Her kayan lisans bir makineyi kapsar. Hesap sunucusu hangi makinelerin bir yuva tuttuğunu izler ve abonelik üzerinde kapasite eklemeyi reddeder. Plan başına lisans sayısı [fiyatlandırma sayfasındadır](/en/pricing).

## Bir yuva nasıl tutulur

Bir makine; bir sunucu oluştururken, kopyalarken, taşırken veya geri yüklerken ya da çalışan bir sunucunun lisansını yenilerken ve sonrasındaki 5 saat boyunca bir yuva tutar. Bu işlemlerin her biri 5 saati yeniden başlatır, ardından yuva kendiliğinden serbest kalır. Bu anların dışında çalışan bir sunucu yuva tutmaz ve her durumda çalışmaya devam eder. Bu nedenle tek bir yuva, hepsi aynı anda etkin olmadıkça, bir ay boyunca birkaç makineyi kapsayabilir.

Üst sınır abonelikten gelir; bu yüzden müzakere edilmiş bir sayı ayarlandığı anda yürürlüğe girer. Ücretsiz planda 1 yuva, koşulları karşılayana ücretsiz Professional planda 3 yuva, ücretli bir planda ise her kayan lisans için bir yuva vardır.

## Düzenleme engeller, yenileme engellemez

- **Yeni bir lisans düzenlemek üst sınırda durur.** Her yuva doluyken istek `MAX_MACHINES_REACHED` ile başarısız olur ve hiçbir şey sağlanmaz.
- **Mevcut bir lisansı yenilemek asla durmaz.** Her yuva doluyken yenilenen bir makine çalışmaya devam eder ve yuvası limit aşımı olarak işaretlenir. İşaret portalda Settings > Usage > Machine slots altında ve `rdc plan status` içinde görünür ve makine limit içine döndüğünde temizlenir.

Zaten sahip olduğu bir lisansı yenileyen bir makine yeni kapasite değildir ve onu reddetmek, zaten ödenmiş altyapıdaki yedekleri durdurur.

## Aylık depo lisansı düzenlemeleri

Portal kullanım sayfası ve `rdc plan status -m <machine>`, mevcut takvim ayı (UTC) için sayıyı gösterir. Sayı, ilk kez yapılan düzenlemeleri ve yeni imzalanmış bir lisans döndüren yenilemeleri içerir. Başarısız denemeler ve değişmeyen toplu girdiler sayılmaz.

## Kümeler

Kümeleme, bir Enterprise sözleşmesinin parçası olarak partnerler aracılığıyla satılır. Self servis bir seçenek değildir.

1. **Bir düğüm bir makinedir.** Bir kümenin lisans kimliği yoktur. Her düğüm bağımsız bir makine gibi sayılır.
2. **Havuzlama yok.** Bir düğüm, üzerine ilk kez bir depo yerleştirildiğinde, aynı 5 saatlik tutmayla kendi yuvasını alır.
3. **Kurmak ücretsizdir, yerleştirmek ölçülür.** Kümeyi oluşturmak, düğümleri katmak ve kontrol düzlemini ayağa kaldırmak yuva kullanmaz. Ölçüm, bir depo bir düğüme indiğinde başlar.
4. **Bir küme fork'u yeniden ölçülür.** Fork'lanmış bir kümedeki her depo, ilk kullanımda kendi lisansını alır. Bir depoyu makineler arasında taşımak lisansını korur.
5. **Yenileme yumuşak kalır.** Sayısını aşan bir küme çalışmaya devam eder ve limit aşan düğümlerini bildirir. Bir düğüm eklemek yine üst sınırda durur.

Küme için etkinleştirme sayıları siparişte kararlaştırılır. Bu görüşmeyi başlatmak için bkz. [İletişim](/en/contact).

## İlgili sayfalar

- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
- [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal)
