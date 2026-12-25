---
title: Güvenlik Duyuruları
description: Güvenlik duyurularının bir ekibe nasıl ulaştığı, maruz kalmanın nasıl denetlendiği, bir düzeltmeyi kimin onayladığı ve alınanların nasıl denetleneceği.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: tr
sourceHash: "07c071a3bfbb96a4"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Güvenlik duyuruları

Rediacc herkese açık güvenlik açığı kaynaklarını izler, önemli olan girdileri düzenler ve her ekibe bir vaka olarak iletir. Vaka, ekibin konteynerlerinin etkilenip etkilenmediğini, kimin ilgilendiğini ve hangi düzeltmenin seçilip onaylandığını kaydeder.

## Kaynaklar ve düzenlenmiş akış

- **Kaynak kayıtları**, OSV veritabanından ve CISA Known Exploited Vulnerabilities listesinden gelir. Ulaşılamayan bir kaynak, temiz olarak değil, bir zamandan beri alınmamış olarak gösterilir.
- **Düzenlenmiş duyurular**, Rediacc'ın yayımladığı girdilerdir: etkilenen bileşenler ve sürümler, bir maruz kalma sondası, bir düzeltme istemi, bir önem derecesi ve bilinen istismar bayrağı. İmzalı bir akış olarak gelirler ve her girdinin imzası kullanımdan önce doğrulanır.

İnternete kapalı kurulumlar bir akış dosyasını `rdc advisory import <file>` ile içe aktarır.

## Tercihler

Ayarlardaki **Security advisories** kartı bir asgari önem derecesini, atlanacak bileşenleri ve yayınların alınıp alınmayacağını belirler. Bir yayın her ekibe gider; çünkü etkilenme denetlenene kadar bilinmez. Varsayılan olarak sahibe ve ekip yöneticilerine ulaşır ve her kullanıcı vazgeçebilir. Yığın etiketleri olan ekipler ayrıca eşleşen duyuruları alır ([Ajan Operasyonları](/en/docs/agentic-operations#stack-labels)).

## Vaka panosu

`/account/advisories`, bir ekibin vakalarını önem derecesi, durum, etkilenen depolar ve kararlar, sahiplenmeyi tutan kişi, ortak sohbet ve bekleyen sorularla listeler.

| Eylem | Etki |
|---|---|
| **Şimdi kontrol et** | Maruz kalma denetimini çalıştırır |
| **Yapay zekâyla düzelt** | Modeli üyenin kendi sağlayıcısında başlatan onay tıklaması |
| **Üstlen** | Üyeyi üzerinde çalışan olarak işaretler; diğerleri sahibini görür ve sohbete katılır |
| **Atla**, **Ertele** | Vakayı bir gerekçeyle kapatır ya da 1, 7 veya 30 gün gizler |

## Maruz kalma denetimi

`rdc advisory check <advisory-id> [<repo-ref>...]`, duyurunun sondasını model çağırmadan konteynerler üzerinde çalıştırır ve her konteynere bir karar verir: exposed, vulnerable but unreachable, unaffected veya unknown (asla güvenli sayılmaz). Bkz. [Güvenlik duyuruları: denetimler ve düzeltmeler](/en/docs/security-advisories-fixes#exposure-check).

## Düzeltme stratejileri

[Stratejiler](/tr/docs/security-advisories-fixes#strategies) tanımlıdır ve her birinde veri kaybı belirtilmiştir. Bunları sunan soru kartı planlanmıştır ve henüz bağlanmamıştır.

## Onaylar

Bugün asistan vaka sohbetinde diğer sohbetlerdeki gibi çalışır: bazı adımlardan önce sorar, diğer adımlar ise sorulmadan çalışabilir ([Asistan Sohbeti](/tr/docs/ai-console#assistant-chat)). Planlanmış ve henüz bağlanmamış olan: bir ekip yöneticisi stratejiyi, onay kapsamını ve her veri kaybı seçimini yanıtlar; ilk yanıt kazanır ve yanıtlayanın adıyla kaydedilir.

Bu bağlandığında, bir onay tek bir adımı, seçilen stratejinin bir depodaki her veri açısından güvenli adımını, aynı stratejiyi etkilenen her depoda ya da duyurunun güvenli adımları için adlandırılmış depolarda kalıcı bir ödeneği kapsar. Bir onay plana bağlıdır; bu yüzden farklı bir plan kendi onayını ister ve 24 saat sonra sona erer. Veri kaybedebilecek bir adım asla önceden onaylanmaz: çalıştığı anda sorar ve hiçbir ödenek onu geçemez.

### Bir uyarıdan onaylama

1. İsteği taşıyan `/account/approve/` adresine giden uyarıyı açın.
2. Bir şey sorulmadan önce gösterilen planı okuyun.
3. O isteğe bağlı bir passkey ile onaylayın. Passkey yoksa oturum açılmış oturum ve bir adım yükseltme denetimi kullanılır.

Aynı sayfa CLI'ın oluşturduğu komutları bir eşleşme koduyla onaylar. Yalnızca komutun çalıştığı yerde gösterilen kodla eşleştiğinde onaylayın. Süresi dolmuş bir istek onaylanamaz.

## Düzenleme (kök)

`/account/admin/advisories`, kök kurulumun yazım sayfasıdır. Kaynak kayıtlarını listeler, düzenlenmiş duyuruları düzenler, sonda fikstürlerine karşı önizler ve yayımlar veya geri çeker. **Yapay zekâyla taslak hazırla**, Rediacc kredilerini kullanır. Bir yayın bayrağı her ekip için bir vaka açar.

## İlgili sayfalar

- [Güvenlik duyuruları: denetimler ve düzeltmeler](/en/docs/security-advisories-fixes)
- [Ajan Operasyonları](/en/docs/agentic-operations)
- [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety)
