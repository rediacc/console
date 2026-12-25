---
title: Etkinlik, Oturumlar ve Ayarlar
description: Oturum açma oturumlarını ve hesap olaylarını inceleyin; profil, parola ve iki aşamalı doğrulama ayarlarını yönetin.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: tr
sourceHash: "26539a11dfb215b1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Etkinlik, Oturumlar ve Ayarlar

Kişisel güvenliği iki portal sayfası kapsar: Activity, kimin neyi nereden yaptığını gösterir; Account settings ise oturum açma bilgilerini barındırır.

## Etkinlik ve oturumlar

**/account/activity** adresindeki Activity sayfası, açık olan her oturumu IP adresi ve cihazıyla birlikte listeler.

- **İptal Et** tek bir oturumu sonlandırır.
- **Revoke other sessions** mevcut oturum dışındakilerin tümünü sonlandırır.

Oturumların altında olay geçmişi yer alır: tür filtresi, her olayın kaynağı ve gerçekleştireni ile tam kayıt için **Ayrıntıları görüntüle** bağlantısı bulunur.

Geçmişin iki kapsamı vardır. Personal yalnızca üyenin kendi olaylarını gösterir. Organization ise sahip ve yöneticilere tüm üyelerin olaylarını gösterir; kapsam seçici bunu mevcut ekibe ya da tüm ekiplere daraltır.

`rdc`, makinelerdeki komutlarını bu geçmişe ekler. Böyle bir olay makinenin ve uygulamanın adını, komutu, sonucunu ve bir hatadan sonra hata metnini içerir. Üç ay saklanır. [Kendi hesap sunucunuzda](/tr/docs/on-premise) bu olaylar, sunucunun diğer olayları kadar süre saklanır.

## Hesap ayarları

**/account/settings** adresindeki ayarlar iletişim kutusunun Account sekmesi oturum açma bilgilerini barındırır. Güvenlik özeti, etkin oturum sayısını ve son güvenlik olayını gösterir ve Activity'ye bağlantı verir.

- **Profil.** Şirket adı ve hesap e-postası. E-posta değişikliği posta ile doğrulanır.
- **Görünen ad.** Değişiklik bir gerekçeyle gönderilir ve bir yönetici onayladığında geçerli olur. Bekleyen veya reddedilen bir talep notunu gösterir.
- **Şifre.** Mevcut parolayı değiştirin ya da yalnızca magic link ile oturum açan bir hesapta parola belirleyin.
- **İki faktörlü kimlik doğrulama.** Bir kimlik doğrulayıcı uygulamayı etkinleştirin ya da doğrulama kodunu onaylayarak devre dışı bırakın.
- **Geri bildirim raporları.** CLI'dan gelen hata raporlarının kuruluş yöneticileriyle paylaşılıp paylaşılmayacağını ve bir Rediacc sorunu hataya yol açtığında konsolun hata raporu göndermeyi önerip önermeyeceğini seçin.

## İlgili sayfalar

- [Hesap Güvenliği ve API](/en/docs/account-security)
- [Hesap Yönetimi](/en/docs/account-management)
