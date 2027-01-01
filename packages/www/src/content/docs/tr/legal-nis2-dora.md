---
title: "NIS2 ve DORA"
description: "Rediacc'ın AB NIS2 siber güvenlik direktifini ve DORA dijital operasyonel dayanıklılık gereksinimlerini nasıl ele aldığı."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: tr
sourceHash: "8703b08bc5497725"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

NIS2 ve DORA, kritik sektörler ve AB finans sektörü için siber güvenlik ve operasyonel dayanıklılık gereksinimleri belirler. Rediacc teknik kontroller ve olay kanıtı sağlar. Temel kuruluş olarak sınıflandırma, risk değerlendirmeleri ve bildirimler kuruluşta kalır.

## NIS2

[Directive (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj), "temel" ve "önemli" kuruluşları kapsar.

| Gereksinim | Rediacc yeteneği |
|-------------|--------------------|
| Risk yönetimi (Madde 21) | Depo başına durağan şifreleme, depo başına yalıtım, yalnızca SSH ile makine erişimi, denetim günlüğü. |
| Olay yönetimi (Madde 21(2)(b)) | Depo başına ağ akışı kayıtları ve bunlarla bir soruşturma zaman çizelgesi ücretli planlar için planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. Akış kayıtları içeriği değil, hacmi ve hedefi gösterir. |
| İş sürekliliği (Madde 21(2)(c)) | Şifreli yedek hedeflerine `rdc repo push` ve `rdc repo pull`, geri alma için fork'lar. |
| Tedarik zinciri (Madde 21(2)(d)) | Depo verileri, barındırılan yedekler ile [barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin okudukları dışında müşterinin makinelerinde kalır. Barındırılan yedekler bir ABD şirketi olan Cloudflare'de şifreli olarak saklanır. Müşteri kendisi çalıştırmadığı sürece Rediacc'in hesap servisi bir tedarikçi olarak kalır. Rediacc AI ile Anthropic, zincirdeki bir başka tedarikçidir. |
| Ağ güvenliği (Madde 21(2)(e)) | Depo başına bir Docker daemon'u ve ağ. |
| Şifreleme (Madde 21(2)(h)) | Her depo kendi anahtarıyla durağan halde şifrelenir. Yapılandırma deposu istemcide şifrelenir. |
| Erişim denetimi (Madde 21(2)(i)) | SSH anahtarları, IP bağlamalı kapsamlı API token'ları, isteğe bağlı iki aşamalı doğrulama. |
| Olay bildirimi (Madde 23) | Bir olay bildirmek 24 saatlik ve 72 saatlik sayaçları başlatır. Nihai rapor için bir aylık süre yetkili makama yapılan bildirimden itibaren işler. |

### Olay bildirimi

Declare incident, farkına varma anını kaydeder ve ondan üç sayaç işletir: erken uyarı için 24 saat, bildirim için 72 saat ve nihai rapor için bildirimden bir takvim ayı sonrası. Her aşama için PDF, JSON ve STIX 2.1 biçiminde imzalı bir rapor, Direktif'e bir alan eşlemesiyle birlikte planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı.

Bir olayın önemli olup olmadığı ve CSIRT'e veya yetkili makama ne gönderileceği müşterinin kararı ve bildirimidir. Bkz. [Olay Müdahalesi](/tr/docs/incident-response) ve [Olay Raporları](/tr/docs/incident-reports).

## DORA

[Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj), bankaları, sigortacıları, yatırım kuruluşlarını ve kripto varlık sağlayıcılarını kapsar.

| Gereksinim | Rediacc yeteneği |
|-------------|--------------------|
| BİT risk yönetimi (Madde 6) | Teknik kontrol katmanı olarak şifreleme, yalıtım, denetim günlüğü ve yedekleme. |
| Koruma (Madde 9) | Depo başına durağan şifreleme, depo başına yalıtım, yalnızca SSH erişimi. |
| Algılama (Madde 10) | Olağandışı trafik için anomali algılayıcıları planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. Denetim günlüğü kullanıcı ve ekip başına incelemeyi destekler. |
| Müdahale ve kurtarma (Madde 11) | Geri alma ve kurtarma testi için fork'lar, ayrıca çok hedefli yedekleme. |
| Üçüncü taraf BİT riski (Madde 28-30) | Depo verileri, barındırılan yedekler ile barındırılan komut hizmetinin ve yapay zekâ sohbetinin okudukları dışında kurumun altyapısında kalır. Barındırılan yedekler bir ABD şirketi olan Cloudflare'de şifreli olarak saklanır. Rediacc hesap servisinin kullanımının yine de bir BİT servisi olarak kaydedilmesi gerekebilir. |
| Dayanıklılık testi (Madde 24-27) | Üretim yerine bir fork üzerinde test edin. |

### Bir fork üzerinde test

1. Üretim deposunu `rdc repo fork` ile fork'layın.
2. Testleri fork üzerinde çalıştırın.
3. Fork'u `rdc repo delete name:tag` ile silin.

Fork, üretim verisini tutan aynı makinedeki bir kopyadır; bu yüzden erişim denetimleri ve her türlü temizleme, üretimde olduğu gibi ona da uygulanır.

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
- [Güvenlik Olayı Müdahalesi](/tr/docs/security-incident-response)
