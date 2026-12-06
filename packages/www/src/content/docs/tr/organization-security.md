---
title: "Kuruluş Güvenliği"
description: "Hangi üyelerin iki faktörlü kimlik doğrulaması olduğunu görün, bunu tüm kuruluş için zorunlu kılın ve askıya alınmış bir üyeyi geri getirin."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: tr
sourceHash: "2f543883188c8ce5"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Kuruluş Güvenliği

Portaldaki Kuruluş güvenliği sayfası, bir kuruluşun tüm üyeleri için geçerli korumaları belirler. Bu sayfa üyelerin iki faktör durumunu ve kuruluş genelindeki iki faktör zorunluluğunu anlatır.

## Üyelerin iki faktör durumu

Sahipler ve yöneticiler Ekip sayfasında 2FA sütununu görür. Her üye için TOTP, Passkey veya Yok yazar, 2FA olmayanlar filtresi ise yalnızca ikisine de sahip olmayan üyeleri listeler. Sahip veya yönetici olmayan bir üye sütunu görmez ve üyeler isteği bu alanı içermez.

Üyenin herhangi bir config kimliğine bağlı bir passkey, kimlik doğrulayıcı uygulama gibi iki faktör sayılır.

## Yedek kodlar

2FA kurulumu yedek kodları gösterdikten sonra Kodlar kaydedildi düğmesi, üyenin bunları sakladığını işaretler. Kodlar yeniden üretildiğinde onay silinir. Güvenlik kontrol listesindeki Yedek kodlar kaydedildi satırı bu onayı izler. Bkz. [Hesap Güvenliği ve API](/tr/docs/account-security).

## İki faktörü zorunlu kılma

Bir sahip veya yönetici, Kuruluş güvenliği sayfasında İki faktörlü kimlik doğrulamasını zorunlu kıl seçeneğini açar. Değişiklik için üç şey gerekir:

- Değişikliği yapanın 2FA'sı açıktır. Açık değilse istek reddedilir.
- Yükseltilmiş bir oturum.
- 1 ile 30 gün arasında, varsayılan olarak 14 günlük bir ek süre. Ek süreyi sonradan değiştirmek, işlemekte olan son tarihi kaydırmaz.

Etkinleştirme, son tarihi etkinleştirme anı artı ek süre olarak belirler ve sayfa bu tarihi değişiklik onaylanmadan önce gösterir. Ayarı hiç değiştirmemiş bir kuruluşta zorunluluk kapalıdır.

Her değişiklik, eski ve yeni değeri içeren bir `org.security.setting_changed` olayı yazar.

## Ek süre ve askıya alma

2FA'sı olmayan her üye üç durumdan birindedir:

| Durum | Anlamı |
|---|---|
| Uyumlu | TOTP veya passkey'i vardır ya da sahiptir. |
| Ek süre | İkisi de yoktur ve son tarih geçmemiştir. |
| Askıda | İkisi de yoktur ve son tarih geçmiştir. |

Zorunluluk açıldıktan sonra katılan üye, katıldığı günden başlayarak ek sürenin tamamını alır. Sahipler hiçbir zaman askıya alınmaz.

Askıya alma yalnızca o kuruluş için geçerlidir. Üyelik, ekipler ve veriler korunur; aynı kişi iki faktör istemeyen kuruluşlarda tam erişimini sürdürür. Askıdaki bir üyenin kuruluşa yönelik her isteği `ORG_TWO_FACTOR_REQUIRED` ile reddedilir: portal sayfaları, configler, API belirteçleri ve ajan izinleri. Oturum açma, hesap ayarları, iki faktör kurulumu, kuruluş listesi, kuruluş değiştirme ve kuruluştan ayrılma kullanılabilir kalır.

Portalda askıdaki üye, hesap ayarlarına bağlantı veren bir kurulum ekranı görür. CLI'da komut, kuruluşu ve kurulum URL'sini belirten bir satırla durur.

## Hatırlatma e-postaları

2FA'sı olmayan üyeler, zorunluluk açıldığında ve son tarihten 7, 3 ve 1 gün önce e-posta alır. Ek süre 7 gün veya daha kısaysa, etkinleştirme anındaki e-posta ve ondan önceye düşecek hatırlatmalar atlanır: ilk e-posta, etkinleştirmenin içine düştüğü aralığa aittir; yani ek süre 4 ila 7 gün ise 7 günlük hatırlatma, 2 ila 3 gün ise 3 günlük hatırlatma, 1 gün ise 1 günlük hatırlatmadır. Son tarihten sonra bir askıya alma bildirimi gelir. Sahipler ve yöneticiler son tarihte, askıdaki üyeleri adıyla sayan tek bir özet alır. Her e-posta yalnızca bir kez gönderilir.

## Erişimi geri getirme

Askıdaki üye hesap ayarlarında TOTP'yi etkinleştirir veya bir passkey ekler. Erişim, yeniden oturum açmaya gerek kalmadan bir sonraki istekte geri gelir. O üyenin belirteçleri ve ajan izinleri de aynı anda yeniden çalışır.

İki faktör isteyen bir kuruluşun sahibi kendi 2FA'sını kapatamaz. Önce zorunluluk kapatılmalıdır.

Zorunluluğu kapatmak son tarihi siler.
