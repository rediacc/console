---
title: "Güvenlik Açığı Bildirim Politikası"
description: "Rediacc'taki bir güvenlik açığının nasıl bildirileceği: kapsam, güvenli liman, nasıl bildirileceği ve beklenecek yanıt süreleri."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: tr
sourceHash: "a05083f327bd078d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

Rediacc, ürünlerindeki ve hizmetlerindeki güvenlik açığı bildirimlerini memnuniyetle karşılar. Bu politika neyin kapsamda olduğunu, nasıl bildirileceğini ve bildirenin neler bekleyebileceğini belirtir. Makine tarafından okunabilir iletişim dosyası `/.well-known/security.txt` adresindedir (RFC 9116).

## Kapsam

Kapsam içinde:

- `rdc` CLI'ı ve `renet` makine orkestratörü.
- Hesap sunucusu, web portalı ve API'si.
- `rediacc.com` ve `rediacc.cloud` altındaki Rediacc web siteleri.
- Sürüm yapıtları: ikili dosyalar, konteyner imajları ve yükleyiciler.

Kapsam dışında:

- Bir makineye fiziksel erişim gerektiren veya bildirenin zaten denetlediği bir uç nokta olan bulgular.
- Hacimle hizmet reddi, istenmeyen posta ve personele yönelik sosyal mühendislik.
- Gösterilmiş etkisi olmayan otomatik tarayıcı raporları.
- Rediacc'ın değiştirmeden yeniden dağıttığı üçüncü taraf yazılımlardaki açıklar. Bunlar üst akış projesine gider; buraya bir kopya memnuniyetle karşılanır.

## Nasıl bildirilir

Bildirimi, mümkünse İngilizce olarak, [security@rediacc.com](mailto:security@rediacc.com) adresine şunlarla gönderin:

1. Etkilenen ürün ve sürüm ya da URL.
2. Yeniden üretme adımları veya bir kavram kanıtı.
3. Beklenen etki.
4. Sorunun zaten herkese açık olup olmadığı veya istismar edilip edilmediği.
5. Bir iletişim adresi ve itibar verilmesinin istenip istenmediği.

Gerçek müşteri verisini bildirimin dışında tutun: asgari bir erişim kanıtı yeterlidir.

## Güvenli liman

Rediacc, iyi niyetle hareket eden bir bildirene karşı hukuki işlem başlatmayacak veya desteklemeyecektir; bu, bildirenin şunları yapması demektir:

- Yalnızca kendi hesaplarını, makinelerini ve verilerini ya da Rediacc'ın sahip olduğu varlıkları test eder.
- Sorunu kanıtlamakla yetinir; başkalarının verisini okumaz, değiştirmez, kopyalamaz veya silmez.
- Diğer kullanıcılar için hizmeti bozmaz.
- Hızla bildirir ve ayrıntıları ifşa tarihine kadar gizli tutar.

Bu sınırlar içindeki çalışma yetkili sayılır ve Rediacc bunu soran bir üçüncü tarafa belirtir.

## Yanıt süreleri

| Adım | Hedef |
|---|---|
| Onay | 2 iş günü |
| Önem dereceli ilk değerlendirme | 5 iş günü |
| Açıkken durum güncellemeleri | En az 14 günde bir |
| Düzeltme veya hafifletme, kritik sorun | Değerlendirmeden 14 gün |
| Düzeltme veya hafifletme, diğer onaylanmış sorunlar | Değerlendirmeden 90 gün |

Daha fazla zaman gerektiren bir bildirim bir açıklama ve yeni bir tarih alır.

## Koordineli ifşa

Ayrıntılar düzeltmeyle birlikte, normalde ilk değerlendirmeden 90 gün içinde yayımlanır. Daha erken veya daha geç yayımlama isteyen bir bildiren bir tarih belirtir ve iki taraf bir tarihte anlaşır. Zaten sahada istismar edilen bir açık bir olay olarak ele alınır ([Güvenlik olayı müdahalesi](/en/docs/security-incident-response)).

## İtibar

Onaylanmış bir bildirim, bildirenin seçtiği ad veya takma adla sürüm notlarında ya da duyuruda anılır. Rediacc ücretli bir ödül programı yürütmez.

## İlgili sayfalar

- [Güvenlik olayı müdahalesi](/en/docs/security-incident-response)
- [Hesap güvenliği ve API](/en/docs/account-security)
