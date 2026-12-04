---
title: Yapılandırma Depolama
description: Cihazlar ve ekip üyeleri arasında şifreli CLI yapılandırma eşitlemesi; kilit açma anahtarları, onaylar ve ekip başına yapılandırmalarla
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: tr
sourceHash: "b25a41b83ae7f548"
sourceCommit: "39633e99d253bd098e6af580904f59bdbc64111c"
---

# Yapılandırma Depolama

Yapılandırma depolama, bir organizasyonun CLI yapılandırmalarını cihazlar ve ekip üyeleri arasında eşitler. Yapılandırmalar yüklenmeden önce cihazda şifrelenir; bu yüzden sunucu yalnızca şifreli veri saklar ve bir yapılandırmayı açan hiçbir anahtarı tutmaz. [Güvenlik](/en/docs/config-storage-security) sayfası bunun neye karşı koruduğunu ve neye karşı korumadığını belirtir.

## Nasıl çalışır

- **Organizasyon anahtarı.** Tek bir anahtar her ekibin yapılandırmalarını şifreler. Her üye mühürlü bir kopya tutar.
- **Kilit açma anahtarları.** Bir PRF passkey'i veya kurtarma kodu. Herhangi biri yapılandırmayı açar.
- **Onay anahtarları.** Herhangi bir passkey. Tehlikeli komutları imzalar ve yapılandırmayı asla açmaz.

Kilit açma cihaz başınadır. Bir kilit açmadan sonra günlük CLI çalışması için passkey dokunuşu gerekmez.

## Kurulum

Ön koşullar: hesapta iki aşamalı doğrulama, PRF destekli bir passkey sağlayıcısı (veya QR üzerinden bir telefon) ve Chrome 133+, Edge 133+, Firefox 130+ ya da Safari 17+.

1. Portal kenar çubuğunda **Config Storage**'ı açın ve **Set Up Config Storage**'a tıklayın.
2. Bir kilit açma anahtarı kaydedin ve **Create config store**'a tıklayın.
3. **Kurtarma kitini** kaydedin. Kurulum onsuz tamamlanmaz.
4. İkinci bir kilit açma anahtarı ekleyin; böylece bir cihazın kaybı kilitlenme olmaz.
5. CLI'ı bağlayın:

```bash
rdc vault enable
```

Komut bir bağlantı ve bir eşleştirme kodu yazdırır. Bağlantıyı aynı hesapla oturum açılmış bir tarayıcıda açın, kodu onaylayın ve kilidi açın. Ayrıntılar [Kayıt ve eşitleme](/en/docs/config-storage-sync) sayfasındadır.

## Kilit açma anahtarları ve onay anahtarları

Varsayılan olarak bir passkey, kilit açabildiğinde iki işi de yapar. Bir üye veya tüm organizasyon ayrı bir onay anahtarı zorunlu kılabilir. Passkey uyumluluğu ve kurtarma kiti [Anahtarlar ve kurtarma](/en/docs/config-storage-keys) sayfasındadır.

## Onaylar

Tehlikeli bir komut, bir makinedeki veya depodaki veriyi değiştirir ya da siler.

- **Güvenli mod (varsayılan).** Her tehlikeli komut, onay anahtarına bir dokunuş ister; bu yalnızca o komut için bir kez geçerlidir.
- **Dangerously allow.** Varsayılan olarak kapalıdır. Bir sahip veya yönetici onu organizasyon için etkinleştirir, ardından bir üye 15 dakika ile 8 saat arasında açar. Bitene kadar bir başlık gösterilir.
- **Her zaman sorar.** Grand depolar, tüm depo silmeleri ve bir yapay zekanın önerdiği her komut, her modda sorar.

## Ekip başına yapılandırmalar

Bir organizasyon ayarı, bir ekibin kaç yapılandırma tutabileceğine karar verir. Bir sahip veya yönetici, kimliğini doğruladıktan sonra bunu Yapılandırma Depolama sayfasında değiştirir.

| Ayar | Davranış |
|---|---|
| **One** (varsayılan) | Her ekip tek bir yapılandırma tutar. |
| **Several** | Bir ekip birden fazla yapılandırma tutabilir. |

- Bir ekip için zaten birden fazla yapılandırma tutan organizasyonlar **Several** ile başlar. Herhangi bir ekip birden fazla yapılandırma tutarken **One**'a dönmek reddedilir.
- Bir ekibin ilk yapılandırması onun **varsayılanıdır** ve konsol onu açar. Varsayılanı silmek, ekibin kalan en eski yapılandırmasını yükseltir.
- **One** altında, zaten bir yapılandırması olan bir ekipte `rdc vault enable` ona bağlanmayı önerir. Terminal yoksa yapılandırma kimliğini belirten bir hatayla çıkar. Bağlanmak için `--config-id <id>` ile yeniden çalıştırın.

## Yapılandırmaları adlandırma

Bir yapılandırma, örneğin `prod-eu` gibi bir ad taşıyabilir. Ad, yüklenmeden önce tarayıcıda veya CLI'da şifrelenir; sunucu yalnızca şifreli metni saklar ve adı hiçbir zaman okumaz. Adlar bir ekip içinde benzersizdir, büyük küçük harf ve fazla boşluklar gözetilmeden karşılaştırılır ve 1 ile 64 karakter arasındadır. Adı olmayan bir yapılandırma kısa kimliğini gösterir.

```bash
rdc vault enable --name prod-eu
```

- **Var olan ad.** CLI, ekipte bu ada sahip yapılandırmaya sormadan bağlanır.
- **Yeni ad.** CLI, bu adla bir yapılandırma oluşturur.
- **Alınmış ad.** Komut çıkar ve var olan yapılandırmanın kimliğini belirtir. Başka bir ad seçin ya da bağlanmak için `--config-id <id>` verin.
- **Varsayılan.** `--name` verilmezse yerel yapılandırmanın adı kullanılır.

Portalda **Name it**, adı olmayan bir yapılandırmaya ad verir ve yeniden adlandırma onu değiştirir. Anahtar değişikliği her adı yeniden şifreler.

## Ekip yalıtımı

Bir organizasyon sahibi, her ekibe kendi yapılandırma deposunu ve anahtarını verebilir. Sahip bir passkey ile onaylar, ardından tarayıcı her ekibin yapılandırmalarının kaydedilmiş tüm sürümlerini o ekibin yeni anahtarına taşırken sayfayı açık tutar. Sonunda bir kez gösterilen kurtarma kiti, her yeni depoyu açar. Değişiklikten önce organizasyon anahtarına sahip olan kişi onu elinde tutar; bu yüzden zaten ele geçirdikleri okunabilir kalır. Yalıtım, sonradan yazılanları korur.

## Henüz mevcut değil

Portaldan farklı bir varsayılan yapılandırma seçmek henüz mevcut değildir. Ekip yalıtımı açılana kadar tüm ekiplerin yapılandırmaları tek bir organizasyon anahtarını paylaşır ve ekip kapsamı kriptografik yalıtım değil, sunucu tarafı erişim denetimidir.

## İlgili sayfalar

- [Anahtarlar ve kurtarma](/en/docs/config-storage-keys), passkey'ler, kurtarma kiti, üyeler ve anahtar değişikliği
- [Kayıt ve eşitleme](/en/docs/config-storage-sync), başsız kayıt, çevrimdışı okumalar, sürümler
- [Güvenlik](/en/docs/config-storage-security), koruma, sınırlar ve sorun giderme
- [Güvenlik Modeli](/en/docs/security-model), kimin neyi görebileceği
- [Web Konsolu](/en/docs/web-console), tarayıcıda kilit açma
