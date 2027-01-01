---
title: Portal Bildirimleri ve E-posta Bildirimleri
description: Lisans, yedekleme ve hesap uyarılarının Bildirimler sayfası ile portalın hangi e-postaları göndereceğini belirleyen Bildirim ayarları sayfası.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: tr
sourceHash: "bb35d442e0f794b3"
sourceCommit: "0e8161e5b7993fab22099313991f98621e821318"
---

# Portal Bildirimleri ve E-posta Bildirimleri

Portal olayları iki yerde bildirir. Bildirimler, portal içindeki lisans, yedekleme ve hesap uyarıları listesidir. Bildirim ayarları sayfası ise bu olaylardan hangilerinin e-postayla da geleceğini belirler.

## Bildirimler

**/account/notices** adresindeki Bildirimler sayfası, e-posta beklemeden neyin ilgi gerektirdiğini öğrenmek içindir: yenileme son tarihine yaklaşan bir lisans, başarısız olan bir yedekleme, süresi dolmak üzere olan bir sertifika. Bildirimler 180 gün saklanır. Portal başlığındaki zil, okunmamış sayısını gösterir ve son birkaç bildirimi açar, Tümünü gör ise tam sayfaya götürür.

Başlıca eylemler:

- **Okundu işaretle** tek bir bildirimin okunmamış durumunu temizler. Zildeki **Tümünü okundu işaretle** hepsinin durumunu temizler.
- **Kapat** bir bildirimi listeden kaldırır.
- **Ayrıntıları göster** birkaç depoyu veya lisansı gruplayan bir bildirimi genişletir. Depo adları yapılandırma depolamasının kilidi açıldıktan sonra görünür, o zamana kadar her öğe GUID'inin ilk 8 karakterini gösterir.
- **Zaman çizelgesini aç** adli bir anomali bildiriminde görünür ve etkilenen deponun zaman çizelgesine geçer.
- **Sonraki** geçmişte daha geriye gider.

Bir lisans bildirimi, her lisansı yenileme son tarihi ve kesin sona erme tarihiyle listeler. `rdc plan status` her birini yenileyen tam komutu gösterir. Deposu artık var olmayan bir lisans `rdc plan retire <guid>` ile veya Plan sayfasındaki Kapat ile kaldırılır.

### Açılır pencereler

Yeni bir bildirim, portalın sağ altında açılır pencere olarak da görünür; aynı anda tarayıcının yalnızca bir sekmesinde. Bir tarayıcıdaki ilk ziyaretten önce var olan bildirimler açılır pencere olarak görünmez.

- **Okundu işaretle** bildirimi ve zil sayacını temizler.
- **Kapat** açılır pencereyi gizler ve bildirimi okunmamış bırakır.
- Bilgi ve uyarı pencereleri 10 saniye sonra gizlenir; imleç üzerindeyken ve odaktayken durur. Kritik pencereler işlem yapılana kadar kalır.
- Aynı anda en fazla üç pencere gösterilir ve `+N more` zili açar.

Bildirim ayarları sayfasında **Portalda** altındaki **Yeni bildirimleri açılır pencere olarak göster** anahtarı açılır pencereleri kapatır. Zil değişmez.

## Bildirim ayarları

**/account/notifications** adresindeki Bildirim ayarları sayfası, portalın hangi e-postaları göndereceğini seçmek içindir. Tercihler üye başınadır ve her anahtar hemen uygulanır.

Sayfada üç grup vardır:

- **Güvenlik.** Parola, e-posta ve iki adımlı doğrulama değişiklikleri her zaman gönderilir ve Zorunlu rozeti taşır. Yeni cihazdan oturum açma, CLI cihaz onayları, API jetonu oluşturma, başarısız oturum açma kilitlenmeleri ve iptal edilen oturumlar kapatılabilir.
- **Kuruluş ve ürün.** Kabul edilen davetler, rol ve ekip değişiklikleri, depo yenileme ve sona erme hatırlatmaları, lisans yenileme hatırlatmaları, yedekleme sağlığı, sertifika, test lisansı ve yetki devri sertifikası sona ermeleri ile adli anomali uyarıları. Bir olay yalnızca üyenin rolü onu ilgili kıldığında gönderilir.
- **Bülten.** Abone ol veya Abonelikten çık, ürün güncellemelerini ve bülten postasını yukarıdaki hesap e-postalarından bağımsız olarak denetler.
