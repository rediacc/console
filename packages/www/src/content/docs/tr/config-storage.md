---
title: Yapılandırma Depolama
description: Cihaz tarafında şifrelenen, passkey veya kurtarma kitiyle açılabilen yapılandırma senkronizasyonu
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: tr
sourceHash: "3972742d77ac9e63"
sourceCommit: "45ae253620c97f781ac426d3a84bca6b9a8bc528"
---

# Yapılandırma Depolama

Yapılandırma depolama, bir CLI yapılandırmasını cihazlar arasında senkronize eder. Yapılandırmalar, sunucunun asla elinde tutmadığı bir içerik şifreleme anahtarıyla (CEK) cihazda şifrelenir. [Güvenlik](#security) bölümü bunun tam olarak neye karşı koruma sağladığını ve neye karşı sağlamadığını belirtir.

## Kilit açma yöntemleri (anahtar yuvaları)

Her depo için tek bir CEK vardır ve bu anahtar, LUKS'un anahtar yuvalarına benzer şekilde her kilit açma yöntemi için ayrı ayrı sarmalanır. Yuvalardan herhangi biri aynı anahtarı açar, yuvalar ise verilerinizi yeniden şifrelemeden eklenebilir veya kaldırılabilir:

| Yöntem | Nedir | Notlar |
|--------|-----------|-------|
| **Passkey** | PRF uzantılı WebAuthn passkey; bu cihazda veya QR kodu üzerinden telefonda | En güçlü seçenek; donanım destekli |
| **Kurtarma kiti** | Oluşturulan bir `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` kodu; basılı veya indirilmiş kit olarak saklanır | Her üye için zorunludur; kod yalnızca kit kaydedilirken gösterilir, bu yüzden kiti güvenli bir yerde saklayın |

**Makine sırrı** bir yuva değildir: başsız bir makineyi kaydeder ([Başsız (Headless) CLI Kaydı](#headless-cli-enrollment) bölümüne bakın) ve bir kişi için depoyu açma yöntemi sayılmaz.

Her yöntem aynı süreçten geçer: yuva, CEK'in kilidini açmak için sunucudaki bir sırla birleşen bir sır üretir. Bu yarımlardan hiçbiri tek başına yeterli değildir, ve yuva sırrı sunucuya asla ulaşmaz. Her iki sır da yeterli entropiye sahiptir; sarmalanmış anahtarı ve sarmalama anahtarının kendi yarısını tutan sunucunun çevrimdışı tahmin edebileceği bir şey yoktur.

Yuvalar, portaldaki Yapılandırma Depolama sayfasından yönetilir. Yalnızca donanımla kilit açılmasını isteyen organizasyonlar, tüm depo için passkey dışındaki yuvaları reddeden ve iptal eden **passkey zorunlu kıl** politikasını etkinleştirebilir.

Kilit açma cihaz bazlıdır: yeni bir cihazda bir kez kilidi açarsınız, sonrasında günlük CLI işlemleri (push/pull) passkey'e dokunmadan veya kurtarma kodu girmeden çalışır.

## Ön Koşullar

- **İki faktörlü kimlik doğrulama** hesabınızda etkinleştirilmiş olmalıdır
- **Passkey** yöntemi için: FIDO2 güvenlik anahtarı (örn. YubiKey), iCloud Keychain, Google Password Manager, 1Password veya Dashlane gibi PRF destekli bir passkey sağlayıcısı (cihazda veya QR üzerinden telefonda)
- **Tarayıcı**: Chrome 133+, Edge 133+, Firefox 130+ veya Safari 17+

PRF gereksinimi yalnızca passkey yuvası için geçerlidir. Kurtarma kiti desteklenen her tarayıcıda çalışır.

## Kurulum

1. Kenar çubuğunda **Yapılandırma Depolama**'ya gidin, ardından **Yapılandırma Depolamayı Kur**'a tıklayın
2. Gereksinimler kontrol listesi tarayıcınızı, 2FA'yı ve oturum durumunu doğrular
3. Bir passkey kaydedin, ardından **Yapılandırma deposu oluştur**'a tıklayın. Sağlayıcının PRF desteklemesi gerekir: güvenlik anahtarınıza iki kez dokunursunuz; biri kaydetmek, diğeri şifreleme anahtarlarını türetmek için.
   - Depoyla birlikte bir **kurtarma kodu** üretilir ve bir kurtarma kitinde yalnızca bir kez gösterilir. Kiti depo oluşturulmadan önce saklayın; onsuz kurulum tamamlanmaz.
4. Kurulum tamamlandı. CLI kilit açma sırrını işletim sisteminizin anahtar zincirinde tutar.

Passkey daha sonra Config Storage sayfasından eklenebilir.

### QR ile telefon

Yerel PRF doğrulayıcısı olmayan bir masaüstü telefon kullanabilir: tarayıcı bir QR kodu gösterir, telefon passkey isteğini WebAuthn hibrit üzerinden onaylar ve PRF sonucu depoyu yerel bir passkey gibi açar. Passkey yuvası, kaydedildiği kimlik bilgisini ve aktarım yolunu hatırlar. Bir PRF sonucu anahtarı açamazsa, örneğin telefon passkey'i kaydeden cihazdan farklı bir PRF çıktısı döndürdüğü için, sayfa şifre çözme hatası göstermek yerine passkey'in yeniden kaydedilmesini ister. Hibrit PRF için iOS 18.4+ veya güncel bir Android gerekir.

### Kurtarma kiti

Her üye kayıt sırasında bir kurtarma kiti alır ve kit kaydedilmeden kurulum tamamlanmaz. Kit; depo adını, hesap e-postasını, oluşturma tarihini, gruplara ayrılmış kodu, kodun QR'ını ve kurtarma adımlarını içerir. Kayıt devam etmeden önce bir kaydetme kontrolü, kodun son 4 karakterini veya QR'ının taranmasını ister. Kiti atlamanın yolu yoktur; çıktının güvenle saklanması üyenin sorumluluğundadır.

- **Kaybolan passkey** kitle kurtarılır, ardından yeni bir passkey kaydedilir.
- **Kaybolan kit**, çalışan bir passkey ile yeniden oluşturulur; eski çıktı geçersiz olur.
- **İkisi de kayıpsa**: bir sahip veya yönetici üyeyi üye devri üzerinden yeniden ekler.

### Güvenlik ağı

Sunucu; bir yuvayı silmeyi, bir üyeyi kaldırmayı veya bir üyenin ayrılmasını kabul etmeyi, depoyu iki anahtar sahibinden az ve kurtarma yuvası olmadan bırakacaksa reddeder. Anahtar sahibi, geçerli anahtar neslinde bir passkey veya kurtarma yuvasına sahip ayrı bir kullanıcıdır; makine sırları ve ajan yetkileri sayılmaz. Kaybolan bir çıktı sunucu tarafından görülemez; bu yüzden depoda yalnızca bir anahtar sahibi olduğu sürece Yapılandırma Depolama sayfası ikinci bir anahtar sahibi önerir. Son anahtar sahibi hem passkey'ini hem de kitini kaybederse depo kurtarılamaz.

## PRF Sağlayıcı Uyumluluğu

| Sağlayıcı | PRF Desteği | Platformlar |
|----------|:-----------:|-----------|
| YubiKey / FIDO2 güvenlik anahtarları | ✅ | Windows 11, macOS, Linux |
| iCloud Keychain | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | Android |
| 1Password | ✅ | Android, iOS |
| Dashlane | ✅ | Çapraz platform |
| Bitwarden eklentisi | ❌ | Bunun yerine bir donanım anahtarı veya başka bir passkey sağlayıcısı kullanın |
| Windows Hello | ❌ | Desteklenmiyor |

## Başsız (Headless) CLI Kaydı

Tarayıcısı olmayan bir makine (bir sunucu, bir CI çalıştırıcısı, bir executor daemon'u) bir makine sırrıyla mevcut bir depoya kaydolabilir:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc config remote enable --machine-secret <id>
```

Gereksinimler:

- Portal üzerinden oluşturulmuş bir **makine sırrı** (sırrla sarmalanırken anahtarı tarayıcı tuttuğu için bu adımın kendisi başsız olamaz). Portal `RM1-` sırrını kimliğiyle birlikte yalnızca bir kez gösterir; sır kuruluş, bir ekip veya tek bir yapılandırma kapsamındadır
- Çağrıyı doğrulamak için `config:enroll` kapsamına sahip bir **API token'ı**

Sır `REDIACC_MACHINE_SECRET` değişkeninden alınır; yoksa, veri pipe ile gelmişse standart girdiden, o da yoksa gizli bir istemden okunur; asla komut satırı argümanı olmaz. Kayıt işlemi bir okumadır: CLI, sırrın herkese açık KDF parametrelerini ve sarmalanmış anahtarı getirir, sarmalama sırrını yerel olarak türetir ve CEK'in kilidini cihazda açar. Bu işlem cihaza yapılandırmayı çözme ve senkronize etme yetkisi verir; depoda herhangi bir değişiklik yapmaz. Sırrı portaldan iptal etmek, onunla yeni kayıtları durdurur.

## Anahtarlar CLI'a nasıl ulaşır

`rdc config remote enable` (ve `rdc config rotate-cek`) kilit açma sırrını hesap sunucusu üzerinden CLI'a iletir. CLI ile tarayıcı birbiriyle hiç konuşmaz; bu yüzden tarayıcısı olmayan bir sunucuda, tarayıcının Windows'ta olduğu WSL'de ya da bir telefonda aynı şekilde çalışır.

1. Önce CLI'da `rdc subscription login` ile oturum açın. Sunucu isteği bu hesaba bağlar.
2. CLI kısa ömürlü bir istek oluşturur ve bir bağlantı ile `7KQ2-M9XD-P4RT` gibi bir **eşleştirme kodu** yazdırır. Bağlantı taşıdığı her şeyi `#` işaretinden sonra tutar; tarayıcılar bu kısmı sunucuya hiç göndermez.
3. Bağlantıyı aynı hesapla oturum açmış herhangi bir tarayıcıda açın. Başka bir hesaptan gelen istek reddedilir.
4. Sayfa istediğinde eşleştirme kodunu terminalinizden yazın. Kod eşleşene kadar kilit açma düğmesi devre dışı kalır.
5. Passkey ile (bu cihazda veya QR üzerinden telefonda) ya da kurtarma kitiyle kilidi açın. Tarayıcı anahtarı CLI için mühürler; sunucu ise okuyamadığı bir veri bloğunu iletir.
6. CLI bloğun şifresini çözer, sırrı işletim sisteminin anahtar zincirinde saklar ve başarıyı bildirir.

İstek 10 dakika sonra sona erer. İptal etmek için CLI'da **Ctrl+C** tuşlarına basın: CLI sunucudan bağlantıyı düşürmesini ister, bağlantı hemen çalışmaz hale gelir ve sayfa komutu yeniden çalıştırmanızı söyler. Bu istek ulaşmazsa bağlantı, istek sona erene kadar kullanılabilir kalır. Bağlantı süresi dolduktan sonra ya da bir oturum açma yönlendirmesi `#` sonrasındaki kısmı düşürdükten sonra açılırsa komutu yeniden çalıştırın.

Eşleştirme kodu, bağlantının içindeki anahtardan türetilir. Biri bağlantıyı kendi bağlantısıyla değiştirirse terminalinizdeki kod sayfanın beklediğiyle eşleşmez ve hiçbir şey serbest bırakılmaz.

Bu, bağlantının kurcalanmasına ve bir veri bloğunu değiştiren ya da sahteleyen bir aktarıcıya karşı koruma sağlar. Değiştirilmiş sayfa kodu sunan bir sunucuya karşı koruma sağlamaz: açtığınız sayfayı hesap sunucusu sunar ve anahtarlar bu kod kadar güvendedir. Aynı güven, yapılandırma anahtarını işleyen tüm portal sayfaları için geçerlidir.

## Etkinleştirme ve Çevrimdışı Okumalar

`rdc config remote enable`, etkin yapılandırmayı depoya bağlar. Depo boşsa, etkinleştirme işlemi **depoyu mevcut yerel yapılandırmanızdan tohumlar**: yerel kaynaklar deponun ilk sürümü olarak gönderilir, ardından geri çekilerek gidiş-dönüşün doğru çalıştığı kanıtlanır. Depoda zaten içerik varsa, etkinleştirme üzerine yazmak yerine mevcut içerikle uzlaştırılır (gerçek bir sapma olduğunda `--force` geçirilmediği sürece işlem iptal edilir).

Etkinleştirildikten sonra yapılandırma, herhangi bir yerel yapılandırmayla aynı mekanizmayla durağan halde şifrelenmiş tam bir **okuma önbelleği** tutar; böylece hesap sunucusuna ulaşılamadığında bile depo kullanılabilir kalır:

- **Okumalar çevrimdışı çalışır.** Önbelleğe alınmış içerik, önbellek sürümü ve zaman damgasıyla (`cachedVersion` / `cachedAt`) etiketlenmiş bir bayatlık uyarısıyla birlikte stderr'e yazdırılır.
- **Yazmalar sunucu gerektirir ve kapalı biçimde başarısız olur.** Çevrimdışı bir yazma kuyruğu yoktur: sunucuya ulaşamayan bir yazma işlemi, sunucunun adını belirterek hata verir. Bir yazma komutu başarılı olduysa, değişiklik sunucudadır.
- **İki makineden gelen eşzamanlı düzenlemeler**, çek-yeniden oynat-yeniden gönder (pull-replay-repush) ile çözülür: sunucu bir gönderimi yalnızca değiştirdiği sürümün üzerine kabul eder ve kaybeden gönderim güncel kopya üzerinde yeniden oynatılır; böylece başka bir yerdeki eşzamanlı bir düzenleme geçersiz kılınmaz.
- **Yerel bir yapılandırma** (bir `remote` bloğu olmayan) bundan hiç etkilenmez ve tamamen çevrimdışı çalışır.

## Neler senkronize edilir

`schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` ile oturum açma alanları `account.accountServer` ve `account.e2ePublicKey` dışında, her deponun ağ kimliği dahil olmak üzere bir yapılandırmadaki her şey senkronize edilir. Oturum açma ve kapatma cihaz bazlıdır.

## Sürümler ve geri yükleme

Sunucu her yapılandırmanın son 50 sürümünü tutar.

```bash
rdc config remote versions
rdc config remote restore <version>
```

Bir geri yükleme, eski içeriği mevcut sürümün üzerine yeni bir sürüm olarak yayımlar; sürüm numarasını asla geriye almaz. Her cihaz, bir sonraki pull işleminde geri yüklenen içeriği alır ve geri yükleme denetim günlüğüne kaydedilir.

## Anahtar Rotasyonu

Deponun CEK'ini rotasyona sokmak, anahtarı yeni bir nesil altında yeniden sarmalar:

- **Kurtarma kitleri rotasyonla her zaman geçersiz kılınır**, ardından yeni bir kit oluşturup saklayın
- Eski bir nesilde kalan bir yuva, anlaşılmaz bir şifre çözme hatası vermek yerine bayat (stale) olarak raporlanır
- Diğer üyelerin yapılandırma token'ları iptal edilir ve eski anahtarı hâlâ tutan bir cihaza `rdc config remote enable` ile yeniden etkinleştirmesi söylenir

## Üye Yönetimi

Yapılandırma depolama, organizasyon bazında kapsamlıdır. Üyeler web portalı üzerinden yönetilir:

- **Üyeleri görüntüle**: Yapılandırma Depolama → Üyeler
- **Üye ekle**: Şu anda yalnızca CLI üzerinden (web arayüzü planlanıyor)
- **Üye kaldır**: Üyeler sayfasındaki kaldır düğmesine tıklayın (2FA + yeniden kimlik doğrulama gerektirir)

Güvenlik korumaları, son aktif üyeyi kaldırmayı veya kendinizi kaldırmayı engeller.

Depodaki yapılandırmalar ayrıca ekip bazında da kapsamlıdır, ancak bu kapsam **sunucu tarafı erişim denetimidir, kriptografik izolasyon değildir**: organizasyon genelinde tek bir CEK tüm ekiplerin yapılandırmalarını şifreler ve bir üyenin hangi ekipleri okuyabileceğini sunucu belirler.

## Makine Sırları

**/account/config-storage/machine-secrets** adresindeki Makine sırları sayfası, bir sunucu, CI çalıştırıcısı veya yürütücü hizmeti gibi arayüzsüz bir makineye, passkey olmadan yapılandırma depolamasına erişim vermek içindir. Makine sırrı, onu üreten üye adına çalışır.

Başlıca eylemler:

- **Makine sırrı üret** `build-server-1` gibi bir etiket ister. Depolamanın kilidi önceden açılmış olmalıdır, çünkü tarayıcı anahtarı yeni sırla sarmalar. `RM1-` sırrı ve `rdc vault enable --machine-secret <id>` kayıt komutu yalnızca bir kez gösterilir; sır makineye stdin üzerinden veya `REDIACC_MACHINE_SECRET` içinde verilir, komut satırında asla.
- **Listeyi okumak.** Sahipler ve yöneticiler depolamanın tüm makine sırlarını görür, diğer üyeler kendilerininkini görür; her biri son kullanımı ve etkin veya iptal edilmiş durumuyla gösterilir.
- **İptal et** bir sırrı ve ondan üretilen yapılandırma jetonlarını sona erdirir.

## Güvenlik

**Neyin korunduğu.** Depolanan yapılandırmalar, sunucunun depolamasının ele geçirilmesine ve pasif bir operatöre karşı gizlidir. Her blob kendi deposuna, yapılandırmasına, ekibine ve sürümüne bağlıdır; bu yüzden sunucu bir yapılandırmanın blob'unu başka birininkiyle değiştiremez veya fark edilmeden değiştiremez.

**Neyin korunmadığı.** Kötü amaçlı portal kodu sunan bir operatör, anahtarı tarayıcıda okuyabilir. Bir operatör, en yeni sürümü onu hiç görmemiş bir cihazdan da alıkoyabilir.

| Sunucunun yapabildiği | Sunucunun yapamadığı |
|---|---|
| Yapılandırma kimliklerini, ekipleri, sürüm numaralarını, zaman damgalarını, blob boyutlarını, bir yapılandırmanın kaç alan içerdiğini ve her alanın türünü, ve istemci IP adreslerini görmek | Makine, depo veya depolama adlarını (körleştirilmiştir) ya da herhangi bir yapılandırma değerini görmek |
| Yapılandırmaları ve geçmişlerini reddetmek, geciktirmek veya silmek | Bir yapılandırmanın içeriğini başka birininki gibi sunmak veya cihaz fark etmeden düzenlemek |
| Daha yeni bir sürüm hiç görmemiş bir cihaza eski bir sürüm sunmak | CLI'a zaten gördüğü bir sürümden daha eskisini sunmak: CLI bunu reddeder |

Diğer korumalar:

- **Bölünmüş anahtar**: şifre çözme hem yuva sırrını (cihazda) hem de sunucu sırrını gerektirir
- **Silme bilgi gerektirir**: bir yapılandırmadan onaylanmış bir değeri kaldırmak, değerin bilindiğinin kanıtlanmasını gerektirir; böylece kısmi erişimi olan bir aracı alanları sessizce silemez
- **Dönen token'lar**: her istek yapılandırma token'ını döndürür; bir token ilk kullanıldığı IP adresine bağlıdır ve 7 gün sonra sona erer
- **İptal**: bir üyeyi kaldırmak, o üyenin anahtar yuvalarını ve token'larını aynı anda siler; üyenin daha önce çektiği içerik kendi cihazında kalır, ve bir CEK rotasyonu üyenin sakladığı bir anahtarın sonraki sürümleri açmasını engeller

## Sorun Giderme

| Hata | Neden | Çözüm |
|-------|-------|-----|
| PRF not supported | Kimlik doğrulayıcı PRF uzantısından yoksun | YubiKey, iCloud Keychain, 1Password, Dashlane veya QR üzerinden bir telefon kullanın |
| X25519 not supported | Tarayıcı sürümü çok eski | Chrome 133+, Edge 133+, Firefox 130+ veya Safari 17+'ye güncelleyin |
| Already configured | Organizasyonunuz için depo zaten mevcut | Yönetmek için /account/config-storage adresini ziyaret edin |
| Config storage not configured | Sunucuda blob depolama eksik | R2/RustFS yapılandırması için yöneticinize başvurun |
| Token expired | 7 gündür etkinlik yok, ya da makine ağ değiştirdi | Girişten (login) otomatik olarak yenilenir; kayıtlı bir giriş yoksa `rdc subscription login` veya `rdc config remote enable` çalıştırın |
| Yapılandırma daha eski bir sürümle döndü | Sunucu, bu cihazın zaten gördüğünden daha eski bir kopya döndürdü | Yerelde bir şey değişmedi; tekrar deneyin, sürerse bildirin |
| Cannot remove last member | Depoyu kalıcı olarak kilitler | Önce başka bir üye ekleyin |
| Stale slot | Yuva, son anahtar rotasyonundan öncesine ait | Yuvayı yeniden ekleyin (kurtarma kiti her rotasyondan sonra yeniden oluşturulmalıdır) |

## İlgili

- [Güvenlik Modeli](/tr/docs/security-model), kimin neyi görebildiği, anahtar kapsamı, ajanlar ve nelerin kurtarılabildiği
- [Web Konsolu](/tr/docs/web-console), depoyu tarayıcıda açarak komut çalıştırma
- [Proxy ve Executor](/tr/docs/proxy-and-executor), açılmış anahtarın bir executor'a nasıl verildiği
