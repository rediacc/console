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
sourceHash: "3c3607151debb636"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

- **Hesap verileri:** e-posta, ad, organizasyon, ekip üyelikleri, makine adları ve denetim günlüğü. Cloudflare'de okunabilir.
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

Her bölgenin kendi veritabanı ve kendi depolaması vardır ve bölgeler arası sorgu yoktur. İki veri akışı bölgeleri aşar: Asya Pasifik e-postaları AB uç noktasından çıkar ve tüm bölgelerin telemetrisi AB'deki tek bir uç noktaya gider.

## Yapılandırmanın şifrelenmesi

Yapılandırma blobları yüklenmeden önce istemcide şifrelenir; bu yüzden sunucu yalnızca şifreli veri tutar. Tek bir organizasyon anahtarı her yapılandırmayı şifreler ve her üye onu bir passkey veya kurtarma koduyla açar. Sunucu bu anahtarı asla tutmaz. Bkz. [Yapılandırma Depolama](/en/docs/config-storage).

## Uyumluluk incelemesi için

- Bir kullanıcı hesabı tam olarak bir bölgede bulunur.
- Her bölgenin kendi veritabanı ve depolama kovası vardır.
- Yapılandırma için şifreleme anahtarları istemci cihazdan asla çıkmaz.

## İlgili sayfalar

- [GDPR Uyumluluğu](/en/docs/legal-gdpr)
- [Veri Egemenliği](/en/docs/legal-data-sovereignty)
- [Yapılandırma Depolama](/en/docs/config-storage)
- [Hesap Yönetimi](/en/docs/account-management)
