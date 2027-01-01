---
title: "Makineler ve Kümeler"
description: "Bir lisansın kaç makineyi kapsadığı, yeni bir makinenin ilk 7 gün neden ücretsiz olduğu, sınırın üstünde ne olduğu ve kümelerin nasıl sayıldığı."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: tr
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Makineler ve Kümeler

Bir lisans, müşterinin uygulamalarını çalıştıran en fazla 5 makineyi aynı anda kapsar. Yeni bir makine ilk 7 gün ücretsizdir; bu yüzden başka bir makinede kısa bir test, taşıma veya değiştirme ek lisans gerektirmez. Plan başına lisans sayısı [fiyatlandırma sayfasındadır](/tr/pricing).

## Bir makine nasıl sayılır

<!-- proof: machine-limits, machine-judgement -->

- Bir makine, ilk uygulama lisansından sonraki sekizinci günden itibaren ve üzerindeki bir uygulamanın yenileme tarihi geçmemiş bir lisansı olduğu sürece sayılır.
- Aynı anda planın kapsadığı kadar yeni makine olabilir; siparişte başka bir sayı yoksa hiçbir zaman 100'den fazla olamaz. Bu sayıyı aşan bir makinede yeni iş reddedilir ve hiçbir şey oluşturulmaz. Müşterinin kendi verilerini geri yüklemesi orada yine çalışır; `rdc` eskiyse önce güncellenmelidir.
- Bir makine, donanım ve sistem kimliğiyle tanınır. Yeni donanıma taşınan bir makine, lisansı düzenlendiği tarihten itibaren 40 gün içinde, hiç ödeme yapılmamış ücretsiz bir planda ise 72 saat içinde yenilenirse aynı makine sayılır. Yeniden kurulan bir sistem yeni bir makinedir.
- Yalnızca gönderilmiş ve hiç başlatılmamış bir kopyayı saklayan makine sayılmaz.

| Plan | Kapsanan makineler | Aynı anda yeni makineler |
|---|---|---|
| Ücretsiz hesap | 2 | 2 |
| Professional, koşulları karşılayanlar için ücretsiz | 3 (onay tamamlanana kadar 1) | 3 (1) |
| Professional | Lisans başına 5 | aynı sayı |
| Business | Lisans başına 5 | aynı sayı, en fazla 100 |
| Enterprise | Lisans başına 5 veya siparişteki sayı | 100 veya siparişteki sayı |

## Bir makineyi kaldırma

<!-- proof: new-work-judgement -->

Artık kullanılmayan bir makine kaldırıldığında yeri hemen boşalır. Üzerindeki her şey çalışmaya devam eder: uygulamalar, lisans yenilemeleri, yedekler ve müşterinin kendi verilerini geri yüklemesi. Orada yalnızca yeni işler 7 gün bekler. Makine 7 gün sonra hâlâ kullanılıyorsa kendiliğinden geri gelir ve yeniden sayılır. Kapatılmış bir makine kaldırılmış olarak kalır. Bir sahip veya yönetici her makineyi kaldırabilir ve bunu 24 saat içinde geri alabilir. İlk 7 günde makineyi ekleyen kişi de onu kaldırabilir ve aynı şekilde geri alabilir.

## Sınırın üstünde

<!-- proof: machine-judgement, new-work-judgement -->

Planın kapsadığından fazla makine olduğunda çalışan hiçbir şey durmaz ve ek ücret yoktur.

| Ne zaman | Ne bekler | Ne sürer |
|---|---|---|
| Bir makinenin sayıldığı ve planın dolduğu günden itibaren | Fazla makinelerde yeni işler: oluşturma, kopyalama, oraya taşıma, deneme amaçlı geri yükleme | Çalışan uygulamalar, yeniden başlatmalar, yenilemeler, yedekler |
| 30 gün sonra | Tüm makinelerde aynı işler | Aynısı ve bir uygulamayı kapsanan bir makineye taşımak |
| Müşterinin kendi verilerini geri yüklemesi | Hiç beklemez. `rdc` eskiyse önce güncellenmelidir | Her makinede çalışır, kaldırılmış bir makinede de |
| Bir makine kaldırıldıktan veya lisans eklendikten sonra yeniden plan sınırları içinde | Hiçbir şey | Her şey, hemen |

Bir sahip veya yönetici başkalarını seçmedikçe fazla makineler en son eklenenlerdir. Sahip; fazla sayılacak yeni bir makinenin 5. gününde, planın aşıldığı gün ve bundan 7 ve 23 gün sonra e-posta alır. Son üçü fazla makineleri ve tüm makinelerde yeni işlerin hangi günden itibaren bekleyeceğini belirtir. Bu süre, planın aşıldığını bildiren e-postayla başlar. Sayım yanlış görünüyorsa e-posta yanıtlanabilir veya [desteğe](/tr/contact) yazılabilir: bir kişi kontrol eder. Yanıt gelene kadar sayım yüzünden hiçbir iş beklemez ve 30 gün durur.

## Aylık depo lisansı düzenlemeleri

Portal kullanım sayfası ve `rdc plan status -m <machine>`, mevcut takvim ayı (UTC) için sayıyı gösterir. Bir uygulama, makine ve ay başına bir kez sayılır. Aynı uygulama için o makinede alınan başka bir lisans, örneğin `rdc plan refresh` ile, sayılmaz. Makinenin kendi yenilemeleri ve başarısız denemeler de sayılmaz.

## Kümeler

Kümeleme, yerel, sertifikalı bir iş ortağından veya doğrudan Rediacc'ten alınan bir Enterprise sözleşmesinin parçasıdır. Self servis bir seçenek değildir.

1. **Bir düğüm bir makinedir.** Kümenin kendisi sayılmaz, ancak uygulama çalıştıran her düğüm sayılır.
2. **Kurmak ücretsizdir.** Kümeyi oluşturmak, düğümleri katmak ve kontrol düzlemini ayağa kaldırmak lisans gerektirmez. Bir düğüm, üzerine bir uygulama yerleştirildiğinde sayılır ve ilk 7 günü her makinede olduğu gibi ücretsizdir.
3. **Mevcut düğümlerdeki bir küme fork'u** makine eklemez. Fork'lanmış kümedeki her depo, ilk kullanımda kendi lisansını alır.
4. **Bir kümeyi küçültmek** veya yok etmek düğümlerinin yerlerini boşaltır.
5. **Büyüme hiçbir şeyi durdurmaz.** Planın kapsadığından fazla düğümü olan bir küme çalışmaya devam eder. Yeni işler [Sınırın üstünde](#over-the-limit) bölümünde anlatıldığı gibi bekler.

Kümeler için makine sayısı siparişte kararlaştırılır. Bu görüşmeyi başlatmak için bkz. [İletişim](/tr/contact).

## İlgili sayfalar

- [Abonelik ve Lisanslama](/tr/docs/subscription-licensing)
- [Makinelerde lisans yenileme](/tr/docs/subscription-licensing-renewal)
