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
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# İnternete Kapalı Yenileme ve Denetim

Giden HTTPS erişimi olmayan bir şirket içi kurulum, yetki devri sertifikasını elle taşınan imzalı bir dosya aracılığıyla yeniler.

## Bir sertifikayı çevrimdışı yenileme

1. Şirket içi yönetici sayfasında **Download renewal request**'i seçin. Dosya yerel zincir konumunu tutar ve kurulum tarafından imzalanır.
2. Dosyayı USB veya şifreli e-posta ile portal erişimi olan bir makineye taşıyın.
3. Portalda **/account/delegation-certs** sayfasında **Upload renewal request**'i seçin ve dosyayı seçin.
4. Yeni sertifikayı indirin ve şirket içi sunucuya geri taşıyın.
5. Onu şirket içi yönetici sayfasına yükleyin.

Üst akış, 7 günden eski olan, etkin sertifikadan farklı bir anahtarla imzalanmış olan ya da yenilenecek etkin sertifikası bulunmayan bir isteği reddeder. Zincir uyuşmazlığı nedeniyle reddedilen bir istek, algılanmış bir çatallanmadır (aşağıya bakın). Reddedilen bir istek mevcut sertifikayı yerinde bırakır.

Dosya yoldayken kurulum lisans vermeye devam eder. Yeni sertifika yüklendiğinde kurulum, yerel defterdeki bilinen bir noktaya bağlanıyorsa onu kabul eder. Yerel zincirin ilerisinde olan ya da onunla çelişen bir sertifika `chain-ahead` veya `chain-fork` ile reddedilir. Yazma dondurmasına gerek yoktur.

## Çatallanma algılama

Tek sertifikayla çalışan iki sunucu iki farklı zincir oluşturur. Yenilenen sertifika, onu isteyen sunucunun zincir konumunu belirtir ve kendi zinciri bu konuma uymayan bir sunucu onu `chain-ahead` veya `chain-fork` ile reddeder. Üst akış, bildirilen konum abonelik için kendisinin verdiği bir lisansla çeliştiğinde yenilemeyi `CHAIN_FORK_DETECTED` ile reddeder. Şirket içi bir sunucunun verdiği lisansları görmez, bu nedenle paylaşılan her sertifikayı fark etmez.

## İstek üzerine denetim

Yenilemeler arasında otomatik denetim yoktur. Bir zincirden şüphe duyulursa Rediacc desteği, gönderdiğiniz zincir konumlarını kendi kaydıyla karşılaştırabilir. Yanıt geçerlidir ya da ikisinin farklılaştığı ilk sıradır.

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
