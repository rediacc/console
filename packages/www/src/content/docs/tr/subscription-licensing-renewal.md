---
title: "Makinelerde Lisans Yenileme"
description: "Makinelerin gözetimsiz yedekler için kendi lisanslarını nasıl yenilediği ve engellenmiş bir yedeğin nasıl okunacağı."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: tr
sourceHash: "d06447a562a9bdfe"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Makinelerde Lisans Yenileme

Zamanlanmış yedekler gözetimsiz çalışır ve süresi dolmamış bir lisans gerektirir. Bir fork'un lisansı en fazla 7 gün sürer ve makineler hesap kimlik bilgisi tutmaz. Kendi kendine yenileme bu boşluğu kapatır: bir makine, token veya oturum açmadan, kendi kurulu lisansından yenilenir.

## Yenileme nasıl çalışır

Her lisans, onu imzalayan hesap sunucusunun adresini kaydeder. Makine kurulu lisansını o sunucuya sunar; sunucu kendi imzasını doğrular ve yeni geçerlilikli taze bir lisans döndürür. Makine onu kurar ve yeniden doğrular. İki hesap sunucusuna hizmet veren bir makine her birine karşı yenilenir. Yenileme ayrıca bir VM taşımasından sonra lisansı makineye yeniden bağlar.

Her zamanlanmış yedek önce bir yenileme dener. Deneme elinden gelenin en iyisidir; bu yüzden bir ret, bir ağ sorunu veya daha eski bir Rediacc ajanı yedeğin kendisini asla engellemez. Yenileme makinede elle de çalıştırılabilir:

```bash
sudo renet license renew
```

Süresi dolmuş tek bir depo, aynı makinedeki diğerlerini engellemez.

## Bir yenilemenin reddedilme nedenleri

| Neden | Çözüm |
|---|---|
| Abonelik sona erdi, askıya alındı veya ek süresini aştı | Faturalandırma. Abonelik etkinleşince yenileme sürer |
| Yetki devri sertifikasının süresi doldu veya iptal edildi | Sertifikayı şirket içi sunucuda yenileyin |
| Makine artık eşleşmiyor ve 40 günlük ek süre geçti | Mevcut makineden yeniden düzenleyin |
| Ücretsiz sağlanan bir planda yenileme kuruluşu makine sınırının üstüne çıkaracak ve ücretli planının bitişini izleyen 30 gün geçmiş (`RENEWAL_OVER_MACHINE_LIMIT`) | Artık kullanmadığınız bir makineyi kaldırın, boştaki bir yuvanın son etkinliğinden 5 saat sonra serbest kalmasını bekleyin veya ücretli bir plan seçin. Ücretli bir planda bu yenileme asla reddedilmez |

Reddedilen bir yenileme, kurulu lisansa dokunmaz ve makine kesin olarak sona erene kadar onunla çalışmaya devam eder.

## Engellenmiş bir yedeği okuma

Lisanslama bir yedeği reddettiğinde makine bunu kaydeder. Şununla denetleyin:

```bash
rdc machine status <machine> --licenses
```

`backups` sütunu nedeniyle birlikte `BLOCKED` gösterir ve aynı metin tablonun altında bir hata olarak yazdırılır. `renewed` sütunu, son gözetimsiz yenilemenin sonucunu, sunucunun ret koduyla birlikte gösterir; bu kod bir faturalandırma sorununu bir sertifika sorunundan ayırır. Başarılı bir yenileme ya da denetimini geçen bir yedek işareti temizler. Hiçbir şeyin onaylanması gerekmez.

## İlgili sayfalar

- [Her işlemin ihtiyaç duyduğu](/en/docs/subscription-licensing-operations)
- [Makine yuvaları ve kümeler](/en/docs/subscription-licensing-slots)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
