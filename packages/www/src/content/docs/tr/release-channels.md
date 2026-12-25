---
title: "Sürüm Kanalları"
description: "Edge ve Stable'ın nasıl farklılaştığı ve hangi kanalın çalıştırılacağı."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: tr
sourceHash: "ae269d80d87b7991"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Rediacc CLI güncellemelerini iki kanaldan sunar: **Stable** ve **Edge**. İkisi de aynı ürüne bağlanır; bu yüzden bir hesap, planı ve limitleri her ikisinde de aynıdır. Kanallar yalnızca bir sürümün bir kuruluma ne kadar çabuk ulaştığında farklılaşır.

## Kanalları karşılaştırma

| | Stable | Edge |
|---|---|---|
| **Dağıtım sıklığı** | Edge üzerinde 7 günlük beklemeden sonra | main'e yapılan her birleştirme |
| **En uygun olduğu** | Üretim ve ücretli iş yükleri | Erken erişim ve değerlendirme |
| **Ödünleşim** | En yeni özellikler 7 güne kadar geç gelir | Daha yeni, daha az test edilmiş kod |
| **Planlar, limitler, hesap ve veri** | Aynı | Aynı |

Edge varsayılandır: kurulum betikleri ve `rdc update`, bir kanal seçilmedikçe ya da yapılandırmada zaten saklanmadıkça onu kullanır. Üretim ve ücretli iş yükleri Stable'ı seçer. Kritik acil düzeltmeler, beklemeyi atlayarak Stable'a yayımlanabilir.

## Yükseltme nasıl çalışır

1. main'e yapılan her birleştirme hemen Edge'e yayımlanır.
2. Edge'de 7 gün geçtikten sonra sürüm Stable'a yükseltilir.
3. Kritik bir acil düzeltme aynı anda her iki kanala gidebilir.

Bu nedenle Stable, Edge'in en fazla 7 gün gerisindedir ve bekleme süresi gerilemeleri Stable'a ulaşmadan yakalar.

## Tek ürün, iki kanal

Bir hesap, hangi kanal çalışırsa çalışsın veri bölgesinde (`eu.rediacc.cloud`, `us.rediacc.cloud` veya `asia.rediacc.cloud`) yaşar. Kanal değiştirmek hesaba, verisine veya aboneliğine asla dokunmaz. Bkz. [Veri Bölgeleri](/en/docs/data-regions).

## Kanal değiştirme

CLI, kurulumda seçilen kanalı kullanır. Kanal başına kurulum komutları, paket yöneticisi kurulumu ve Docker etiketleri [Kurulum](/en/docs/installation) sayfasındadır. Kurulu bir CLI'ı değiştirmek için:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Sürüm politikası

Bir dağıtımın kök yöneticisi, servisin kabul ettiği en eski istemci sürümlerini **/account/admin/version-policy** sayfasında belirler; böylece bir sürüm, her kurulumun güncellenmesini beklemeden kullanımdan kaldırılabilir. Her istemci türünün (CLI, masaüstü ve web) kendi satırı vardır.

1. **Politika ekle:** yanında, istemci türünün adını taşıyan **Ekle**, satırı olmayan bir istemci türü için yeni bir satır açar.
2. **Edit**, servisin istemciyi reddettiği altındaki **Min Version** değerini ve istemciye güncelleme söylenen altındaki **Warn Version** değerini ayarlar.
3. **Kaydet** veya yeni bir satırda **Ekle**, değişikliği zamanı ve değişikliği yapan yöneticiyle kaydeder.

## İlgili sayfalar

- [Kurulum](/en/docs/installation)
- [Veri Bölgeleri](/en/docs/data-regions)
