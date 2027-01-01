---
title: "Makinelerde Lisans Yenileme"
description: "Makinelerin gözetimsiz yedekler için kendi lisanslarını nasıl yenilediği ve engellenmiş bir yedeğin nasıl okunacağı."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: tr
sourceHash: "eae778938efb6be3"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Makinelerde Lisans Yenileme

Zamanlanmış yedekler gözetimsiz çalışır ve süresi dolmamış bir lisans gerektirir. Bir fork'un lisansı en fazla 7 gün sürer ve makineler hesap kimlik bilgisi tutmaz. Kendi kendine yenileme bu boşluğu kapatır: bir makine, token veya oturum açmadan, kendi kurulu lisansından yenilenir.

## Yenileme nasıl çalışır

Her lisans, onu imzalayan hesap sunucusunun adresini kaydeder. Makine kurulu lisansını o sunucuya sunar; sunucu kendi imzasını doğrular ve yeni geçerlilikli taze bir lisans döndürür. Makine onu kurar ve yeniden doğrular. İki hesap sunucusuna hizmet veren bir makine her birine karşı yenilenir. Yenileme ayrıca bir VM taşımasından sonra lisansı makineye yeniden bağlar.

Her zamanlanmış yedek önce bir yenileme dener. Deneme elinden gelenin en iyisidir; bu yüzden bir ret, bir ağ sorunu veya daha eski bir Rediacc ajanı yedeğin kendisini asla engellemez. Lisanslar iş istasyonundan elle de tazelenebilir:

```bash
rdc plan refresh -m <machine>
```

Oturum açıkken komut, makinenin lisanslarını hesaptan yeniden alır. Oturum açılmamışsa makine, yedeklemeden önce olduğu gibi, süresi gelen kendi lisanslarını yeniler.

Süresi dolmuş tek bir depo, aynı makinedeki diğerlerini engellemez.

## Bir yenilemenin reddedilme nedenleri

| Neden | Çözüm |
|---|---|
| Abonelik sona erdi, askıya alındı veya ek süresini aştı | Faturalandırma. Abonelik etkinleşince yenileme sürer |
| Yetki devri sertifikasının süresi doldu veya iptal edildi | Sertifikayı şirket içi sunucuda yenileyin |
| Makine artık eşleşmiyor ve 40 günlük ek süre geçti | Mevcut makineden yeniden düzenleyin |

Bir yenileme hiçbir zaman makine sayısı yüzünden veya bir makine kaldırıldığı için reddedilmez.

Reddedilen bir yenileme, kurulu lisansa dokunmaz ve makine kesin olarak sona erene kadar onunla çalışmaya devam eder.

## Engellenmiş bir yedeği okuma

Lisanslama bir yedeği reddettiğinde makine bunu kaydeder. Şununla denetleyin:

```bash
rdc machine status <machine> --licenses
```

`backups` sütunu nedeniyle birlikte `BLOCKED` gösterir ve aynı metin tablonun altında bir hata olarak yazdırılır. `renewed` sütunu, son gözetimsiz yenilemenin sonucunu, sunucunun ret koduyla birlikte gösterir; bu kod bir faturalandırma sorununu bir sertifika sorunundan ayırır. Başarılı bir yenileme ya da denetimini geçen bir yedek işareti temizler. Hiçbir şeyin onaylanması gerekmez.

## İlgili sayfalar

- [Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations)
- [Makineler ve kümeler](/tr/docs/subscription-licensing-slots)
- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
