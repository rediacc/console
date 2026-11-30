---
title: Portal Bildirimleri ve E-posta Bildirimleri
description: Lisans, yedekleme ve hesap uyarılarının Bildirimler sayfası ile portalın hangi e-postaları göndereceğini belirleyen İletişim sayfası.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: tr
sourceHash: "166a19dc03fabb1f"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portal Bildirimleri ve E-posta Bildirimleri

Portal olayları iki yerde bildirir. Bildirimler, portal içindeki lisans, yedekleme ve hesap uyarıları listesidir. İletişim ise bu olaylardan hangilerinin e-postayla da geleceğini belirler.

## Bildirimler

**/account/notices** adresindeki Bildirimler sayfası, e-posta beklemeden neyin ilgi gerektirdiğini öğrenmek içindir: yenileme son tarihine yaklaşan bir lisans, başarısız olan bir yedekleme, süresi dolmak üzere olan bir sertifika. Bildirimler 180 gün saklanır. Portal başlığındaki zil, okunmamış sayısını gösterir ve son birkaç bildirimi açar, Tümünü gör ise tam sayfaya götürür.

Başlıca eylemler:

- **Okundu işaretle** ve **Tümünü okundu işaretle** okunmamış durumunu temizler.
- **Kapat** bir bildirimi listeden kaldırır.
- **Öğeleri göster** birkaç depoyu veya lisansı gruplayan bir bildirimi genişletir. Depo adları yapılandırma depolamasının kilidi açıldıktan sonra görünür, o zamana kadar her öğe GUID'inin ilk 8 karakterini gösterir.
- **Zaman çizelgesini aç** adli bir anomali bildiriminde görünür ve etkilenen deponun zaman çizelgesine geçer.
- **Daha fazla yükle** geçmişte daha geriye gider.

Bir lisans bildirimi, her lisansı yenileme son tarihi ve kesin sona erme tarihiyle ve onu yenileyen tam komutla (örneğin `rdc plan status`) listeler. Deposu artık var olmayan bir lisans `rdc plan retire <guid>` ile veya Plan sayfasındaki Kapat ile kaldırılır.

## İletişim

**/account/notifications** adresindeki İletişim sayfası, portalın hangi e-postaları göndereceğini seçmek içindir. Tercihler üye başınadır ve her anahtar hemen uygulanır.

Sayfada üç grup vardır:

- **Güvenlik.** Parola, e-posta ve iki adımlı doğrulama değişiklikleri her zaman gönderilir ve Zorunlu rozeti taşır. Yeni cihazdan oturum açma, CLI cihaz onayları, API jetonu oluşturma, başarısız oturum açma kilitlenmeleri ve iptal edilen oturumlar kapatılabilir.
- **Kuruluş ve ürün.** Kabul edilen davetler, rol ve ekip değişiklikleri, depo yenileme ve sona erme hatırlatmaları, lisans yenileme hatırlatmaları, yedekleme sağlığı, sertifika, değerlendirme ve yetki devri sertifikası sona ermeleri ile adli anomali uyarıları. Bir olay yalnızca üyenin rolü onu ilgili kıldığında gönderilir.
- **Bülten.** Abone ol veya Abonelikten çık, ürün güncellemelerini ve bülten postasını yukarıdaki hesap e-postalarından bağımsız olarak denetler.
