---
title: "GDPR Uyumluluğu"
description: "Rediacc'ın kendi sunucunuzda barındırılan mimarisinin veri koruma ve gizlilik için GDPR gereksinimleriyle nasıl eşleştiği."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: tr
sourceHash: "85ffe488263b846f"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Genel Veri Koruma Tüzüğü (GDPR), AB'deki kişilerin kişisel verilerinin nasıl toplanacağını, işleneceğini ve saklanacağını düzenler. Tam metin: [Regulation (EU) 2016/679](https://gdpr-info.eu/).

Rediacc kendi sunucunuzda barındırılır; bu yüzden depo verileri müşterinin makinelerinde kalır ve neyi tuttuğuna müşteri karar verir. Bu sayfa ilgili maddeleri ürün davranışıyla eşleştirir. Yasal sorumluluk veri sorumlusunda kalır.

## Madde Eşlemesi

| Madde | Gereksinim | Rediacc yeteneği |
|---------|-------------|--------------------|
| [Madde 5](https://gdpr-info.eu/art-5-gdpr/), ilkeler | Veri minimizasyonu, bütünlük, gizlilik | Fork'lar ağ aktarımı olmadan aynı makinede yapılır. Her depo durağan halde kendi anahtarıyla şifrelenir. |
| [Madde 17](https://gdpr-info.eu/art-17-gdpr/), silme | Talep üzerine kişisel verileri silme | `rdc repo delete` bir uygulamayı durdurur ve makinesi diski en az 7 gün sonra, bir kişi `--now` eklerse hemen kaldırır. Aşağıdaki Silme bölümüne bakın. |
| [Madde 25](https://gdpr-info.eu/art-25-gdpr/), tasarımdan itibaren | Varsayılan olarak gizlilik | Şifreleme her zaman açıktır. Depolar birbirinden yalıtılmıştır. Yapılandırma deposu istemcide şifrelenir. |
| [Madde 28](https://gdpr-info.eu/art-28-gdpr/), veri işleyen | Üçüncü taraf işleme | Fork'lar ve klonlar müşterinin makinelerinde kalır. Yedekler müşterinin seçtiği hedeflere gider; Rediacc'in barındırılan deposu bir ABD şirketi olan Cloudflare'de çalışır ve yedekleri şifreli olarak alır. Barındırılan komut hizmetinin ve yapay zekâ sohbetinin okudukları için veri işleyen Rediacc'tır. |
| [Madde 30](https://gdpr-info.eu/art-30-gdpr/), kayıtlar | İşleme kayıtları | Denetim günlüğü kimlik doğrulamayı, API token'larını, yapılandırma deposu işlemlerini, lisanslamayı ve makine işlemlerini kapsar; portal etkinlik sayfasından JSON dışa aktarımı vardır. |
| [Madde 32](https://gdpr-info.eu/art-32-gdpr/), güvenlik | Uygun teknik önlemler | Durağan şifreleme, depo başına yalıtım, yalnızca SSH ile makine erişimi, kapsamlı API token'ları ve isteğe bağlı iki aşamalı doğrulama. |
| [Madde 33](https://gdpr-info.eu/art-33-gdpr/), ihlal bildirimi | 72 saatlik bildirim | Olay sayaçları farkına varmadan itibaren 72 saati sayar ve aşamalı raporlar alanlarını Madde 33(3) ile eşler. |

## Silme

Bir talep genellikle tek bir kişiyle ilgilidir. O kişinin kayıtlarını uygulamanın kendisinde silin. Daha önce alınmış kopyalar bu kayıtları hâlâ içerir: fork'lar, yedekler ve aşağıda sıralanan diskler.

`rdc repo delete` bir uygulamayı durdurur ve makinesi, bir hata geri alınabilsin diye şifreli birimi en az 7 gün saklar. Bir uygulamayı bu bekleme olmadan silmek için bir kişi terminalde `rdc repo delete <repo>@<machine> --now` komutunu çalıştırır. Aynı komut, zaten silinmiş bir uygulamanın beklemesini de sona erdirir. Bir fork'un birimi hemen kaldırılır.

Şunlar, ele alınmazsa birimden sonra da kalır:

- **Bulut yedekleri**, silmeyi bir kişi onayladıysa, silme işleminden bir süre sonra sona erer. Bu onay olmadan yapılan bir silmeden sonra, örneğin bir betik veya yapay zekâ sildiğinde, bir kişi onları `rdc backup purge` ile silene kadar kalırlar. Daha erken silinmeleri için bir kişi `--now --purge-backups` ekler: silme, hesapta ayarlı [silme gecikmesi](/tr/docs/backup-restore-retention#delayed-destruction) sona erdiğinde, varsayılan olarak 7 gün sonra başlar. Gecikme 0 ise hemen başlar.
- **Yapılandırma girdileri.** Silinmiş bir uygulamanın veya fork'un yapılandırma girdisi, yedeklerini açan disk anahtarıyla birlikte, örneğin `rdc repo admin archive purge <name>` ile temizlenene kadar kalır. `--now` sonrasında komut, anahtarın da nasıl silineceğini gösterir.
- **Taşımadan sonra kalan eski diskler.** `rdc repo migrate`, eski diski eski makinede en az 7 gün, `--keep-source` ile ise bir kişi silene kadar bırakır. `rdc repo deleted list`, saklanan her diski en erken kaldırılma zamanıyla birlikte gösterir.
- **Kenara ayrılan kopyalar.** Bir push veya pull işleminin [kenara ayırdığı](/tr/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) bir kopya, bir kişi silene kadar kalır.

Diğer makinelerdeki kopyalar, diğer hedeflerdeki yedekler ve dışa aktarımlar müşterinin kaldıracağı şeyler olarak kalır.

## İhlal Bildirimi

Ücretli planlarda Olay Müdahalesi, bir olay bildirildiğinde 24 saatlik ve 72 saatlik sayaçları başlatır. Nihai rapor için bir aylık süre yetkili makama yapılan bildirimden itibaren işler. Seçilen depolar için ağ akışı kayıtları planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. Bu kayıtlar içeriği değil, hacmi ve hedefi gösterir. Bir ihlalin bildirilebilir olup olmadığı ve ne sunulacağı veri sorumlusunun kararında kalır. Bkz. [Olay Raporları](/tr/docs/incident-reports).

## Üretim Dışı Kopyalar

Bir üretim fork'u üretim verisini taşır. Rediaccfile `up()` kancası, bir fork'tan sonra veritabanlarından kişisel verileri ve oturumlardan token'ları kaldırmak gibi temizleme betikleri çalıştırabilir; böylece geliştirme kopyaları kimlik olmadan yapıyı tutar. Rediacc bu tür betikleri otomatik çalıştırmaz; bunlar müşterinin kendi betikleridir.

## Veri Sorumlusu ve Veri İşleyen

Depo verileri için müşteri hem veri sorumlusu hem veri işleyendir. [Barındırılan komut hizmetinin](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) ve yapay zekâ sohbetinin depolardan okudukları için veri işleyen Rediacc'tır. Kuruluş Rediacc AI hakkındaki metni kabul ettiyse sohbeti Rediacc'ın alt işleyeni olarak Anthropic Ireland, Limited yanıtlar ve Cloudflare, Inc. onu iletir. Rediacc, üye e-postaları, lisanslama kayıtları ve denetim olayları gibi hesap verilerini işleyen hesap servisini işletir ve müşterinin tuttuğu anahtarlarla şifrelenmiş yapılandırmaları ve barındırılan yedekleri tutar. Müşteri kendi sunucusunda çalıştırmadığı sürece servis, bir ABD şirketi olan Cloudflare'de çalışır. Bölge seçimi kalıcıdır: bkz. [Veri Bölgeleri](/tr/docs/data-regions).

## İlgili sayfalar

- [Uyumluluğa genel bakış](/tr/docs/legal-overview)
- [Veri Egemenliği](/tr/docs/legal-data-sovereignty)
- [Yapılandırma Depolama](/tr/docs/config-storage)
