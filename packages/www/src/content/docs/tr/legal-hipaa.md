---
title: "HIPAA Uyumluluğu"
description: "Rediacc'ın şifreleme ve yalıtım mimarisinin sağlık bilgilerini korumaya yönelik HIPAA güvence gereksinimleriyle nasıl eşleştiği."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: tr
sourceHash: "a1ff1efe4a4013c1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Health Insurance Portability and Accountability Act (HIPAA), kapsanan kuruluşların ve iş ortaklarının elindeki hasta sağlık bilgilerinin (PHI) korunması için ABD standartlarını belirler. Tam metin: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc teknik güvenceler sağlar. HIPAA uyumluluğu ayrıca hiçbir yazılımın sağlayamayacağı politikalar, risk analizi, eğitim ve sözleşmeler gerektirir.

## Teknik Güvenceler

| Gereksinim | Referans | Rediacc yeteneği |
|-------------|-----------|--------------------|
| Erişim denetimi | 45 CFR 164.312(a) | SSH anahtarıyla kimlik doğrulama, IP bağlamalı kapsamlı API token'ları, depolar arası yalıtım. |
| Denetim kontrolleri | 45 CFR 164.312(b) | Denetim günlüğü kimlik doğrulamayı, API token'larını, yapılandırma deposunu, lisanslamayı ve makine işlemlerini kapsar; kullanıcı ve ekip başına inceleme ile JSON dışa aktarımı vardır. |
| Bütünlük | 45 CFR 164.312(c) | Fork'lar, bir değişiklikten önce özgün verinin bir kopyasını tutar. `rdc repo admin validate`, şifreli depoyu, dosya sistemini ve yapılandırmasını denetler. |
| Şifreleme | 45 CFR 164.312(a)(2)(iv) | Her depo, kendi anahtarıyla bekleme sırasında şifrelenir. Yapılandırma deposu istemcide şifrelenir. |
| İletim güvenliği | 45 CFR 164.312(e) | Uzak işlemler SSH üzerinden çalışır ve yedekler şifreli birimleri aktarır. |

## İdari ve Fiziksel Güvenceler

| Gereksinim | Rediacc yeteneği |
|-------------|--------------------|
| İş gücü erişimi | Kapsamlı API token'ları ve ekip tabanlı erişim; ekipten çıkarmada token'lar iptal edilir. |
| Güvenlik olayları | Denetim günlüğü, kapsadığı işlemler için kimin ne yaptığını kaydeder. Ücretli planlarda akış kayıtları ve bir soruşturma zaman çizelgesi, içeriği değil hacmi ve hedefi gösteren kanıt ekler. HIPAA'ya özgü bir rapor üretilmez. |
| Acil durum planlaması | `rdc repo push` ve `rdc repo pull` ile şifreli çok hedefli yedekleme ve kurtarma için fork'lar. |
| Tesis ve cihaz güvenliği | Makineleri müşteri denetler. Bağlı olmayan bir depo, kimlik bilgileri olmadan okunamayan şifreli bir birimdir. |

## İş Ortağı Sözleşmeleri

Rediacc yazılımı müşterinin altyapısında çalışır ve depo verileri Rediacc'ın sistemlerinden geçmez. BAA genellikle bir bulut veya colocation barındırıcısı gibi altyapı sağlayıcısıyla gerekir.

İsteğe bağlı yapılandırma deposu, istemcide şifrelenmiş yapılandırmaları, bunları çözemeyen Rediacc sunucuları üzerinden eşitler. Rediacc'ın hesap servisinin BAA gerektirip gerektirmediği, organizasyonun orada ne sakladığına bağlıdır. PHI'yi yapılandırma girdilerinden, depo adlarından ve etiketlerden uzak tutun ve durumu bir hukuk danışmanıyla doğrulayın.

## Geliştirme Kopyaları

Bir PHI deposunun fork'u PHI içerir. Rediaccfile `up()` kancaları, bir fork'tan sonra PHI'yi ve token'ları kaldırmak için organizasyonun kendi betiklerini çalıştırabilir. Rediacc veriyi kendisi kimliksizleştirmez; bu yüzden geliştiriciler kopyayı kullanmadan önce sonucu doğrulayın.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/en/docs/legal-overview)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Güvenlik Modeli](/en/docs/security-model)
