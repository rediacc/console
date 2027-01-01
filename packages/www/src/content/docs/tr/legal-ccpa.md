---
title: "CCPA Uyumluluğu"
description: "Rediacc'ın kendi sunucunuzda barındırma modeli, tüketici verilerinin korunmasına yönelik Kaliforniya Tüketici Gizlilik Yasası gereksinimlerini nasıl karşılar."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: tr
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Kaliforniya Tüketici Gizlilik Yasası (CCPA), Kaliforniya'daki tüketicilere kişisel bilgileri üzerinde haklar tanıyan bir eyalet yasasıdır. Bu haklar arasında hangi verilerin toplandığını bilme hakkı, silme hakkı ve satışını reddetme hakkı yer alır.

Referans: [Kaliforniya Başsavcısı, CCPA](https://oag.ca.gov/privacy/ccpa)

## Tüketici Hakları Eşlemesi

CCPA, kişisel bilgilerle ilgili tüketici haklarına odaklanır. Rediacc, sizin altyapınızda dağıtılan, kendi sunucunuzda barındırılan bir araçtır; tüketici verilerini toplayan veya satan üçüncü taraf bir hizmet değildir. Aşağıdaki tablo, Rediacc'ın kuruluşunuzun CCPA uyumluluğunu nasıl desteklediğini gösterir.

| CCPA Hakkı | Gereksinim | Rediacc Yeteneği |
|-----------|-----------|-----------------|
| Bilme hakkı (1798.100) | Toplanan verilerin kategorilerini ve amaçlarını açıklama | Denetim günlükleri tüm veri işlemlerini takip eder. Kendi sunucunuzda barındırma: kuruluşunuz her depodaki verilerin tam görünürlüğünü korur. |
| Silme hakkı (1798.105) | Talep üzerine tüketicinin kişisel bilgilerini silme | `rdc repo delete` bir uygulamayı durdurur ve şifreli birimini en az 7 gün sonra kaldırır. Bu bekleme olmadan silmek için bir kişi terminalde `--now` ekler. Silinen bir fork hemen kaldırılır. [Silme](/tr/docs/legal-gdpr#erasure) bölümü, ele alınana kadar kalan kopyaları belirtir. |
| Reddetme hakkı (1798.120) | Kişisel bilgileri satmama veya paylaşmama | Depo verileri sunucularınızda kalır. Rediacc bunları yalnızca barındırdığı yedek depolamayı kullanırsanız şifreli yedekler olarak ve barındırılan komut hizmetini ve yapay zekâ sohbetini kullanırsanız bunların okudukları olarak alır. Rediacc kişisel bilgileri satmaz. Yapılandırma deposu istemcide şifrelenir, bu nedenle sunucusu onu okuyamaz. |
| Veri güvenliği (1798.150) | Makul güvenlik önlemlerini uygulama | Depo başına bekleme sırasında AES-256 şifreleme, ağ izolasyonu, yalnızca SSH erişimi, izole Docker daemon'ları, denetim günlüğü. Yapılandırma deposu istemcide şifrelenir. |

## Hizmet Sağlayıcı Durumu

Rediacc'ın depolarınızdaki tüketici verilerine, [barındırılan komut hizmetini](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetini kullandığınızda bunların okudukları dışında erişimi yoktur. BT ekibiniz Rediacc'ı kendi altyapınızda işletir. Rediacc şirketi ise [Gizlilik Politikası](/tr/privacy-policy)'nda belirtildiği gibi hesap verilerini, lisans verilerini ve telemetriyi, barındırdığı depolamayı kullanırsanız şifreli yapılandırmaları ve yedekleri alır. Sonuçları:

- Barındırılan komut hizmeti ve yapay zekâ sohbeti olmadan Rediacc, müşterinin makinelerindeki depo verilerini işlemez
- Yapılandırma ve yedek depolama, barındırılan komut hizmeti ve yapay zekâ sohbeti gibi barındırılan hizmetler için [Veri İşleme Sözleşmesi](/tr/data-processing-agreement) geçerlidir
- CCPA yükümlülükleriniz kuruluşunuz ile tüketicileriniz arasındadır

## Veri Envanteri

Her Rediacc deposu, benzersiz bir GUID'e sahip ayrı, şifrelenmiş bir veri birimidir. Hangi verilerin nerede olduğunu tam olarak envantere alabilirsiniz:

- `rdc machine status <machine> --repositories` bir makinedeki tüm depoları boyut ve bağlama durumu ile listeler
- Her depo dosya sistemi, ağ ve konteyner düzeyinde izole edilmiştir
- Fork ilişkileri takip edilir, böylece bir veri setinin tüm kopyalarını tanımlayabilirsiniz

CCPA veri haritalama gerektirir. Rediacc'ın depo modeli bunu sağlar: veri seti başına bir GUID, makine başına numaralandırılabilir, fork soy ağacı takip edilir.
