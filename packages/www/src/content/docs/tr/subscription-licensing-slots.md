---
title: "Makine Yuvaları ve Kümeler"
description: "Kayan lisansların makine yuvalarını nasıl aldığı ve bıraktığı, bir lisansın bir ayda kaç farklı makineyi kapsadığı, düzenlemenin yenilemeden nasıl farklılaştığı ve kümelerin nasıl ölçüldüğü."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: tr
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "d70e522df19cda3102569ac14254f1ff060e34b5"
---

# Makine Yuvaları ve Kümeler

Her kayan lisans aynı anda bir makineyi kapsar. Hesap sunucusu hangi makinelerin bir yuva tuttuğunu izler ve abonelik üzerinde kapasite eklemeyi reddeder. Plan başına lisans sayısı [fiyatlandırma sayfasındadır](/en/pricing).

## Bir yuva nasıl tutulur

Bir makine; bir sunucu oluştururken, kopyalarken, taşırken veya geri yüklerken ya da çalışan bir sunucunun lisansını yenilerken ve sonrasındaki 5 saat boyunca bir yuva tutar. Bu işlemlerin her biri 5 saati yeniden başlatır, ardından yuva kendiliğinden serbest kalır. Makinedeki her lisans hâlâ güncel olduğu için hiçbir şeyi değiştirmeyen bir lisans yenilemesi yuva tutmaz. Bu anların dışında çalışan bir sunucu yuva tutmaz ve her durumda çalışmaya devam eder. Bu nedenle tek bir yuva, aşağıdaki aylık sınır içinde, bir ayda birkaç makineye sırayla hizmet verebilir.

Üst sınır abonelikten gelir; bu yüzden müzakere edilmiş bir sayı ayarlandığı anda yürürlüğe girer. Ücretsiz planda 1 yuva, koşulları karşılayana ücretsiz Professional planda 3 yuva, ücretli bir planda ise her kayan lisans için bir yuva vardır.

### Bir ayda farklı makineler

Hizmet Şartları'nın 2026-12-18 sürümünün yürürlüğe girdiği 17 Ocak 2027'den itibaren her lisans, bir takvim ayında (UTC) sırayla en fazla 5 farklı makineyi kapsar. Ücretsiz sağlanan bir planda bu sayı makine yuvası başına 3'tür: Ücretsiz planda ayda 3 makine, ücretsiz Professional planda 9 makine, ücretsiz Professional geçici limitlerle çalışırken 3 makine. Sayılar tüm abonelikte ortak sayılır ve bir Sipariş Formu başka bir sayı belirleyebilir.

- Yalnızca o ay henüz sayılmamış bir makineye lisans vermek reddedilir. O ay zaten sayılmış bir makinedeki yenilemeler, yedeklemeler ve çalışmalar asla reddedilmez.
- [Bir VM'yi taşıma](/en/docs/subscription-licensing-operations#moving-a-vm) bölümündeki 40 günlük ek süre içinde yeni donanıma taşınan bir sunucu aynı makine sayılır.

## Düzenleme engeller, yenileme engellemez

- **Yeni bir lisans düzenlemek üst sınırda durur.** Her yuva doluyken, yuva tutmayan bir makinede sunucu oluşturmak, kopyalamak, taşımak veya geri yüklemek `MAX_MACHINES_REACHED` ile başarısız olur ve hiçbir şey sağlanmaz. Bir yuva boşaldığında veya lisans eklendiğinde yeniden çalışır.
- **Ücretli bir planda mevcut bir lisansı yenilemek asla durmaz.** Her yuva doluyken yenilenen bir makine, ister kendisi yenilensin ister `rdc` onun yerine yenilesin, çalışmaya devam eder ve yuvası limit aşımı olarak işaretlenir. İşaret portalda Settings > Usage > Machine slots altında ve `rdc plan status` içinde görünür ve makine limit içine döndüğünde temizlenir. Yedeklemeler sürer.
- **Ücretsiz sağlanan bir planda limiti aşan bir yenileme reddedilir**; kod `RENEWAL_OVER_MACHINE_LIMIT` olur ve ücretli bir planın bitişini izleyen 30 gün bunun dışındadır. Kurulu lisans yerinde kalır ve makine kesin olarak sona erene kadar onunla çalışmaya devam eder.

Ücretli bir planda, zaten sahip olduğu bir lisansı yenileyen bir makine yeni kapasite değildir ve onu reddetmek, zaten ödenmiş altyapıdaki yedekleri durdurur.

## Aylık depo lisansı düzenlemeleri

Portal kullanım sayfası ve `rdc plan status -m <machine>`, mevcut takvim ayı (UTC) için sayıyı gösterir. Sayı, ilk kez yapılan düzenlemeleri ve yeni imzalanmış bir lisans döndüren yenilemeleri içerir. Başarısız denemeler ve değişmeyen toplu girdiler sayılmaz.

## Kümeler

Kümeleme, ülkenizdeki sertifikalı bir iş ortağından veya doğrudan Rediacc'ten alınan bir Enterprise sözleşmesinin parçasıdır. Self servis bir seçenek değildir.

1. **Bir düğüm bir makinedir.** Bir kümenin lisans kimliği yoktur. Her düğüm bağımsız bir makine gibi sayılır.
2. **Havuzlama yok.** Bir düğüm, üzerine ilk kez bir depo yerleştirildiğinde, aynı 5 saatlik tutmayla kendi yuvasını alır.
3. **Kurmak ücretsizdir, yerleştirmek ölçülür.** Kümeyi oluşturmak, düğümleri katmak ve kontrol düzlemini ayağa kaldırmak yuva kullanmaz. Ölçüm, bir depo bir düğüme indiğinde başlar.
4. **Bir küme fork'u yeniden ölçülür.** Fork'lanmış bir kümedeki her depo, ilk kullanımda kendi lisansını alır. Bir depoyu makineler arasında taşımak lisansını korur.
5. **Yenileme yumuşak kalır.** Sayısını aşan bir küme çalışmaya devam eder ve limit aşan düğümlerini bildirir. Bir düğüm eklemek yine üst sınırda durur.

Küme için etkinleştirme sayıları siparişte kararlaştırılır. Bu görüşmeyi başlatmak için bkz. [İletişim](/en/contact).

## İlgili sayfalar

- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
- [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal)
