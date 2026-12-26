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
sourceHash: "25d5c42c279aecac"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

Health Insurance Portability and Accountability Act (HIPAA), kapsanan kuruluşların ve iş ortaklarının elindeki korunan sağlık bilgilerinin (PHI) güvence altına alınması için ABD standartlarını belirler. Tam metin: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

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
| Güvenlik olayları | Denetim günlüğü, kapsadığı işlemler için kimin ne yaptığını kaydeder. Ücretli planlar için akış kayıtları, içeriği değil hacmi ve hedefi gösterir; bunlar planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. HIPAA'ya özgü bir rapor üretilmez. |
| Acil durum planlaması | `rdc repo push` ve `rdc repo pull` ile şifreli çok hedefli yedekleme ve kurtarma için fork'lar. |
| Tesis ve cihaz güvenliği | Makineleri müşteri denetler. Bağlı olmayan bir depo, kimlik bilgileri olmadan okunamayan şifreli bir birimdir. |

## İş Ortağı Sözleşmeleri

Rediacc yazılımı müşterinin altyapısında çalışır. Depo verileri, müşterinin anahtarlarını elinde tuttuğu şifreli barındırılan yedekler ile müşteri bunları kullandığında [barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin okudukları dışında Rediacc'ın sistemlerinden geçmez. Rediacc'ın kendisi BAA sunmaz. Rediacc AI sağlık verileriyle kullanılamaz. BAA genellikle bir bulut veya colocation barındırıcısı gibi altyapı sağlayıcısıyla gerekir.

İsteğe bağlı yapılandırma deposu, istemcide şifrelenmiş yapılandırmaları, bunları çözemeyen Rediacc hesap sunucusu üzerinden eşitler. Rediacc'ın hesap servisinin BAA gerektirip gerektirmediği, kuruluşun orada ne sakladığına bağlıdır. PHI'yi yapılandırma girdilerinden, depo adlarından ve etiketlerden uzak tutun ve durumu bir hukuk danışmanıyla doğrulayın.

## Geliştirme Kopyaları

Bir PHI deposunun fork'u PHI içerir. Rediaccfile `up()` kancaları, bir fork'tan sonra PHI'yi ve token'ları kaldırmak için kuruluşun kendi betiklerini çalıştırabilir. Rediacc veriyi kendisi kimliksizleştirmez; bu yüzden geliştiriciler kopyayı kullanmadan önce sonucu doğrulayın.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Yapılandırma Depolama](/tr/docs/config-storage)
- [Güvenlik Modeli](/tr/docs/security-model)
