---
title: "Şirket İçi Lisanslama"
description: "Şirket içi bir sunucunun yetki devri sertifikasıyla nasıl lisanslandığı ve sertifikanın nasıl uygulanacağı, yenileneceği ve sorunlarının nasıl giderileceği."
category: "Guides"
tags:
  - account
  - security
subcategory: setup
order: 5.1
language: tr
sourceHash: "96f35a9e6d25421a"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Şirket İçi Lisanslama

Şirket içi bir sunucu, üst akışta imzalanan bir yetki devri sertifikası altında yerel olarak lisans düzenler. Sertifika, sunucunun kendi imzalama anahtarına yetki verir ve onu aboneliğin plan limitlerinin içinde tutar. Kriptografik tasarım [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain) sayfasındadır. Bu sayfa işlemleri kapsar.

## Bir abonelik, bir kurulum

Bir abonelik en fazla bir etkin yetki devri sertifikası tutar. Her kurulum limitlerini kendi yerel defterine karşı uygular; bu yüzden ikinci bir sertifika, uzlaştırma yolu olmadan kotayı çoğaltır. Staging, felaket kurtarma veya başka bir bölge gibi ayrı ortamların her biri için bir abonelik gerekir. İkinci bir etkin sertifika oluşturmak reddedilir; mevcut sertifika adlandırılır ve yenileme (zinciri korur) ya da iptal edip yeniden oluşturma (sıfırlar) seçenekleri sunulur.

## Sertifika nasıl gelir

Kurulum imzalama anahtarlarını makinede üretir ve oturum açılmış hesap, tam o anahtar için bir sertifika düzenler. Kurulum, yetki devri sertifikaları düzenleyebilen bir oturum gerektirir. Eski bir oturuma veya o kapsamı olmayan bir üyeye, 2FA'lı bir sahip veya yönetici olarak `rdc auth login` komutunu yeniden çalıştırması söylenir. Sertifikalar ayrıca portalda **Delegation certs** altında oluşturulabilir. Hesap sunucusuna yolu olmayan makineler için bkz. [Şirket içi çevrimdışı ve CLI](/en/docs/on-premise-offline).

## Sertifikayı değiştirme veya yenileme

```bash
rdc server cert apply accounts.example.com                       # from the logged-in account
rdc server cert apply accounts.example.com --cert cert.json      # from a file
rdc server status accounts.example.com                           # confirm the new certificate id
```

Komut sertifikayı çalışan sunucuya verir; sunucu onu doğrular ve yanıt verir. Hesap sunucusuna giden HTTPS erişimi olan bir sunucu, kurulum sırasında oluşturulan yalnızca yenileme token'ını kullanarak sona erme yaklaştıkça otomatik yeniler. Başarısız bir yenileme, mevcut sertifikayı süresi dolana kadar korur ve daha sonra yeniden dener.

## Bir sertifika reddedildiğinde

Sunucunun açılışta reddettiği bir sertifika onu durdurmaz. Sunucu ücretsiz katmanda başlar, lisans imzalama kullanılamaz ve `rdc server status` `cert REFUSED (reason)` gösterir. Onarmak için geçerli bir sertifikayla `rdc server cert apply` çalıştırın. Süresi dolmuş bir sertifika da sunucuyu aynı şekilde ücretsiz katmana düşürür ve çalışan servisler çalışmaya devam eder.

| Neden | Sebep |
|---|---|
| `malformed` | Dosya geçerli bir sertifika değil |
| `bad-signature` | Yapılandırılan üst akış anahtarıyla imzalanmamış |
| `wrong-key` | Bu sunucununkinden farklı bir anahtar için düzenlenmiş |
| `expired` | Geçerliliği zaten geçmiş |
| `not-newer` | Yürürlükteki sertifikadan yeni değil |
| `other-subscription` | Farklı bir aboneliğe ait |
| `chain-ahead`, `chain-fork` | Sunucunun yerel düzenleme defteriyle eşleşmiyor |
| `no-upstream-key` | Sunucunun doğrulama için üst akış anahtarı yok |

## Güvenlik özellikleri

Yetki devri modeli sahte lisanslara (sunucu yalnızca plan limitleri içinde imzalar), dağıtımlar arası sertifika paylaşımına (zincir ayrışması yenilemede algılanır), çok kurulumlu kota atlatmaya (abonelik başına bir sertifika) ve zincirin geri alınmasına karşı savunur. Yenileme token'ı yalnızca yenileme yetkisi verir.

Sızdırılmış bir şirket içi özel anahtara karşı savunmaz; böyle bir anahtar, sertifikanın süresi dolana kadar lisans imzalayabilir. Sertifikayı iptal edin, yeni bir anahtar için yenisini düzenleyin ve eski anahtarla imzalanan lisanslara şüpheyle bakın. Üst akış ana anahtarı güvenin köküdür.

## İlgili sayfalar

- [Şirket İçi Kurulum](/en/docs/on-premise)
- [Şirket içi çevrimdışı ve CLI](/en/docs/on-premise-offline)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
