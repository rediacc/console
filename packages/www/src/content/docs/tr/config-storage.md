---
title: Yapılandırma Depolama
description: Kilit açma anahtarları, onay anahtarları ve kurtarma kitiyle cihaz tarafında şifrelenen yapılandırma senkronizasyonu
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: tr
sourceHash: "d7d21ab1892d2c84"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Yapılandırma Depolama

Yapılandırma depolama, bir kuruluşun CLI yapılandırmalarını cihazlar ve ekip üyeleri arasında senkronize tutar. Tek bir kuruluş anahtarı tüm ekiplerin yapılandırmalarını cihaz üzerinde şifreler ve sunucu yalnızca şifreli metni saklar. Sunucu kuruluş anahtarını hiçbir zaman tutmaz, dolayısıyla hiçbir yapılandırmayı çözmez. [Güvenlik](#security) bölümü bunun neye karşı koruduğunu ve neye karşı korumadığını tam olarak açıklar.

## Anahtarlar nasıl bir araya gelir

- **Kuruluş anahtarı.** Kuruluş başına tek bir anahtar tüm yapılandırmaları açar. Her üyenin kendi mühürlü kopyası vardır.
- **Kişisel anahtar çifti.** Her üyenin kişisel bir anahtar çifti vardır. Kuruluş anahtarı bu çiftin genel yarısına mühürlenir; üyenin kilit açma anahtarları özel yarısını açar.
- **Kilit açma anahtarları.** PRF destekli bir passkey ya da kurtarma kodu. Bir üyenin kilit açma anahtarlarından herhangi biri yapılandırmayı açar.
- **Onay anahtarları.** Herhangi bir passkey. Onay anahtarı tehlikeli komutların onaylarını imzalar ve yapılandırmayı asla açmaz.

## Kilit açma anahtarları ve onay anahtarları

| Rol | Hangi passkey'ler | Ne yapar |
|------|----------------|--------------|
| **Kilit açma anahtarı** | PRF gizli bilgisi üretebilen bir passkey: YubiKey veya başka bir FIDO2 güvenlik anahtarı, QR ile telefon, iCloud Anahtar Zinciri, Google Password Manager, 1Password | Yapılandırmayı açar |
| **Onay anahtarı** | Bitwarden dahil herhangi bir passkey | Tehlikeli eylemleri imzayla onaylar |
| **Kurtarma kodu** | Basılı veya indirilmiş bir kitte yer alan, üretilmiş `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` biçimli bir kod | Elde passkey yokken yapılandırmayı açar |

Varsayılan olarak bir passkey, kilit açabiliyorsa her iki işi de yapar. Bir üye kendisi için ayrı bir onay anahtarı zorunlu kılabilir, bir kuruluş da herkes için zorunlu kılabilir; böylece kilidi açık bir dizüstü bilgisayar tek başına tehlikeli bir komutu asla onaylamaz.

Her üye kurtarma kodunu saklar ve telefonun yanına bir güvenlik anahtarı gibi ikinci bir kilit açma anahtarı ekler; böylece bir cihazı kaybetmek erişimin kilitlenmesi anlamına gelmez. Kilit açma anahtarları, hiçbir şey yeniden şifrelenmeden Yapılandırma Depolama sayfasında eklenir ve kaldırılır. Yalnızca donanımla kilit açmak isteyen bir kuruluş, yalnızca passkey'lere ve kurtarma kodlarına izin veren **passkey zorunlu** ilkesini etkinleştirir.

Kilit açma cihaz başınadır: yeni bir cihazın kilidi bir kez açılır, sonrasında günlük CLI işlemleri passkey dokunuşu ya da kurtarma kodu girmeden çalışır.

## Ön koşullar

- Hesapta etkinleştirilmiş **iki adımlı doğrulama**
- Bir **kilit açma anahtarı**: cihazda PRF destekli bir passkey sağlayıcısı veya QR ile telefon
- **Tarayıcı**: Chrome 133+, Edge 133+, Firefox 130+ veya Safari 17+

## Kurulum

1. Kenar çubuğunda **Yapılandırma Depolama**'yı açın, ardından **Yapılandırma Depolamayı Kur**'a tıklayın.
2. Gereksinimler kontrol listesi tarayıcıyı, 2FA'yı ve oturum durumunu doğrular.
3. Bir kilit açma anahtarı kaydedin, ardından **Yapılandırma deposu oluştur**'a tıklayın. Tarayıcı kuruluş anahtarını ve kişisel anahtar çiftini oluşturur ve sunucuya hiçbir şey ulaşmadan ikisini de mühürler.
4. **Kurtarma kitini** kaydedin. Kurulum onsuz tamamlanmaz.
5. İkinci bir kilit açma anahtarı ekleyin; kuruluş ayrı bir onay anahtarı zorunlu kılıyorsa onu da ekleyin.

### QR ile telefon

Yerel PRF kimlik doğrulayıcısı olmayan bir masaüstü bilgisayar telefon kullanabilir: tarayıcı bir QR kodu gösterir, telefon passkey isteğini WebAuthn hybrid üzerinden onaylar ve PRF sonucu yerel bir passkey gibi kilidi açar. Bir PRF sonucu anahtarı açmazsa sayfa, şifre çözme hatası bildirmek yerine passkey'in yeniden kaydedilmesini ister. Hybrid PRF için iOS 18.4+ veya güncel bir Android gerekir.

### Kurtarma kiti

Her üye kayıt sırasında bir kurtarma kiti alır: deponun adı, hesap e-postası, oluşturma tarihi, gruplar halinde kod, kodun QR'ı ve kurtarma adımları. Kayıt devam etmeden önce bir kaydetme kontrolü, kodun son 4 karakterini veya QR'ının taranmasını ister. Kurtarma koduyla yapılan her kilit açma, deponun tüm üyelerine bildirilir; üye de ardından kodu tutar ya da değiştirir.

### Güvenlik ağı

Sunucu; bir kilit açma anahtarını silmeyi, bir üyeyi kaldırmayı veya bir üyenin ayrılmasını kabul etmeyi, bu işlem depoyu ikiden az anahtar sahibiyle ve kurtarma kodsuz bırakacaksa reddeder. Makine gizli bilgileri ve ajan izinleri anahtar sahibi sayılmaz. Son anahtar sahibi tüm kilit açma anahtarlarını ve kiti kaybederse depo kurtarılamaz.

## PRF sağlayıcı uyumluluğu

| Sağlayıcı | Kilit açma anahtarı (PRF) | Onay anahtarı | Platformlar |
|----------|:----------------:|:------------:|-----------|
| YubiKey / FIDO2 güvenlik anahtarları | ✅ | ✅ | Windows 11, macOS, Linux |
| iCloud Anahtar Zinciri | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Çoklu platform |
| Bitwarden eklentisi | ❌ | ✅ | Çoklu platform |
| Windows Hello | ❌ | ✅ | Windows |

## Onaylar

Tehlikeli komut, bir makinedeki veya depodaki verileri değiştiren ya da silen komuttur.

- **Güvenli mod (varsayılan).** Her tehlikeli komut, onay anahtarıyla tek dokunuş ister. Onay tam olarak o komutu kapsar ve bir kez geçerlidir: değişen bir parametre veya ikinci bir çalıştırma yeniden sorar.
- **Dangerously allow.** Varsayılan olarak kapalıdır; kuruluş sahibi ya da yöneticisi bunu kuruluş için açar. Ardından bir üye, tek bir onayla bunu 15 dakika ile 8 saat arasında açar. Bitene kadar her sayfada bir şerit durur ve yapılandırma kilitlenirse mod erken biter.
- **Her zaman sorar.** Grand depolarda yapılan değişiklikler, tüm depoyu silme işlemleri ve bir yapay zekânın önerdiği her komut, her modda onay ister.
- **Zamanlanmış rutinler.** Güvenlik ve CVE kontrolleri, yedeklemeler ve sağlık kontrolleri kendi başlarına yalnızca bir yöneticinin onayladığı düzeltme türleri için, onaylanmış makinelerde ve depolarda çalışır. Geri kalan her şey bir kişiyi bekler.

## Üyeler

Üyeler **Yapılandırma Depolama → Üyeler** sayfasında yönetilir.

- **Üye ekleme.** Yeni üye tarayıcıda kişisel bir anahtar çifti oluşturur. Bir yöneticinin kilidi açık tarayıcısı kuruluş anahtarını bu çifte mühürler.
- **Doğrulama kodu.** Üyeler sayfası her üye için kısa bir doğrulama kodu gösterir; üye de aynı kodu kendi anahtar sayfasında görür. İkisini karşılaştırmak, sunucunun verdiği anahtarın üyenin kendi anahtarı olduğunu doğrular.
- **Üyeyi kaldırma.** Üyenin anahtarları ve token'ları hemen silinir (2FA ve yeniden kimlik doğrulama gerekir). Bir sonraki anahtar değişikliğinden sonra hiçbir şey almaz.

Depodaki yapılandırmalar ekip başına kapsamlandırılır ve bu kapsamlandırma **sunucu tarafı erişim denetimidir, kriptografik yalıtım değildir**: tek bir kuruluş anahtarı tüm ekiplerin yapılandırmalarını şifreler ve bir üyenin hangi ekipleri okuyabileceğini sunucu zorunlu kılar.

## Anahtar değişikliği

Kuruluş anahtarını değiştirme (Yapılandırma Depolama sayfasında veya `rdc vault rotate-key` ile):

- Yeni anahtarı mevcut her üyeye otomatik olarak mühürler. Üyeler kilit açma anahtarlarını ve kurtarma kodlarını korur, yeni bir davete ihtiyaç duymaz.
- Her yapılandırmayı, geçmişini ve ilkesini yeniden şifreler ve sunucunun kendi gizli bilgisini değiştirir.
- Kaldırılan üyelere hiçbir şey vermez.
- Makine gizli bilgilerini ve ajan izinlerini sona erdirir; bunlar yeniden verilir.

Kuruluş bunun yerine **anahtar değişikliğinden sonra yeniden davet** seçeneğini seçebilir: yeni anahtar yalnızca yöneticiye gider ve diğer her üye bir davet aracılığıyla yeniden katılır.

## Başsız (Headless) CLI Kaydı

Tarayıcısı olmayan bir makine (sunucu, CI çalıştırıcısı, kendi sunucunuzda barındırılan komut servisi) bir makine gizli bilgisiyle kaydolur:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Gereksinimler:

- Depo kilitli değilken Makine gizli bilgileri sayfasında üretilen bir **makine gizli bilgisi**. `RM1-` gizli bilgisi kimliğiyle birlikte yalnızca bir kez gösterilir ve kapsamı kuruluş, bir ekip veya tek bir yapılandırmadır.
- **`config:enroll` kapsamlı bir API token'ı**.

Gizli bilgi `REDIACC_MACHINE_SECRET`'tan, yoksa standart girdiden, o da yoksa gizli bir istemden gelir; hiçbir zaman komut satırı argümanı olmaz. Makine gizli bilgisi onu üreten üye olarak davranır ve Makine gizli bilgileri sayfasında iptal edilmesi yeni kayıtları ve token'larını durdurur.

## Anahtarlar CLI'ye nasıl ulaşır

`rdc vault enable`, hesap sunucusu üzerinden CLI'ye bir cihaz anahtarı verir. CLI ile tarayıcı hiçbir zaman birbirleriyle konuşmaz; bu yüzden tarayıcısız bir sunucuda, tarayıcının Windows'ta olduğu WSL'de ya da bir telefonla aynı şekilde çalışır.

1. CLI'de `rdc auth login` ile oturum açın. Sunucu isteği o hesaba bağlar.
2. CLI bir bağlantı ve `7KQ2-M9XD-P4RT` gibi bir **eşleştirme kodu** yazdırır. Bağlantı gizli bilgilerini tarayıcıların bir sunucuya asla göndermediği `#` işaretinden sonra taşır.
3. Bağlantıyı aynı hesapla oturum açılmış bir tarayıcıda açın ve terminaldeki eşleştirme kodunu yazın.
4. Bir kilit açma anahtarıyla kilidi açın. Tarayıcı CLI için bir cihaz anahtarı mühürler; sunucu okuyamadığı bir blob'u iletir.
5. CLI cihaz anahtarını işletim sisteminin anahtar zincirinde saklar ve başarıyı bildirir.

İstek 10 dakika sonra sona erer ve CLI'de **Ctrl+C** onu iptal eder. Eşleştirme kodu bağlantının içindeki anahtardan türetilir; bu yüzden değiştirilmiş bir bağlantı karşılaştırmada başarısız olur ve hiçbir şey serbest bırakılmaz.

## Etkinleştirme ve çevrimdışı okumalar

`rdc vault enable`, etkin yapılandırmayı depoya bağlar. Depo boşsa etkinleştirme onu yerel yapılandırmadan doldurur ve gidiş dönüşü kanıtlamak için geri çeker. Depoda zaten içerik varsa etkinleştirme onunla uzlaşır ve gerçek bir ayrışmada, `--force` verilmedikçe iptal eder.

Etkinleştirildikten sonra yapılandırma şifreli bir okuma önbelleği tutar:

- **Okumalar çevrimdışı çalışır**; stderr'de önbelleğe alınan sürümü ve zamanı belirten bir eskilik uyarısı görünür.
- **Yazmalar sunucu gerektirir ve kapalı biçimde başarısız olur.** Bir yazma komutu başarılı olduysa değişiklik sunucudadır.
- **Eşzamanlı düzenlemeler**, iki makineden pull, yeniden oynatma ve push ile çözülür; böylece başka yerdeki eşzamanlı bir düzenleme ezilmez.
- **Yerel bir yapılandırma** (`remote` bloğu olmayan) tamamen çevrimdışı çalışır.

## Neler senkronize olur

Bir yapılandırmadaki her şey senkronize olur; her deponun ağ kimliği de buna dahildir. Yalnızca şu cihaza özgü alanlar dışarıda kalır: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier` ve oturum açma alanları `account.accountServer` ile `account.e2ePublicKey`.

## Sürümler ve geri yükleme

Sunucu her yapılandırmanın son 50 sürümünü tutar.

```bash
rdc vault versions
rdc vault restore <version>
```

Geri yükleme, eski içeriği mevcut sürümün üstüne yeni bir sürüm olarak yayımlar ve her cihaz onu bir sonraki pull'unda alır.

## Tarayıcıda

- Kuruluş anahtarı tarayıcının tek bir arka plan worker'ında kalır ve dışa aktarılamaz. Tek bir kilit açma, açık tüm sekmelere yeter.
- Sayfalar gizli bilgileri maskeli gösterir. Aynı anda yalnızca bir değer 2 dakika boyunca açığa çıkarılır.
- Yapılandırma istek üzerine, oturum kapatıldığında ya da üyenin seçtiği boşta kalma süresi (5 dakikadan 4 saate, varsayılan 30) dolduğunda kilitlenir; bu süre kuruluşun belirlediği üst sınırla sınırlıdır. Kilitlenme ayrıca komut oturumlarını ve Dangerously allow'u da sonlandırır.

## Güvenlik

**Neler korunur.** Saklanan yapılandırmalar, sunucunun depolamasının ve kodunun ele geçirilmesine karşı gizlidir: sunucuda kuruluş anahtarı, kilit açma gizli bilgisi ve özel anahtar yoktur. Her yapılandırma deposuna, ekibine ve sürümüne bağlıdır; bu yüzden sunucu hiçbirini fark edilmeden değiştiremez ya da başkasıyla takas edemez.

**Hiçbir tasarımın engelleyemeyeceği şeyler.** Kişinin kendi kilidi açık tarayıcısındaki geliştirici araçları, kilit açıkken sayfada çalışan bir betik, güvenilmeyen bir sunucunun sunduğu kötü amaçlı bir web uygulaması ve sayfaya erişimi olan tarayıcı eklentileri.

| Sunucu yapabilir | Sunucu yapamaz |
|---|---|
| Yapılandırma kimliklerini, ekipleri, sürüm numaralarını, zaman damgalarını, blob boyutlarını, alan sayılarını ve türlerini ve istemci IP adreslerini görmek | Makine, depo veya depolama adlarını (körleştirilmiştir) ya da herhangi bir yapılandırma değerini görmek |
| Yapılandırmaları ve geçmişlerini reddetmek, geciktirmek veya silmek | Bir yapılandırmanın içeriğini başka birininki gibi sunmak ya da cihazın fark etmeyeceği şekilde düzenlemek |
| Hiç daha yeni bir sürüm görmemiş bir cihaza eski bir sürüm sunmak | CLI'ye, zaten gördüğü bir sürümden daha eski bir sürüm sunmak |

Diğer güvenceler:

- **Silme bilgi gerektirir.** Kaydedilmiş bir değeri kaldırmak, değerin bilindiğini kanıtlamayı gerektirir; böylece kısmi erişimi olan bir ajan alanları sessizce düşüremez.
- **Dönen token'lar.** Her istek yapılandırma token'ını döndürür; bir token ilk kullanıldığı IP adresine bağlıdır ve 7 gün sonra sona erer.
- **İptal.** Bir üyeyi kaldırmak anahtarlarını ve token'larını hemen siler; zaten çektikleri cihazında kalır ve bir sonraki anahtar değişikliği, elinde tuttuğu bir anahtarın sonraki sürümleri açmasını engeller.

## Sorun Giderme

| Hata | Neden | Çözüm |
|-------|-------|-----|
| PRF desteklenmiyor | Passkey bir PRF gizli bilgisi üretemiyor | Onay anahtarı olarak kullanın; kilidi PRF destekli bir sağlayıcıyla veya QR ile telefonla açın |
| X25519 desteklenmiyor | Tarayıcı sürümü çok eski | Chrome 133+, Edge 133+, Firefox 130+ veya Safari 17+ sürümüne güncelleyin |
| Zaten yapılandırılmış | Kuruluş için bir depo mevcut | /account/config-storage adresinden yönetin |
| Token süresi doldu | 7 gün etkinlik yok veya makine ağ değiştirdi | Oturum açma yoluyla yenilenir; yenilenmezse `rdc auth login` veya `rdc vault enable` çalıştırın |
| Yapılandırma daha eski bir sürümle döndü | Sunucu, bu cihazın zaten gördüğünden daha eski bir kopya döndürdü | Yeniden deneyin ve sürerse bildirin |
| Son üye kaldırılamaz | Depoyu kalıcı olarak kilitler | Önce başka bir üye ekleyin |
| Onay reddedildi | Komut onaydan sonra değişti veya onay zaten kullanıldı | Komutu yeniden çalıştırın ve onaylayın |

## İlgili Sayfalar

- [Güvenlik Modeli](/tr/docs/security-model), kimin neyi görebildiği, anahtar kapsamı, onaylar ve kurtarma
- [Web Konsolu](/tr/docs/web-console), tarayıcıda kilit açma ve komut çalıştırma
- [Proxy ve Executor](/tr/docs/proxy-and-executor), komut servisinin bir komutu nasıl çalıştırdığı
