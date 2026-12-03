---
title: "Güvenlik Olayı Müdahalesi"
description: "Rediacc'ın kendi güvenlik olaylarını nasıl ele aldığı: aşamalı müşteri bildirimleri, GDPR Madde 33(3) alanları, CRA bildirim yolu ve müşterilerin aldıkları."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: tr
sourceHash: "5872c4e2491707fc"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Bu sayfa, Rediacc'ın kendi sistemlerinin ele geçirilmesi veya ürünlerindeki etkin biçimde istismar edilen bir açık gibi kendi güvenlik olayı olduğunda neler olduğunu anlatır. Bir müşterinin kendi depolarındaki olayları araştırmak ve bildirmek müşteriye aittir ve Rediacc kanıt araçlarını sağlar ([Olay müdahalesi](/en/docs/incident-response)). Dışarıdan gelen güvenlik açığı bildirimleri [ifşa politikasını](/en/docs/security-disclosure-policy) izler.

## Aşamalar

Her olayın, Rediacc'ın olaydan haberdar olduğu anda başlayan bir sayacı vardır. Bilgi aşamalar halinde yayımlanır; çünkü bütün tablo nadiren ilk günde bilinir ve GDPR Madde 33(4) aşamalı bilgiye izin verir.

| Aşama | Son tarih | İçerik |
|---|---|---|
| Erken uyarı | 24 saat içinde | Şimdiye kadar bilinenler ve kötü niyetli eylemlerden şüphelenilip şüphelenilmediği |
| Bildirim | 72 saat içinde | Olayın niteliği, ilk değerlendirme ve alınan önlemler |
| Nihai rapor | Bildirimden sonra bir ay içinde; etkin biçimde istismar edilen bir açık için düzeltici veya hafifletici bir önlem mevcut olduktan 14 gün sonra | Ayrıntılı bir açıklama, kök neden ve uygulanan ve süren önlemler |

## Madde 33(3) alanları

Her aşama GDPR Madde 33(3)'ün dört maddesini taşır:

1. İhlalin niteliği; ilgili kişilerin ve kayıtların kategorileri ve yaklaşık sayısı.
2. İletişim noktasının adı ve iletişim bilgileri.
3. Olası sonuçlar.
4. Olumsuz etkileri azaltmaya yönelik önlemler dahil, alınan veya önerilen önlemler.

Henüz bilinmeyen bir değer, bilineceği tarihle birlikte öyle işaretlenir.

## Müşterilerin aldıkları

Bir olay bir organizasyonu etkilediğinde:

- Her aşama, sahiplere, yöneticilere ve güvenlik iletişim kişisine bir portal bildirimi ve e-posta olarak ulaşır. Bunlar güvenlik iletişimleri olduğundan bildirim tercihleri geçerli değildir.
- Bir portal başlığı, yayımlanmış her aşamayı gösteren olay sayfasına bağlanır.
- Her aşama, güvenlik araçları için ele geçirilme göstergelerini içeren bir STIX 2.1 paketi sunar.

Etkilenmeyen bir organizasyon hiçbir şey almaz. Sahipler ve yöneticiler güvenlik iletişim kişisini portalda belirler.

## Düzenleyici bildirim

- **GDPR.** Rediacc veri işleyen olduğunda aşamalı bildirim, veri sorumlusunu gereksiz gecikme olmadan bilgilendirir (Madde 33(2)) ve veri sorumlusu kendi yetkili makamını bilgilendirmeye karar verir. Rediacc veri sorumlusu olduğunda, uygulanabilirse 72 saat içinde yetkili denetim makamını bilgilendirir (Madde 33(1)).
- **Cyber Resilience Act.** 11 Eylül 2026'dan itibaren (AB) 2024/2847 sayılı Tüzük'ün 14. maddesi, bir üreticinin etkin biçimde istismar edilen bir açığı veya ciddi bir olayı, aynı 24 saatlik, 72 saatlik ve nihai adımlarla, tek bildirim platformu üzerinden belirlenmiş CSIRT'e ve ENISA'ya bildirmesini gerektirir. Tek bir olay kaydı hem müşteri bildirimini hem de başvuruyu besler.

## Şüpheli bir olayı bildirme

Rediacc'ı etkileyen bir olaydan şüphelenen herkes, bir Rediacc bileşeninde beklenmedik davranış gören bir müşteri dahil, [security@rediacc.com](mailto:security@rediacc.com) adresine yazar.

## İlgili sayfalar

- [Güvenlik açığı bildirim politikası](/en/docs/security-disclosure-policy)
- [Olay müdahalesi](/en/docs/incident-response)
- [Olay raporları](/en/docs/incident-reports)
