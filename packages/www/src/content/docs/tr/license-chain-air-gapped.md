---
title: "İnternete Kapalı Yenileme ve Denetim"
description: "Bir yetki devri sertifikasını giden erişim olmadan yenileyin, paylaşılan sertifikaları algılayın ve şirket içi sunucular için e-postayı yapılandırın."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: tr
sourceHash: "a7904568d5665bf8"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# İnternete Kapalı Yenileme ve Denetim

Giden HTTPS erişimi olmayan bir şirket içi kurulum, yetki devri sertifikasını elle taşınan imzalı bir dosya aracılığıyla yeniler. Aynı zincir denetimleri, Rediacc'ın bir sertifikanın paylaşıldığını fark etmesini sağlar.

## Bir sertifikayı çevrimdışı yenileme

1. Şirket içi yönetici sayfasında **Download renewal request**'i seçin. Dosya yerel zincir konumunu tutar ve kurulum tarafından imzalanır.
2. Dosyayı USB veya şifreli e-posta ile portal erişimi olan bir makineye taşıyın.
3. Portalda **/account/delegation-certs** sayfasında **Upload renewal request**'i seçin ve dosyayı seçin.
4. Yeni sertifikayı indirin ve şirket içi sunucuya geri taşıyın.
5. Onu şirket içi yönetici sayfasına yükleyin.

Üst akış, 7 günden eski olan, etkin sertifikadan farklı bir anahtarla imzalanmış olan ya da yenilenecek etkin sertifikası bulunmayan bir isteği reddeder. Zincir uyuşmazlığı nedeniyle reddedilen bir istek, algılanmış bir çatallanmadır (aşağıya bakın). Reddedilen bir istek mevcut sertifikayı yerinde bırakır.

Dosya yoldayken kurulum lisans vermeye devam eder. Yeni sertifika yüklendiğinde kurulum, yerel defterdeki bilinen bir noktaya bağlanıyorsa onu kabul eder. Yerel zincirin ilerisinde olan ya da onunla çelişen bir sertifika `chain-ahead` veya `chain-fork` ile reddedilir. Yazma dondurmasına gerek yoktur.

## Çatallanma algılama

Bir sertifikayı paylaşmak ya da tek sertifikadan iki sunucu çalıştırmak, zincirlerinin ayrışmasına yol açar. Yenilemede üst akış, bildirilen zincir konumunu kendi kaydıyla karşılaştırır. Uyuşmazlık, `CHAIN_FORK_DETECTED` ve zincirlerin ayrıştığı sıra numarasıyla reddedilir. Yenilenen sertifika meşru zincirden devam eder; bu yüzden ayrışmış bir kopyadaki makineler yeni lisansları reddeder.

## Dönemsel denetim

Şirket içi sunucular, yenilemeden zincir bütünlüğünü denetleyebilir. Üst akış geçerli yanıtını verir ya da zincirlerin farklılaştığı ilk sırayı adlandırır. Varsayılan haftalık bir denetimdir ve şirket içi ortamda üst akış denetim adresiyle yapılandırılır.

## E-posta aktarımı

Bir şirket içi sunucu hesap e-postasını (magic link'ler, parola sıfırlamaları, güvenlik bildirimleri), başlangıçta `EMAIL_TRANSPORT` ile seçilen iki aktarımdan biriyle gönderir.

| Aktarım | Ayarlar |
|---|---|
| `ses` (varsayılan) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Exchange, Postfix, SendGrid veya Mailgun gibi herhangi bir SMTP sunucusu çalışır. Şablonlar aktarımlar arasında aynıdır.

## İlgili sayfalar

- [Yetki devri sertifikaları](/en/docs/license-chain-delegation)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
- [Şirket İçi Kurulum](/en/docs/on-premise)
