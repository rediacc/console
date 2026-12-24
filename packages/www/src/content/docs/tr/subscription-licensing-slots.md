---
title: "Makineler ve Kümeler"
description: "Bir lisansın kaç makineyi kapsadığı, yeni bir makinenin ilk 7 gün neden ücretsiz olduğu, sınırın üstünde ne olduğu ve kümelerin nasıl sayıldığı."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: tr
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Makineler ve Kümeler

Bir lisans, uygulamalarınızı çalıştıran en fazla 5 makineyi aynı anda kapsar. Eklediğiniz bir makine ilk 7 gün ücretsizdir.

## Bir makine nasıl sayılır

- Bir makine, ilk uygulama lisansından sonraki sekizinci günden itibaren, geçerli bir lisansı olduğu sürece sayılır.
- Aynı anda planınızın kapsadığı kadar yeni makineniz olabilir; siparişinizde başka bir sayı yoksa hiçbir zaman 100'den fazla olamaz. Bir makine daha için yeni iş reddedilir ve hiçbir şey oluşturulmaz. Kendi verilerinizi geri yüklemek orada yine çalışır; `rdc` eskiyse önce onu güncelleyin.
- Bir makine, donanım ve sistem kimliğiyle tanınır. Yeni donanıma taşınan bir makine 40 gün, hiç ödeme yapılmamış ücretsiz bir planda 72 saat aynı makine sayılır. Yeniden kurulan bir sistem yeni bir makinedir.
- Yalnızca gönderilmiş ve hiç başlatılmamış bir kopyayı saklayan makine sayılmaz.

| Plan | Kapsanan makineler | Aynı anda yeni makineler |
|---|---|---|
| Ücretsiz hesap | 2 | 2 |
| Professional, koşulları karşılarsanız ücretsiz | 3 (onay tamamlanana kadar 1) | 3 (1) |
| Professional | Lisans başına 5 | aynı sayı |
| Business | Lisans başına 5 | aynı sayı, en fazla 100 |
| Enterprise | Lisans başına 5 veya siparişteki sayı | 100 veya siparişteki sayı |

## Bir makineyi kaldırma

Artık kullanmadığınız bir makineyi kaldırın; yeri hemen boşalır. Üzerinde çalışanlar çalışmaya devam eder. 7 gün sonra hâlâ kullanılıyorsa sonraki yenilemesinde veya yedeğinde kendiliğinden geri gelir ve yeniden sayılır. Bir sahip veya yönetici makineyi kaldırabilir ve bunu 24 saat içinde geri alabilir. İlk 7 günde makineyi ekleyen kişi de kaldırabilir.

## Sınırın üstünde

| Ne zaman | Ne bekler | Ne sürer |
|---|---|---|
| Bir makinenin sayıldığı ve planın dolduğu günden itibaren | Fazla makinelerde yeni işler: oluşturma, kopyalama, buraya taşıma, deneme amaçlı geri yükleme | Çalışan uygulamalar, yeniden başlatmalar, yenilemeler, yedekler |
| 30 gün sonra | Tüm makinelerde aynı işler | Aynısı ve bir uygulamayı kapsanan bir makineye taşımak |
| Kendi verilerinizi geri yükleme | Hiç beklemez. `rdc` eskiyse önce onu güncelleyin | Her makinede çalışır |
| Yeniden plan sınırları içinde | Hiçbir şey | Her şey, hemen |

Bir sahip veya yönetici başkalarını seçmedikçe fazla makineler en son eklenenlerdir. Sahip; fazla sayılacak yeni bir makinenin 5. gününde, planın aşıldığı gün ve bundan 7 ve 23 gün sonra e-posta alır. Sayım yanlış görünüyorsa e-postayı yanıtlayın: bir kişi kontrol eder ve 30 gün durur.

## Aylık depo lisansı düzenlemeleri

Portal kullanım sayfası ve `rdc plan status -m <machine>`, mevcut takvim ayı (UTC) için sayıyı gösterir. Bir uygulama, makine ve ay başına bir kez sayılır. Aynı uygulama için o makinede alınan başka bir lisans, örneğin `rdc plan refresh` ile, sayılmaz. Makinenin kendi yenilemeleri ve başarısız denemeler de sayılmaz.

## Kümeler

Kümeleme, yerel, sertifikalı bir iş ortağından veya doğrudan Rediacc'ten alınan bir Enterprise sözleşmesinin parçasıdır. Self servis bir seçenek değildir.

1. **Bir düğüm bir makinedir.** Kümenin kendisi sayılmaz.
2. **Kurmak ücretsizdir.** Bir düğüm, üzerine bir uygulama yerleştirildiğinde sayılır ve ilk 7 günü her makinede olduğu gibi ücretsizdir.
3. **Mevcut düğümlerdeki bir küme fork'u** makine eklemez.
4. **Bir kümeyi küçültmek** veya yok etmek düğümlerinin yerlerini boşaltır.

Küme için etkinleştirme sayıları siparişte kararlaştırılır. Bu görüşmeyi başlatmak için bkz. [İletişim](/en/contact).

## İlgili sayfalar

- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
- [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal)
