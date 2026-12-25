---
title: Hesap Güvenliği ve API
description: Oturum açma yöntemleri, API token'ları, oturumlar, izin modeli ve CLI kimlik doğrulaması.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: tr
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Hesap Güvenliği ve API

Rediacc, portaldaki kişileri, betikleri ve ajanları API token'ları ile, CLI'ı ise cihaz kodu akışıyla doğrular. Her birinin neler yapabileceğini üç izin katmanı belirler.

## Oturum açma yöntemleri

![Auth Flow](/img/account-auth-flow.svg)

- **Parola.** E-posta ve parola.
- **Magic link.** E-postayla gelen, parolasız ve 15 dakika geçerli bir bağlantı.
- **İki aşamalı doğrulama.** Yedek kodlarla birlikte bir kimlik doğrulayıcı uygulama (TOTP). 2FA açıkken oturum açmak için parola veya magic link ile 6 haneli bir kod gerekir.
- **Bağlı hesaplar.** **Ayarlar** bölümünden bağlanan bir Google, GitHub, Microsoft veya GitLab hesabı parolasız oturum açar. Bu yolla başlayan bir oturum, kimlik bilgilerini değiştirmeden önce kimlik doğrulama uygulaması kodu gibi yerel bir faktörü kanıtlamalıdır. Ayrıntılar için [Çoklu Oturum Açma ve Bağlı Hesaplar](/tr/docs/single-sign-on) sayfasına bakın.

Profili, parolayı ve 2FA'yı [Etkinlik, oturumlar ve ayarlar](/tr/docs/account-security-activity) sayfasından yönetin.

2FA kurulumu yedek kodları gösterdikten sonra `Kodlarımı kaydettim` düğmesi, bunların saklandığını işaretler. Hesap ayarlarındaki **Yedek kodları onayla** düğmesi aynı işi daha sonra yapar. Kodları yeniden üretmek onayı siler ve güvenlik kontrol listesindeki Yedek kodlar kaydedildi satırı onayı izler. Kuruluş sahipleri ve yöneticileri üyelerin iki faktör durumunu [Kuruluş Güvenliği](/tr/docs/organization-security) sayfasında görür.

## API token'ları

API token'ları, lisans etkinleştirme ve durum kontrolü gibi makineden makineye işlemleri doğrular.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Portalda **Belirteçler** sayfasını açın ve **+ Token Oluştur** seçeneğini seçin.
2. Kapsamları ve isteğe bağlı olarak bir ekip seçin.
3. Token'ı kopyalayın. Değer yalnızca bir kez gösterilir.

Token, ilk isteğinin IP adresine bağlanır, tek bir ekiple sınırlanabilir ve oluşturan kişi kuruluştan ayrıldığında iptal edilir.

### IP adresi değiştiğinde

Token, kendi adresi dışındaki her adresten reddedilir; örneğin internet sağlayıcısı yeni bir adres atadığında.

- **2FA açık, etkileşimli terminal.** CLI 6 haneli kodu sorar, token'ı yeni adrese taşır ve komutu yeniden çalıştırır. Taşıma için yedek kodlar kabul edilmez.
- **Betikler ve CI.** Komut başarısız olur ve iki çözüm önerir: etkileşimli bir terminalde herhangi bir `rdc` komutunu (örneğin `rdc auth status`) bir kez çalıştırıp kodu girin ya da `rdc auth login` komutunu çalıştırın.
- **2FA kapalı.** Token taşınamaz. `rdc auth login` yenisini verir.
- **Yanlış kodlar.** 15 dakika içinde 5 yanlış kod taşımayı kilitler; önce 5 dakika, sonra her seferinde iki katı süreyle en fazla 1 saate kadar. 4 kilitten sonra token, bir sonraki `rdc auth login` komutuna kadar taşınamaz.

Her taşıma, eski ve yeni adresle birlikte portaldaki etkinlik günlüğünde görünür.

## CLI'da oturum açma

```bash
rdc auth login
```

Komut bir kod ve `/account/authorize` gibi bir adres yazdırır. Kodu tarayıcıda onaylamak girişi tamamlar; bu, başsız (headless) makinelerde de çalışır. Otomasyon için token'ı `rdc auth login --token -` ile verin veya `REDIACC_TOKEN` ayarlayın.

[Yapılandırma Depolama](/tr/docs/config-storage), oturum açılmış hesaba bağlı ve 10 dakika sonra sona eren ayrı bir onay kullanır. [Güvenlik Modeli](/tr/docs/security-model) kimin neyi görebileceğini açıklar.

## Oturumlar

| Oturum | Süre | Yenileme |
|---|---|---|
| Access | 15 dakika | Yenileme oturumu üzerinden otomatik |
| Refresh | 7 gün | Her kullanımda döndürülür |
| Elevated | 10 dakika | Yeniden kimlik doğrulama gerektirir |

Yükseltilmiş oturumlar hassas işlemleri korur: parola ve e-posta değişiklikleri, 2FA kurulumu, sahiplik devirleri ve yıkıcı yönetici işlemleri.

## İzin katmanları

![Permission Flow](/img/account-permission-flow.svg)

1. **Sistem rolü.** Sistem yönetimine erişim.
2. **Kuruluş rolü.** Sahip, yönetici veya üye.
3. **Ekip rolü.** Ekip yöneticisi veya üye. Kuruluş sahipleri ve yöneticileri ekip denetimlerini atlar.

Bir ekip kaynağına yönelik istek, uygulanan her katmandan geçmelidir.

## Yapay zekâ ajanları

`rdc`, her çağrıyı ortam sinyallerinden ve süreç soyağacından yola çıkarak insan veya ajan olarak sınıflandırır. Ajanlar daha dar bir izin kümesi alır ve her karar, CLI'nin yerel denetim günlüğüne, yani `rdc`'nin çalıştığı makinedeki bir dosyaya yazılır. Günlüğü `rdc config audit verify` ile doğrulayın. Tam matris [Yapay Zekâ Ajanı Güvenliği ve Koruma Önlemleri](/tr/docs/ai-agents-safety) sayfasındadır.

## İlgili sayfalar

- [Hesap Yönetimi](/tr/docs/account-management)
- [Etkinlik, oturumlar ve ayarlar](/tr/docs/account-security-activity)
- [Çoklu Oturum Açma ve Bağlı Hesaplar](/tr/docs/single-sign-on)
- [Güvenlik Modeli](/tr/docs/security-model)
- [Sürüm Kanalları](/tr/docs/release-channels)
