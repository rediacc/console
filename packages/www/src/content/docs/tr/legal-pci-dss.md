---
title: "PCI DSS Uyumluluğu"
description: "Rediacc'ın şifrelemesinin, depo başına yalıtımının ve denetim günlüğünün PCI DSS gereksinimleriyle nasıl eşleştiği."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: tr
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1, kart sahibi verilerini saklayan, işleyen veya ileten her kuruluş için geçerlidir. Referans: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc altyapı araçlarıdır ve PCI sertifikalı bir servis değildir. Depo yalıtımı ve şifrelemesi, kart sahibi verilerini tutan sistemleri daraltabilir. Kapsam belirleme, kanıt ve değerlendirme, kuruluşun değerlendiricisiyle yürüttüğü iş olarak kalır.

## Gereksinim Eşlemesi

| Gereksinim | Rediacc yeteneği |
|-------------|--------------------|
| Gereksinim 1, ağ güvenliği kontrolleri | Her depo kendi Docker daemon'unda ve ağında çalışır ve farklı depoların konteynerleri iletişim kurmaz. |
| Gereksinim 2, güvenli yapılandırmalar | Rediaccfile yaşam döngüsü kancaları yapılandırmayı yeniden üretilebilir kılar. Şifreleme kimlik bilgileri rastgeledir. |
| Gereksinim 3, saklanan hesap verilerini koruma | Her depo durağan halde kendi anahtarıyla şifrelenir. |
| Gereksinim 4, iletimdeki verileri koruma | Uzak işlemler SSH üzerinden çalışır ve yedekler şifreli birimleri aktarır. |
| Gereksinim 6, güvenli geliştirme | Bir fork, üretimle bağlantısı olmayan bir test ortamı sağlar. Bir fork yine de üretim verisini tutar; bu yüzden temizleyin ya da kapsam içinde sayın. |
| Gereksinim 7, erişimi kısıtlama | Bir depoya erişim başka birine erişim vermez. SSH anahtarıyla kimlik doğrulama. |
| Gereksinim 8, tanımlama ve kimlik doğrulama | SSH anahtarları, IP bağlamalı kapsamlı API token'ları, isteğe bağlı iki aşamalı doğrulama. |
| Gereksinim 9, fiziksel erişim | Makineleri müşteri denetler. Şifreli birimler kimlik bilgileri olmadan okunamaz. |
| Gereksinim 10, günlükleme ve izleme | Denetim günlüğü kimlik doğrulamayı, API token'larını, yapılandırma deposunu, lisanslamayı ve makine işlemlerini kaydeder; kullanıcıya, ekibe, türe ve tarihe göre filtrelenebilir ve JSON olarak dışa aktarılabilir. |
| Gereksinim 12.8, üçüncü taraf sağlayıcılar | Rediacc depo verilerini işlemez; şifreli olarak sakladığı barındırılan yedekler ile kuruluş bunları kullandığında [barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin okudukları hariçtir. |

## Ağ Bölümleme

Yalıtım her depo için varsayılandır, bakımı gereken bir güvenlik duvarı kural kümesi değildir. Ödeme işleyen bir depo, aynı makinedeki diğer uygulamalardan ayrı olarak kendi Docker daemon'una ve ağına sahiptir.

Bu bölümlemenin belirli bir kart sahibi verisi ortamı için Gereksinim 1'i karşılayıp karşılamadığı değerlendiricinin kararıdır. Ana makine düzeyindeki kontroller, makinenin kendi güvenlik duvarı ve makineye erişim, depo sınırının dışındadır.

## Kapsam

Kendi sunucunuzda barındırma kapsamı şu şekillerde azaltabilir:

- Rediacc üzerinden kart sahibi verisi akışında hiçbir bulut sağlayıcısı yer almaz.
- Şifreleme kimlik bilgileri müşterinin yapılandırmasında tutulur.
- Fiziksel güvenliği müşteri yönetir.

Rediacc hesap servisi, depo içeriğini değil, hesap ve lisanslama verilerini işler. Kart sahibi verilerini yapılandırma deposu girdilerinden, depo adlarından ve etiketlerinden uzak tutun.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Mimari](/tr/docs/architecture)
- [Hesap Güvenliği](/tr/docs/account-security)
