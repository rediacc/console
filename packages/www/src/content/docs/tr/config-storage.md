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
sourceHash: "3e4b39aca00657ee"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Yapılandırma Depolama

Yapılandırma depolama, bir kuruluşun CLI yapılandırmalarını cihazlar ve ekip üyeleri arasında eşitler. Yapılandırmalar yüklenmeden önce cihazda şifrelenir; bu yüzden sunucu yalnızca şifreli veri saklar ve bir yapılandırmayı açan hiçbir anahtarı tutmaz. [Güvenlik](/tr/docs/config-storage-security) sayfası bunun neye karşı koruduğunu ve neye karşı korumadığını belirtir.

## Nasıl çalışır

- **Kuruluş anahtarı.** [Ekip yalıtımı](#team-isolation) açık olmadıkça tek bir anahtar her ekibin yapılandırmalarını şifreler. Her üye mühürlenmiş bir kopya tutar.
- **Kilit açma yolları.** Kasayı açan bir passkey olan kilit açma anahtarı veya kurtarma kodu. Yapılandırmayı açmak için ikisinden biri yeterlidir.
- **Onay anahtarları.** Herhangi bir passkey. Tehlikeli komutları imzalar ve yapılandırmayı asla açmaz.

Kilit açma cihaz başınadır. Bir kilit açmadan sonra günlük CLI çalışması için passkey dokunuşu gerekmez.

## Kurulum

Ön koşullar: hesapta iki aşamalı doğrulama, PRF destekli bir passkey sağlayıcısı (veya QR üzerinden bir telefon) ve Chrome 133+, Edge 133+, Firefox 130+ ya da Safari 17+.

1. Portal ayarlarında **Kasa** sayfasını açın ve **Kasayı kur** düğmesine tıklayın.
2. Bir kilit açma anahtarı kaydedin ve **Yapılandırma deposu oluştur** öğesine tıklayın.
3. **Kurtarma kitini** kaydedin. Kurulum onsuz tamamlanmaz.
4. Başka bir cihaza ayrı bir onay anahtarı ekleyin; böylece bir cihaz kaybolsa da onaylar çalışmaya devam eder.
5. CLI'ı bağlayın:

```bash
rdc vault enable
```

Komut bir bağlantı ve bir eşleştirme kodu yazdırır. Bağlantıyı aynı hesapla oturum açılmış bir tarayıcıda açın, kodu onaylayın ve kilidi açın. Ayrıntılar [Kayıt ve eşitleme](/tr/docs/config-storage-sync) sayfasındadır.

## Kilit açma anahtarları ve onay anahtarları

Varsayılan olarak bir passkey, kilit açabildiğinde iki işi de yapar. Bir üye veya tüm kuruluş ayrı bir onay anahtarı zorunlu kılabilir. Passkey uyumluluğu ve kurtarma kiti [Anahtarlar ve kurtarma](/tr/docs/config-storage-keys) sayfasındadır.

## Onaylar

Tehlikeli bir komut, bir makinedeki veya depodaki veriyi değiştirir ya da siler.

- **Güvenli mod (varsayılan).** Her tehlikeli komut, onay anahtarına bir dokunuş ister; bu yalnızca o komut için bir kez geçerlidir.
- **Riskli izin.** Varsayılan olarak kapalıdır. Bir sahip veya yönetici onu kuruluş için etkinleştirir, ardından bir üye 15 dakika ile 8 saat arasında açar. Bitene kadar bir başlık gösterilir.
- **Kapsam dışı.** Grand depolar ve tüm depo silmeleri, Riskli izin açıkken de sorar; Riskli izin, bir yapay zekânın önerdiği komutları kapsamaz. Yapay zekâ bazı adımlardan önce size sorar, diğer adımlar ise soru sorulmadan çalışabilir.

## Ekip başına yapılandırmalar

Bir kuruluş ayarı, bir ekibin kaç yapılandırma tutabileceğine karar verir. Bir sahip veya yönetici, kimliğini doğruladıktan sonra bunu Kasa sayfasında değiştirir.

| Ayar | Davranış |
|---|---|
| **Tek** (varsayılan) | Her ekip tek bir yapılandırma tutar. |
| **Birden çok** | Bir ekip birden fazla yapılandırma tutabilir. |

- Bir ekip için zaten birden fazla yapılandırma tutan kuruluşlar **Birden çok** ile başlar. Herhangi bir ekip birden fazla yapılandırma tutarken **Tek** öğesine dönmek reddedilir.
- Bir ekibin ilk yapılandırması onun **varsayılanıdır** ve konsol onu açar. Varsayılanı silmek, ekibin kalan en eski yapılandırmasını yükseltir.
- **Tek** altında, zaten bir yapılandırması olan bir ekipte `rdc vault enable` ona bağlanmayı önerir. Terminal yoksa yapılandırma kimliğini belirten bir hatayla çıkar. Bağlanmak için `--config-id <id>` ile yeniden çalıştırın.

## Yapılandırmaları adlandırma

Bir yapılandırma, örneğin `prod-eu` gibi bir ad taşıyabilir. Ad, yüklenmeden önce tarayıcıda veya CLI'da şifrelenir; sunucu yalnızca şifreli metni saklar ve adı hiçbir zaman okumaz. Adlar bir ekip içinde benzersizdir, büyük küçük harf ve fazla boşluklar gözetilmeden karşılaştırılır ve 1 ile 64 karakter arasındadır. Adı olmayan bir yapılandırma kısa kimliğini gösterir.

```bash
rdc vault enable --name prod-eu
```

- **Var olan ad.** CLI, ekipte bu ada sahip yapılandırmaya sormadan bağlanır.
- **Yeni ad.** CLI, bu adla bir yapılandırma oluşturur.
- **Alınmış ad.** Komut çıkar ve var olan yapılandırmanın kimliğini belirtir. Başka bir ad seçin ya da bağlanmak için `--config-id <id>` verin.
- **Varsayılan.** `--name` verilmezse yerel yapılandırmanın adı kullanılır.

Portalda **Ad ver**, adı olmayan bir yapılandırmaya ad verir ve yeniden adlandırma onu değiştirir. Anahtar değişikliği her adı yeniden şifreler.

## Diğer üyelerin değişiklikleri

Başka bir üye push yaptığında portal yeni sürümü beş dakika içinde, odağa gelince ise hemen öğrenir ve her okuyucu sürümü kimin yazdığını görür.

- **Toast.** Kilidi açık bir portal yeni sürümü kendiliğinden yükler ve `v43 by <name>, 2 min ago: machines/x changed` gibi bir toast gösterir; toast'ta ilk iki değişen yol ve kalanların sayısı yer alır. Kişinin başka bir bilgisayarda veya CLI ile kendi yaptığı bir değişiklik `v43 by you, outside this tab` olarak görünür. Ad bilinmiyorsa `a member of the organization` yazar.
- **Kilitli.** Kilitli bir portal hiçbir şey yüklemez ve sürüm başına bir kez `Config changed (v43 by <name>). Unlock to load.` gösterir; kişinin kendi yaptığı değişiklikte de aynı ifade kullanılır.
- **Düzenleyicide birleştirme.** Yapılandırma düzenleyicisi kaydedilmemiş değişikliklerin üzerine asla yazmaz. Daha yeni bir sürüm olduğunu belirten bir banner gösterir ve kaydederken birleştirir: farklı alanlardaki düzenlemeler birleşir, iki tarafta da değişen alan ise listelenir; böylece her satır kendi düzenlemesini koruyabilir ya da diğer sürümü alabilir. Her satır seçilene ve sonuç şema denetiminden geçene kadar kaydetme devre dışı kalır.
- **CLI.** `rdc vault status`, önbellekteki sürümü ve sunucunun sürümünü, kimin ne zaman yazdığıyla birlikte gösterir. Çevrimdışıyken `serverVersion: unknown` yazdırır. Üç denemeden sonra hâlâ çakışan bir push, sunucu sürümünü ve yazarı belirtir ve `rdc vault refresh` komutuna yönlendirir.

## Ekip yalıtımı

Varsayılan olarak her ekibin yapılandırmaları tek bir kuruluş anahtarını paylaşır ve hangi ekibi kimin okuyacağına sunucu karar verir. Ekip yalıtımı açıkken her ekibin kendi yapılandırma deposu ve kendi anahtarı vardır; bu nedenle bir ekibin üyesi başka bir ekibin yapılandırmalarına ait hiçbir anahtar tutmaz.

Bir kuruluşu ekip başına bir depoya taşımak bu sürümde kullanılamıyor. Daha önce geçiş yapmış bir kuruluş ekip depolarını korur ve geri dönebilir.

### Üyelerin gördükleri

- **Portal.** Bir sonraki kilit açmada üyenin ekiplerinin depoları açılır. Üye bir depoyu ilk kez açtığında portal, bir sahibin veya yöneticinin telefonda ya da yüz yüze sesli olarak okuduğu kasa kodunu ister.
- **CLI.** Değişiklikten sonraki ilk komut, yapılandırmanın taşındığını bildirir. Cihazın ekip deposuna zaten erişimi varsa komutu yeniden çalıştırmak yeterlidir. Aksi halde ileti, çalıştırılacak `rdc vault enable` komutunu gösterir.

### Kapatma

Bunu yalnızca bir sahip, portalda `/account/config-storage/isolation` adresinde **Ekip yalıtımını kapat** ile yapabilir. Tarayıcı kayıtlı tüm sürümleri kuruluş deposuna geri taşır ve ekip depolarını siler. Sahip, önce yalnızca bir ekip deposu olan her üyenin kodunu yazar. Ardından sayfa, bu üyelerin kuruluş deposunu açacağı bağlantıyı gösterir.

Taşıma bitene kadar ekip yapılandırmaları salt okunurdur. Sekme kapanırsa sayfa yeniden açılır: kalan ekiplerle devam eder.

### Neleri korumaz

- **Önceki kopyalar.** Değişiklikten önce kuruluş anahtarına sahip olan herkes, çevrimdışı bir önbellek veya yedek gibi değişiklikten önce alınmış kopyaları hâlâ açabilir. Yalıtım, sonradan yazılanları korur.
- **Kuruluş düzeyindeki yapılandırma.** Yalıtılmaz; bu nedenle bir ekibin görmemesi gereken bir gizli değer orada bulunmamalıdır.
- **Sahipler ve yöneticiler.** Her ekibin deposunu açabilirler.
- **Kötü niyetli bir sunucu.** Portal kodunu o sunar, bu nedenle tarayıcının çözdüğü verileri okuyabilir.

Değişiklikten sonra [kuruluş anahtarı değiştirilir](/tr/docs/config-storage-keys#change-the-organization-key); böylece eski üyelerin eski anahtarı artık kuruluş düzeyindeki yapılandırmayı açamaz.

## Henüz mevcut değil

- Portaldan farklı bir varsayılan yapılandırma seçmek.
- Bir kuruluşu ekip başına bir yapılandırma deposuna taşımak.

## İlgili sayfalar

- [Anahtarlar ve kurtarma](/tr/docs/config-storage-keys), passkey'ler, kurtarma kiti, üyeler ve anahtar değişikliği
- [Kayıt ve eşitleme](/tr/docs/config-storage-sync), başsız kayıt, çevrimdışı okumalar, sürümler
- [Güvenlik](/tr/docs/config-storage-security), koruma, sınırlar ve sorun giderme
- [Güvenlik Modeli](/tr/docs/security-model), kimin neyi görebileceği
- [Web Konsolu](/tr/docs/web-console), tarayıcıda kilit açma
