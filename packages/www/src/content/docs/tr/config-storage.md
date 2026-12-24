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
sourceHash: "daf20c1e0a4bccaf"
sourceCommit: "47659c6c80c69b7d26dbb7e2e50c4ee974a79f8a"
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
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Dangerously allow açıkken de sorar; Dangerously allow, bir yapay zekanın önerdiği komutları kapsamaz.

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

## Diğer üyelerin değişiklikleri

Başka bir üye push yaptığında portal yeni sürümü beş dakika içinde, odağa gelince ise hemen öğrenir ve her okuyucu sürümü kimin yazdığını görür.

- **Toast.** Kilidi açık bir portal yeni sürümü kendiliğinden yükler ve `v43 by <name>, 2 min ago: machines/x changed` gibi bir toast gösterir; toast'ta ilk iki değişen yol ve kalanların sayısı yer alır.
- **Kilitli.** Kilitli bir portal hiçbir şey yüklemez ve sürüm başına bir kez `Config changed (v43 by <name>). Unlock to load.` gösterir.
- **Düzenleyicide birleştirme.** Yapılandırma düzenleyicisi kaydedilmemiş değişikliklerin üzerine asla yazmaz. Daha yeni bir sürüm olduğunu belirten bir banner gösterir ve kaydederken birleştirir: farklı alanlardaki düzenlemeler birleşir, iki tarafta da değişen alan ise listelenir; böylece her satır kendi düzenlemesini koruyabilir ya da diğer sürümü alabilir. Her satır seçilene ve sonuç şema denetiminden geçene kadar kaydetme devre dışı kalır.
- **CLI.** `rdc vault status`, önbellekteki sürümü ve sunucunun sürümünü, kimin ne zaman yazdığıyla birlikte gösterir. Çevrimdışıyken `serverVersion: unknown` yazdırır. Üç denemeden sonra hâlâ çakışan bir push, sunucu sürümünü ve yazarı belirtir ve `rdc vault refresh` komutuna yönlendirir.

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
