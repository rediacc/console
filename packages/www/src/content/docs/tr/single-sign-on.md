---
title: "Çoklu Oturum Açma ve Bağlı Hesaplar"
description: "Google, GitHub, Microsoft veya GitLab ile oturum açma, bu hesapları tek bir Rediacc hesabına bağlama ve oturumların bir kuruluşa nasıl bağlı kaldığı."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: tr
sourceHash: "8e3fac202dd4dc98"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
---

# Çoklu Oturum Açma ve Bağlı Hesaplar

Sosyal oturum açma, mevcut bir Google, GitHub, Microsoft veya GitLab hesabıyla portala girmeyi sağlar. Her planda kullanılabilir. Bir sağlayıcı, oturum açma sayfasında yalnızca sunucuda yapılandırılmışsa görünür.

## Sosyal oturum açma

1. Oturum açma sayfasında bir sağlayıcı için **Şununla devam et** seçeneğini seçin.
2. Sağlayıcı onay ister ve Rediacc'e geri döner.
3. **/account/sso/continue** adresindeki kısa bir onay sayfası oturum açmayı tamamlar.

Her sağlayıcı e-posta adresinin doğruluğunu güvence altına almalıdır. Bunu yapamayan bir sağlayıcı hesabı reddedilir:

- **Google.** E-posta doğrulanmış olmalıdır.
- **GitHub.** Hesabın doğrulanmış bir birincil e-postası olmalı ve en az 7 günlük olmalıdır.
- **Microsoft.** Kişisel ve iş hesapları kabul edilir. Hesap, kiracı (tenant) ve nesne kimliğiyle tanınır; bu yüzden aynı kişinin iki kiracıdaki hesapları iki ayrı hesap sayılır.
- **GitLab.** E-posta gitlab.com üzerinde onaylanmış olmalıdır.

Hesap, sağlayıcının kalıcı kimliğiyle tanınır, e-postayla asla. Sağlayıcıda e-postanın değişmesi, hangi Rediacc hesabının açılacağını değiştirmez.

## Mevcut bir hesaba bağlama

Sağlayıcının e-postası mevcut bir Rediacc hesabıyla eşleşirse hiçbir şey otomatik bağlanmaz. Bağlama ancak şu adımlardan biriyle tamamlanır:

- Tarayıcıda o hesaba ait bir oturum zaten vardır.
- Hesabın e-posta adresine gönderilen 6 haneli kod girilir.

Hesabı olmayan bir e-posta, kaydın açık olduğu yerde yeni bir hesap oluşturur ve e-posta kanıtlanmış sayılır. [Kapalı bir ülkeden](/tr/docs/installation#kapalı-ülkeler) hesap oluşturulmaz. Hesabın yalnızca iş amaçlı kullanıma açık olduğu bir ülkede sosyal oturum açma hesap oluşturmaz: ilk kayıt için bir e-posta adresi ve iş amaçlı kullanımın onaylanması gerekir. Şirket modundaki bir örnekte kayıt kapalıdır ve sosyal oturum açma, sahip etkinleştirene kadar kapalı kalır.

**Ayarlar** bölümü bağlı hesapları listeler. Bir hesabın bağlantısını kaldırmak, o sağlayıcı üzerinden açılan tüm oturumları sonlandırır. Kalan tek giriş yolunun bağlantısı kaldırılamaz; önce bir parola veya başka bir sağlayıcı eklenmelidir.

## Kimlik bilgisi kilidi

Sosyal hesapla başlayan bir oturum, kimlik bilgisi oturumu değildir. Parola değiştirme, geçiş anahtarı (passkey) kaydetme, iki aşamalı doğrulamayı kurma veya kapatma, e-posta değiştirme ve kurtarma verilerine dokunma, ayrıca bir hesabın bağlantısını kaldırma, oturum yerel bir faktörü kanıtlayana kadar 403 `LOCAL_FACTOR_REQUIRED` yanıtı alır. Aynı oturumda yeni bir doğrulayıcı kodu veya passkey denetimi kilidi 10 dakikalığına açar. Sihirli bağlantı veya parola sayılmaz, başka bir oturumun kanıtı da hiçbir şeye izin vermez.

Sosyal oturumlar, etkinlikten bağımsız olarak oturum açıldıktan 12 saat sonra da sona erer.

## Kuruluşa bağlı oturumlar

Her oturum, oturum açılırken seçilen tek bir kuruluşa aittir. Birden çok kuruluş varsa ve hiçbiri belirtilmemişse oturum en son kullanılana bağlanır.

- Başka bir kuruluşu belirten istek 403 `ORG_SESSION_MISMATCH` yanıtı alır ve portal kilidi açık her yapılandırma deposunu kilitler.
- Portalın çalışma alanı menüsünde başka bir kuruluş seçmek, hedefe bağlı yeni bir oturum açar ve eskisini sonlandırır. Sosyal oturum kuruluş değiştiremez; kendi oturum açmasını zorunlu kılan bir kuruluş ise oturum açma URL'siyle birlikte 403 `SSO_REQUIRED` yanıtı verir.
- Sunucunun iptal ettiği oturum 401 `SESSION_REBIND` yanıtı alır. Bu bağlamadan önce oluşturulan oturumlar bir kez daha oturum açar.

CLI bu yanıtları anlaşılır iletilere çevirir. Böyle bir iletiden sonra `rdc auth login` yeniden oturum açar ya da iletideki oturum açma URL'si kullanılır, ardından komut tekrarlanır.
