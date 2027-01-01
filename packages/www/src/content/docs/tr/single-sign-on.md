---
title: "Çoklu Oturum Açma ve Bağlı Hesaplar"
description: "Google, GitHub, Microsoft veya GitLab ile, bir kuruluşun kendi OpenID Connect sağlayıcısı üzerinden ya da kendi barındırılan bir sunucuda SAML veya LDAP üzerinden oturum açma. Bağlı hesapları ve oturumların tek bir kuruluşa nasıl bağlı kaldığını da anlatır."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: tr
sourceHash: "df304669e9657c77"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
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

Hesabı olmayan bir e-posta, kaydın açık olduğu yerde yeni bir hesap oluşturur ve e-posta kanıtlanmış sayılır. [Kapalı bir ülkeden](/tr/docs/installation#closed-countries) hesap oluşturulmaz. Hesabın yalnızca iş amaçlı kullanıma açık olduğu bir ülkede sosyal oturum açma hesap oluşturmaz: ilk kayıt için bir e-posta adresi ve iş amaçlı kullanımın onaylanması gerekir. Şirket modundaki bir örnekte kayıt kapalıdır ve sosyal oturum açma, sahip etkinleştirene kadar kapalı kalır.

**Ayarlar** bölümü bağlı hesapları listeler. Bir hesabın bağlantısını kaldırmak, o sağlayıcı üzerinden açılan tüm oturumları sonlandırır. Kalan tek giriş yolunun bağlantısı kaldırılamaz; önce bir parola veya başka bir sağlayıcı eklenmelidir.

## Kimlik bilgisi kilidi

Sosyal hesapla başlayan bir oturum, kimlik bilgisi oturumu değildir. Parola değiştirme, geçiş anahtarı (passkey) kaydetme, iki aşamalı doğrulamayı kurma veya kapatma, e-posta değiştirme ve kurtarma verilerine dokunma, ayrıca bir hesabın bağlantısını kaldırma, oturum yerel bir faktörü kanıtlayana kadar 403 `LOCAL_FACTOR_REQUIRED` yanıtı alır. Aynı oturumda yeni bir doğrulayıcı kodu veya passkey denetimi kilidi 10 dakikalığına açar. Sihirli bağlantı veya parola sayılmaz, başka bir oturumun kanıtı da hiçbir şeye izin vermez.

Sosyal oturumlar, etkinlikten bağımsız olarak oturum açıldıktan 12 saat sonra da sona erer.

## Kuruluşa bağlı oturumlar

Her oturum, oturum açılırken seçilen tek bir kuruluşa aittir. Birden çok kuruluş varsa ve hiçbiri belirtilmemişse oturum en son kullanılana bağlanır.

- Başka bir kuruluşu belirten istek 403 `ORG_SESSION_MISMATCH` yanıtı alır ve portal kilidi açık her yapılandırma deposunu kilitler.
- Portalın çalışma alanı menüsünde başka bir kuruluş seçmek, hedefe bağlı yeni bir oturum açar ve eskisini sonlandırır. Sosyal hesapla başlayan oturum aynı şekilde kuruluş değiştirir. Bir kuruluşun tek oturum açmasıyla (SSO) başlayan oturum kuruluş değiştiremez; kendi oturum açmasını zorunlu kılan bir kuruluş ise oturum açma URL'siyle birlikte 403 `SSO_REQUIRED` yanıtı verir.
- Sunucunun iptal ettiği oturum 401 `SESSION_REBIND` yanıtı alır. Bu bağlamadan önce oluşturulan oturumlar bir kez daha oturum açar.

CLI bu yanıtları anlaşılır iletilere çevirir. Böyle bir iletiden sonra `rdc auth login` yeniden oturum açar ya da iletideki oturum açma URL'si kullanılır, ardından komut tekrarlanır.

## Bir kuruluşun tek oturum açma özelliği

Rediacc bulutunda bir kuruluş, kişilerinin kendi OpenID Connect sağlayıcısı üzerinden oturum açmasını sağlayabilir. Tek oturum açma, Professional ve üzeri planlara dahildir.

1. Bir sahip veya yönetici portalda **Tek oturum açma** sayfasını açar ve sağlayıcının veren (issuer) değerini, istemci kimliğini ve istemci gizli anahtarını girer.
2. Aynı sayfadaki giriş URL adı, kişilerin oturum açtığı adresi belirler: `/account/login/<name>`.

Sayfa, kuruluşun alan adlarını da bir TXT kaydıyla doğrular. Business ve üzeri planlardaki SCIM, kimlik sağlayıcısının üye eklemesine ve kaldırmasına olanak tanır. Portalda henüz bunun için bir sayfa olmadığından token'ları API üzerinden oluşturulur.

## Kendi barındırılan sunucuda SAML ve LDAP

[Kendi barındırılan bir sunucu](/tr/docs/on-premise), kişilerin şirketin kendi SAML sağlayıcısı veya LDAP dizini üzerinden oturum açmasını sağlayabilir. Rediacc bulutu ikisini de sunmaz; kendi barındırılan bir sunucu da sosyal oturum açma sunmaz. Tek oturum açma, Professional ve üzeri planlara dahildir.

Sunucu her ikisinin ayarlarını ortam değişkenlerinden okur. Gerekli değişkenlerin yalnızca bir kısmı ayarlanmışsa sunucu başlamaz ve günlük neyin eksik olduğunu belirtir. `rdc server install` komutunun compose dosyası bu değişkenleri aktarmaz; bu nedenle kullanılan her biri, dosyadaki `web` hizmetinin `environment` listesine eklenir.

**SAML** için `SAML_IDP_ENTITY_ID`, `SAML_IDP_SSO_URL`, `SAML_IDP_CERT` ve `PUBLIC_SITE_URL` gerekir. Giriş sayfası bu durumda sağlayıcıya götüren bir düğme gösterir. Sağlayıcı şu değerlerle ayarlanır:

| Sağlayıcıdaki ayar | Değer |
|---|---|
| Varlık kimliği (audience) | `https://<server>/account/api/v1/auth/saml` |
| Yanıt adresi (ACS URL) | `https://<server>/account/api/v1/auth/saml/acs` |
| İmza | Yalnızca yanıt değil, assertion imzalanır |
| Name ID | Kalıcı. E-posta adresi veya geçici bir kimlik reddedilir. |
| Öznitelik | `email` veya `mail` olarak e-posta adresi |

**LDAP** için `LDAP_URL`, `LDAP_BIND_DN`, `LDAP_BIND_PASSWORD` ve `LDAP_BASE_DN` gerekir. Bağlantı her zaman şifrelidir: `ldaps://` veya `LDAP_START_TLS=true` ile `ldap://`. `LDAP_CA_CERT` özel bir sertifika yetkilisini belirtir, `LDAP_USER_FILTER` ise arama filtresinin yerine geçer. Filtre `{username}` içermelidir, yoksa sunucu başlamaz. Oturum açma bir istektir: `username` ve `password` ile `POST /account/api/v1/auth/ldap/login`. Giriş sayfasında bunun için bir form yoktur.

Kurallar ikisi için de aynıdır:

- Yalnızca sunucunun kuruluşunun üyeleri oturum açar; bu nedenle yeni bir kişi önce davet edilir.
- İlk oturum açma, sağlayıcıdan veya dizinden gelen e-posta adresini bir üyeyle eşleştirir. Kişiler o adresi orada kendileri değiştirememelidir.
- Sonraki oturum açmalar kalıcı kimliğe göre yapılır; bu nedenle yeni bir ad veya e-posta adresi hiçbir şeyi değiştirmez.
- Oturum, açıldıktan 12 saat sonra sona erer ve [kimlik bilgisi kilidi](/tr/docs/single-sign-on#the-credential-lock) uygulanır.

## Kimlikler tek bir sunucuya aittir

Kendi barındırılan bir sunucu, ilk SAML veya LDAP oturum açmasında kendine bir kimlik (id) verir ve orada bağlanan her kimlik bunu taşır. Rediacc bulutundan gelen bir kimlik, kendi barındırılan bir sunucuda kimsenin oturumunu açmaz; ikisi aynı kimlik sağlayıcısını kullansa bile tersi de geçerlidir. İkisini de kullanan bir kişinin iki ayrı hesabı olur.
