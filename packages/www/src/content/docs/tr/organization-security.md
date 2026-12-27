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
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Kuruluş Güvenliği

Portaldaki Kuruluş güvenliği sayfası, bir kuruluşun tüm üyeleri için geçerli korumaları belirler. Bu sayfa üyelerin iki faktör durumunu, kuruluş genelindeki iki faktör zorunluluğunu, portal oturumları, tokenler, ajan yetkileri ve gözetimsiz pencereler için sınırları, davet alan adlarını, zorunlu güvenlik e-postalarını, üç güvenlik düzeyini, kontrol listesini, bekletilen değişiklikleri ve uyumluluk dışa aktarımını anlatır.

## Üyelerin iki faktör durumu

Sahipler ve yöneticiler Üyeler sayfasında 2FA sütununu görür. Her üye için TOTP, Passkey veya Yok yazar, 2FA olmayanlar filtresi ise yalnızca ikisine de sahip olmayan üyeleri listeler. Sahip veya yönetici olmayan bir üye sütunu görmez ve üyeler isteği bu alanı içermez.

Üyenin herhangi bir config kimliğine bağlı bir passkey, kimlik doğrulayıcı uygulama gibi iki faktör sayılır.

## Yedek kodlar

2FA kurulumu yedek kodları gösterdikten sonra `Kodlarımı kaydettim` düğmesi, üyenin bunları sakladığını işaretler. Kodlar yeniden üretildiğinde onay silinir. Güvenlik kontrol listesindeki Yedek kodlar kaydedildi satırı bu onayı izler. Bkz. [Hesap Güvenliği ve API](/tr/docs/account-security).

## İki faktörü zorunlu kılma

Bir sahip veya yönetici, Kuruluş güvenliği sayfasında İki faktörlü kimlik doğrulamasını zorunlu kıl seçeneğini açar veya bunu [Asistan Sohbeti](/tr/docs/ai-console#portal-settings-in-the-chat) içindeki bir kartta passkey ile onaylar. Değişiklik için üç şey gerekir:

- Değişikliği yapanın 2FA'sı açıktır. Açık değilse istek reddedilir.
- Yükseltilmiş bir oturum.
- 1 ile 30 gün arasında, varsayılan olarak 14 günlük bir ek süre. Ek süreyi sonradan değiştirmek, işlemekte olan son tarihi kaydırmaz.

Etkinleştirme, son tarihi etkinleştirme anı artı ek süre olarak belirler ve sayfa bu tarihi değişiklik onaylanmadan önce gösterir. Ayarı hiç değiştirmemiş bir kuruluşta zorunluluk kapalıdır.

Her değişiklik, eski ve yeni değeri içeren bir `org.security.setting_changed` olayı yazar. Zorunluluğu açmak ya da süreyi kısaltmak hemen uygulanır; kapatmak ya da süreyi uzatmak kuruluşun korumasını gevşetir, bu yüzden değişiklik onay için bekletilir (bkz. [Bekletilen değişiklikler](#held-changes)).

## Ek süre ve askıya alma

Zorunluluk açıkken her üye üç durumdan birindedir:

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

## Oturum sınırları

Portal oturum sınırları kartı bir portal oturumunun ne kadar süreceğini sınırlar:

- **Boşta kalma süresi.** Tuşa basılmadan ve imleç oynamadan geçen 15 ile 10.080 dakika. Açık bir sekmenin arka planda yaptığı sorgular etkinlik sayılmaz.
- **Oturum ömrü.** Girişten sonra, etkinlik olsun ya da olmasın, 1 ile 8.760 saat.

İki sınır da varsayılan olarak kapalıdır ve boş bırakılan alan o sınırı kapatır. Birden fazla kuruluşun üyesi olan kişiye hepsindeki en sıkı sınır uygulanır.

Portal oturumunu en geç 15 dakikada bir yeniler ve her yenilemede iki sınır da denetlenir. Sınırı aşan oturum sona erer, giriş sayfası nedenini (boşta kalma ya da ömür) belirtir ve bir `auth.session.expired` olayı yazılır. CLI girişleri API token olduğu için onlara bunun yerine aşağıdaki token sınırı uygulanır.

## Token, yetki ve gözetimsiz çalışma sınırları

Token, yetki ve gözetimsiz çalışma sınırları kartı her erişimin kuruluşta en fazla ne kadar geçerli olacağını belirler:

| Sınır | Aralık | Varsayılan |
|---|---|---|
| API token üst sınırı | 1 ile 365 gün | 365 gün |
| Her API tokenin süresi dolmalı | açık ya da kapalı | kapalı |
| Ajan yetkisi üst sınırı | 1 ile 30 gün | 30 gün |
| Gözetimsiz pencere üst sınırı | 0 ile 24 saat, 0 kapalı demektir | 24 saat |

Sınırı aşan istek, üst sınırı bildiren `ORG_TTL_FLOOR` ile reddedilir: süresi fazla uzun bir API token, süre sonu zorunluyken süresiz bir token, süresi fazla uzun bir ajan yetkisi ya da üst sınırı aşan bir gözetimsiz pencere. Yeni bir ajan yetkisi 7 gün, üst sınır daha kısaysa üst sınır kadar geçerlidir. 0 saatlik üst sınır her gözetimsiz pencereyi reddeder. Bir CLI giriş tokeni en geç API token üst sınırında sona erer.

Bir sınırı düşürmek, verilmiş olanları da kısaltır. Daha uzun her API token ve ajan yetkisi şu andan itibaren yeni üst sınırda sona erer, açık bir gözetimsiz pencere ise başlangıcına yeni üst sınırın eklendiği anda kapanır. Süre sonunu zorunlu yapmak, süresiz her tokene şu andan itibaren üst sınırda bir bitiş verir. Hiçbir şey uzatılmaz.

## Davet alan adları

Davet alan adları kartı kimlerin katılabileceğini sınırlar. Liste tanımlıysa listenin dışındaki bir adrese gönderilen davet reddedilir; böyle bir adresle daveti kabul etmek de reddedilir, ikisinde de `INVITE_DOMAIN_NOT_ALLOWED` ile.

- `example.com` yalnızca example.com adreslerini kabul eder.
- `*.example.com`, `eu.example.com` gibi alt alan adlarını kabul eder; example.com'un kendisini ya da `example.com.evil.io` gibi bir taklidi kabul etmez.
- Karşılaştırmada büyük-küçük harf farkı gözetilmez.

Boş liste her alan adını kabul eder ve varsayılan budur. Listenin dışında kalan mevcut üyeler üye olarak kalır, iş ortağı davetleri ise denetlenmez.

## Zorunlu güvenlik e-postaları

Beş güvenlik e-postası her kullanıcı için isteğe bağlıdır: yeni cihazdan giriş, cihaz kodu onaylandı, API token oluşturuldu, başarısız girişler sonrası kilitlenme ve oturum iptal edildi. Bir kuruluş bunlardan herhangi birini zorunlu yapabilir. E-postayı kapatmış bir üye zorunlu e-postayı yine de alır ve Bildirimler sayfası ilgili anahtarı, bunu isteyen kuruluşun adıyla birlikte kilitli gösterir. Böyle bir kuruluşa üye olmayan kullanıcı kendi seçimini korur.

## Güvenlik düzeyleri

Güvenlik düzeyi kartı üç hazır ayar sunar. Standart, bir kuruluşun hiçbir şeyi değiştirmeden önceki durumudur; bunun tek istisnası, 14 günden başlayan iki faktörlü doğrulama ek süresidir. Güçlendirilmiş ve Sıkı, aşağıdaki ayarlar için her biri daha sıkı bir alt sınır koyar. Değerler uyumluluk dışa aktarımının yazdığı biçimde gösterilir: `off` sınır yok, `none` boş liste, `≤ 60` ise dakika cinsinden bir üst sınır demektir.

| Ayar | Dışa aktarım anahtarı | Standart | Sıkılaştırılmış | Katı |
|---|---|---|---|---|
| İki faktörlü doğrulamayı zorunlu kıl | `identity.twoFactorRequired` | `off` | `on` | `on` |
| İki faktörlü doğrulama süre tanıma (gün) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Oturum boşta kalma zaman aşımı (dakika) | `session.idleMinutes` | `off` | `720` | `60` |
| Oturum süresi (saat) | `session.absoluteHours` | `off` | `168` | `24` |
| API belirteci azami süresi (gün) | `token.apiMaxDays` | `365` | `90` | `30` |
| API belirteçlerinin süresi dolmalı | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Aracı yetkisi azami süresi (gün) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Gözetimsiz pencere azami süresi (saat) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| Zorunlu güvenlik e-postaları | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Depo boşta kilitleme azami süresi (dakika) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Onay penceresi azami süresi (dakika) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Riskli izin | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Anahtar değişiminden sonra yeniden davet et | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Ek doğrulama alt sınırı | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Yapay zekâ modları kapalı | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| SSH geçişi ufku (gün) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Deponun başka bir kuruluş tarafından devralınması | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

Depo devralma ayarı, başka bir ücretli kuruluşun bu kuruluşa bağlı bir depoyu nasıl devralabileceğini belirler: depo anahtarının kanıtlanması ve ardından 7 veya 30 günlük itiraz süresi ile ya da yalnızca bir sahibin veya desteğin onayı ile. Kanıtla devralma henüz kullanılamıyor; bu yüzden bugün her düzeyde bir aktarım için bu onay gerekir.

Güçlendirilmiş ve Sıkı ayrıca bazı güvenlik e-postalarını zorunlu yapar. Yapılandırma deposunun ayarları yalnızca deposu olan bir kuruluşa uygulanır. Bir hazır ayar, passkey zorunluluğu ya da güvenlik iletişim kişisi gibi kontrol listesindeki korumalara hiçbir zaman dokunmaz.

## Özel ve karşılanan düzey

Kart geçerli etiketi ve kuruluşun karşıladığı düzeyi gösterir. Karşılanan düzey, geçerli değerlerin tüm alt sınırlarına uyduğu en yüksek düzeydir. Etiket, uygulanan düzeyin her alt sınırı korunduğu sürece o düzeydir. Bir ayar, uygulanan düzeyin alt sınırından daha gevşek bir değere getirilirse etiket Özel olur; bir ayarı bir düzeyin ötesinde sıkılaştırmak ise etiketi korur. Özel altında her ayar tek tek değiştirilebilir.

Hiç düzey uygulamamış bir kuruluşa, karşıladığı düzey bir kez işlenir; kuruluşun ayarladığı hiçbir şey değişmez.

## Önizleme ve uygulama

Bir düzey seçmek, hiçbir şey değişmeden önce bir önizleme gösterir: değişecek her ayar eski ve yeni değeriyle, bir de etkisi:

- iki faktörü olmayan üyeler ve tanınacak süre;
- bir sonraki yenilemede sona erecek oturumlar ve bunların üyeleri;
- kısaltılacak API tokenleri ve ajan yetkileri, kapanacak gözetimsiz pencereler;
- kapattığı e-postalar zorunlu hâle gelecek üyeler;
- kısaltılacak, üyelerin seçtiği boşta kilitlenme süreleri.

Onay, önizlemedeki planı aynen uygular ve yükseltilmiş oturum gerektirir. Önizlemeden sonra bir değer değiştiyse uygulama `LEVEL_PREVIEW_STALE` ile reddedilir ve yeni bir önizleme gerekir. Planın sıkılaştırdığı her ayar hemen uygulanır; gevşettikleri ise tek bir bekletilen değişiklik olarak birlikte bekler. Ek doğrulama alt sınırı ve yapay zekâ modları listesi, sunucunun yazamadığı mühürlü yapılandırma politikasının parçasıdır; bu yüzden uygulama, kilidi açık bir yapılandırma deposundan kaydedilene kadar onları beklemede bırakır. Düzey yalnızca tamamı uygulandığında kaydedilir: bir adım beklerken veya bir değişiklik bekletilirken etiket, daha önce kaydedilen düzeye göre belirlenmeye devam eder (bkz. [Özel ve karşılanan düzey](#custom-and-meets)); o bölüm tamamlandıktan sonra düzeyi yeniden uygulamak onu kaydeder.

## Güvenlik kontrol listesi

Güvenlik kontrol listesi kartı, hiçbir hazır ayarın koymadığı korumaları listeler; her birinin bir durumu ve açık kaldığı sürece bir düzeltme bağlantısı vardır:

- yapılandırma deposunun kilidini açmak için zorunlu passkey;
- ayrı bir onay anahtarı;
- ekip yalıtımı ve bunun makinede zorunlu kılınması;
- bir güvenlik iletişim kişisi;
- sahip kurtarma: ikinci bir sahip ya da yönetici veya sahibin kurtarma kiti yuvası;
- sahibin ve kimlik doğrulama uygulaması kullanan her yöneticinin kaydettiği yedek kodlar;
- her sahip ve yönetici için iki faktör;
- tanımlanmış davet alan adları.

Bir satır tamamlandı, yapılacak, henüz kullanılamıyor (IP izin listesi ya da denetim dışa aktarımı gibi Rediacc'ın şimdiye kadar sunmadığı bir koruma) veya uygulanamaz (yapılandırma deposu olmayan bir kuruluştaki depo satırı ya da geçiş bu sürümde kullanılamadığından ekip yalıtımına hiç geçmemiş bir kuruluştaki ekip yalıtımı) olabilir. [Tek oturum açma](/tr/docs/single-sign-on), SCIM ve doğrulanmış alan adları isteğe bağlıdır: her biri kullanıma alındığında tamamlanmış sayılır, öncesinde uygulanamaz durumdadır ve puanı değiştirmez. Puan, satırlar ve her düzey ayarı üzerinden karşılanan ağırlığın uygulanabilir ağırlığa oranıdır, 100 üzerinden; bir düzey ayarı Güçlendirilmiş alt sınırında ya da daha sıkıysa karşılanmış sayılır.

## Bekletilen değişiklikler

Bir düzey ayarını gevşeten değişiklik, hangi sayfadan gelirse gelsin hemen uygulanmaz: kuruluş ayarları, yapılandırma deposunun oturum, onay ve SSH geçişi ayarları, Riskli izin, yeniden davet anahtarı, politika kaydı ya da bir düzey uygulaması. Düzeyi olmayan iki tür ayar da aynı şekilde bekletilir: bağlı yapay zekâların silme isteklerine karşı olan anahtar ve uygulamalara kimlerin erişebileceğine ilişkin sınırlar. Yanıt, değerler değişmeden HTTP 202 olur ve Bekleyen güvenlik değişiklikleri kartı değişikliği listeler.

- Öneren kişi dışında ikinci bir sahip ya da yönetici, iki faktör ve yükseltilmiş oturumla onaylar; değişiklik hemen uygulanır.
- İkinci bir sahibi ya da yöneticisi olmayan kuruluş, bir sahip ya da yönetici daha önce iptal etmezse değişikliği 24 saat sonra uygular.
- Bekletilen bir değişikliğin süresi 7 gün sonra dolar ve hiçbir şey uygulanmaz.

Sıkılaştırma hemen uygulanır. Passkey zorunluluğu, ayrı onay anahtarı ve davet alan adları her iki yönde de hemen uygulanır. Herhangi bir değişikliği önermek, önerenin kendi iki faktörünü gerektirir.

## Sapma uyarıları

Bir gevşetme uygulandığında ya da etiket Özel olduğunda, bir `org.security.posture_drift` olayı eski ve yeni etiketi, ayarları, işlemi yapanı ve onaylayanı kaydeder. Her sahip bir bildirim alır; her sahip ve güvenlik iletişim kişisi de bir e-posta alır. Uyarı zorunludur: hiçbir bildirim tercihi onu kapatmaz.

## Uyumluluk dışa aktarımı

Uyumluluk dışa aktarımı kartı sahipler ve yöneticiler için bir JSON ya da CSV dosyası indirir: her ayar için geçerli değeri, her düzeydeki değeri, etiket ve karşılanan düzey, SOC 2 ve ISO 27001 kontrolleri ile işlemi yapan ve onaylayanla birlikte son değişikliği içeren bir satır; ardından kontrol listesi satırları ve puan. Her indirme bir `org.security.exported` olayı yazar. [SOC 2](/tr/docs/legal-soc2) ve [ISO 27001](/tr/docs/legal-iso27001) sayfaları her dışa aktarım anahtarını kontrolleriyle eşler.
