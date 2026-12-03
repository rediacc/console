---
title: Partner Portalı
description: Rediacc partner programına katılma, partner ekibini ve profili yönetme ve sertifika alma.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: tr
sourceHash: "bb7fd0f2e7b2f0e9"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner Portalı

Partner portalı, web portalının **/account/partner** altındaki, Rediacc partner programı üyelerine ayrılmış bölümüdür. Programa katılmayı, sertifika almayı, müşterileri ve değerlendirme lisanslarını yönetmeyi ve anlaşma kaydetmeyi ve teklif oluşturmayı kapsar. Hem programa hem de normal bir hesaba ait olan kişi, oturum açarken birini seçer ve kenar çubuğundan geçiş yapabilir. Program dışındaki bir hesap, partner erişimi gerektiğini belirten bir bildirim görür. Müşteriler, anlaşmalar ve teklifler [Partner müşterileri, anlaşmalar ve teklifler](/en/docs/partner-portal-customers) sayfasında anlatılır.

## Programa katılma

1. Davet e-postasındaki bağlantıyı açın. Bu sizi **/account/partner/invite/accept** sayfasına götürür.
2. Bağlantı partner organizasyonuna katılır ve portala devam eder.

Token'ı olmayan, süresi dolmuş veya zaten kullanılmış bir bağlantı bir açıklama gösterir. Bir partner yöneticisi yeni bir davet gönderebilir.

## Panel, ekip ve profil

| Sayfa | Yol | Kullanım |
|---|---|---|
| Dashboard | `/account/partner` | Sonraki kademenin gereksinimleriyle kademe ilerlemesi, sertifikalar 30 gün içinde sona erecekse uyarı, son anlaşmalar, başarılar ve alıştırma serisi |
| Team | `/account/partner/team` | Üyeler ve bekleyen davetler. Partner yöneticileri iş e-postasıyla **Invite member** yapabilir, bir üyeyi **Remove** edebilir ve bir daveti **Cancel** edebilir. Diğer üyeler yalnızca listeyi görür |
| Public profile | `/account/partner/profile` | Herkese açık Find a partner dizinindeki kayıt. Listelenmek isteğe bağlıdır. Alanlar görünen ad, açıklama, logo URL'si, ülkeler, diller ve hizmetlerdir. **Save listing** bunları saklar |

Bir yönetici her kaydı onaylar ve herhangi bir herkese açık alanı değiştirmek kaydı yeniden onaya gönderir. Yalnızca bir partner yöneticisi düzenleyebilir.

## Sertifika alma

1. **/account/partner/study** sayfasını açın. Üç parkur (satış, teknik ve kümeleme) modül dizileridir.
2. Bir modülü açın. Dersi etkileşimli etkinlikler içerir ve **Mark complete**, her etkinlik denendikten sonra açılır.
3. Bir parkurun modülleri bittiğinde sonraki adım **Take the exam** olur.
4. **/account/partner/exam/:track** sayfasını açın ve **Start exam**'ı seçin. Sınav 30 dakikada 20 sorudur. **Submit exam** puanlar.
5. 10 veya daha yüksek puan geçer ve standart bir sertifika verir. 17 veya daha yüksek puan Pro sertifikasını verir. Kaçırıldığında sonuç görünümü yeniden bakılacak modülleri önerir.

**/account/partner/drill** adresindeki günlük alıştırma, zamanlayıcısız günde beş sorudur. Yanlış cevabın bedeli yoktur, her cevap bir açıklama gösterir ve özet mevcut ve en uzun serileri gösterir.

## Sertifikalar

**/account/partner/certificates** sayfası sertifikaları numara, sahip, parkur, tarihler ve durumla listeler. **Download PDF** birini kaydeder ve **Copy verification link** herkesin açabileceği bir bağlantı verir. Yenileme tarihleri panel uyarılarını yönlendirir.

**/account/verify** adresindeki herkese açık sayfa bir sertifika numarasını denetler ve **/account/verify/:certificateNumber** sonucu doğrudan açar. Oturum açmak gerekmez. Sahibi, parkuru, programı, durumu ve tarihleri gösterir ya da numaranın bulunamadığını belirtir.

## Satış desteği

**/account/partner/enablement** adresindeki dizin, konuşma noktalarını ve rehberleri toplar: Rediacc nedir, asansör konuşması, temel yetenekler, ilk görüşme rehberi, itiraz yönetimi, rekabetçi konumlandırma, çözüm seçici, ürün ve hizmet ayrımı ve fiyatlandırma açıklaması. Her konu **/account/partner/enablement/:slug** adresinde açılır.

## İlgili sayfalar

- [Partner müşterileri, anlaşmalar ve teklifler](/en/docs/partner-portal-customers)
- [Partner yönetimi](/en/docs/admin-portal-partners)
- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
