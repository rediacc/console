---
title: "Veri Bölgeleri"
description: "Hesap verilerinin nerede saklandığı, bölge başına nelerin garanti edildiği ve bölgesel veri ikametinin nasıl işlediği."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: tr
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Veri Bölgeleri

Bir hesap tek bir veri bölgesinde oluşturulur ve verisi o bölgenin depolamasında tutulur. Seçim kalıcıdır: bir hesap başka bir bölgeye taşınamaz ve hiçbir taşıma yolu yoktur. Bölge, bugün sunucuların nerede olduğuna değil, verinin yasal olarak nerede bulunması gerektiğine göre seçilmelidir.

## Bölgeler

| Bölge | Alan adı | Konum |
|---|---|---|
| Avrupa (EU) | `eu.rediacc.cloud` | Avrupa Birliği |
| Amerika Birleşik Devletleri (US) | `us.rediacc.cloud` | Kuzey Amerika'nın doğusu |
| Asya Pasifik | `asia.rediacc.cloud` | Asya Pasifik |

Konum bir Cloudflare bölgesidir, veri merkezi şehri değildir ve bir ABD şirketi olan Cloudflare bir şehir vaat etmez.

Ürün `rediacc.cloud` alan adlarında çalışır. Dokümantasyon ve tanıtım sitesi `www.rediacc.com` adresindedir; bölge seçicisi kayıt sırasında ziyaretçinin konumuna göre bir bölge önerir ve oturum açılırken kısa, iptal edilebilir bir geri sayımdan sonra hesabın bölgesine yönlendirir. Kendi kurulumu olan şirketler seçicideki "Enterprise customer?" seçeneğini kullanır. Bölgeyi bulmak için yalnızca e-postanın alan adı gönderilir ve adres yalnızca oturum açma sayfasını önceden doldurur.

## Bölgede kalanlar

- **Hesap verileri:** e-posta, ad, kuruluş, ekip üyelikleri, makine adları ve denetim günlüğü. Cloudflare'de okunabilir.
- **Faturalandırma ve abonelik kayıtları:** plan, etkinleştirmeler ve lisans düzenlemeleri.
- **Şifreli yapılandırma blobları:** istemcide şifrelenir, sunucu tarafından okunamaz.
- **Barındırılan yedekler:** yüklenmeden önce müşterinin tuttuğu anahtarlarla şifrelenir.
- **İşlemsel e-posta:** parola sıfırlamaları, magic link'ler ve bildirimler, bölgesel bir uç noktadan gönderilir. Asya Pasifik, EU uç noktasını kullanır.

## Küresel olanlar

- **CLI sürüm yapıtları:** küresel bir CDN üzerindeki herkese açık ikili dosyalar.
- **Tanıtım sitesi ve dokümantasyon:** dünya genelinde uç konumlardan sunulur.

## Bölge başına altyapı

| Bileşen | EU | US | Asya Pasifik |
|---|---|---|---|
| Veritabanı | Doğu Avrupa ipucu | Kuzey Amerika doğusu ipucu | Asya Pasifik ipucu |
| Yapılandırma, yedek ve denetim depolaması | EU yargı yetkisi (garantili) | Yargı yetkisi yok (elinden gelenin en iyisi) | Yargı yetkisi yok (elinden gelenin en iyisi) |
| E-posta | Frankfurt | Virginia | Frankfurt |

EU bölgesinde yapılandırmaların, yedeklerin ve denetim günlüğünün depolaması garantili bir yargı yetkisine bağlıdır ve Cloudflare bunu katı bir kısıtlama olarak uygular. Veritabanı yerleşimi ile US ve Asya Pasifik depolaması, elinden gelenin en iyisi olan konum ipuçları kullanır. Cloudflare bunların ipucu verilen bölgede çalışacağını garanti etmez.

Cloudflare ABD yasalarına tabi bir ABD şirketi olarak kalır. Hesabı olan her plan, hesap servisini kendi sunucusunda da çalıştırabilir: bkz. [Şirket İçi Kurulum](/tr/docs/on-premise).

Her bölgenin kendi veritabanı ve kendi depolaması vardır ve bölgeler arası sorgu yoktur. Üç veri akışı bölgeleri aşar. Asya Pasifik e-postaları AB uç noktasından çıkar. Tüm bölgelerin telemetrisi AB'deki tek bir uç noktaya gider. Bir kuruluş Rediacc AI hakkındaki metni kabul ettiyse sohbetleri Cloudflare'in dünya çapındaki ağı üzerinden Anthropic'e gider. Anthropic bunları Amerika Birleşik Devletleri, Avrupa, Asya ve Avustralya'da işleyebilir ve verileri Amerika Birleşik Devletleri'nde saklar. Ayrıntılar [Veri İşleme Sözleşmesi](/tr/data-processing-agreement)'ndedir.

## Yapılandırmanın şifrelenmesi

Yapılandırma blobları yüklenmeden önce istemcide şifrelenir; bu yüzden sunucu yalnızca şifreli veri tutar. Tek bir kuruluş anahtarı her yapılandırmayı şifreler ve her üye onu bir passkey veya kurtarma koduyla açar. Sunucu bu anahtarı asla tutmaz. Bkz. [Yapılandırma Depolama](/en/docs/config-storage).

## Uyumluluk incelemesi için

- Bir kullanıcı hesabı tam olarak bir bölgede bulunur.
- Her bölgenin kendi veritabanı ve depolama kovası vardır.
- Rediacc kuruluş anahtarını yalnızca mühürlü biçimde saklar ve onu açamaz. Barındırılan komut hizmeti, açtığı yapılandırma bölümlerinin anahtarlarını alır ([hangi bölümler ve ne kadar süreyle](/tr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## İlgili sayfalar

- [GDPR Uyumluluğu](/en/docs/legal-gdpr)
- [Veri Egemenliği](/en/docs/legal-data-sovereignty)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Hesap Yönetimi](/en/docs/account-management)
