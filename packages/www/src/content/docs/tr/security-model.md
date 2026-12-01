---
title: Güvenlik Modeli
description: Yapılandırma depolamada kimin neyi görebildiği, anahtarların nasıl kapsamlandırıldığı, tehlikeli komutların nasıl onaylandığı, ajanların nelere ulaşabildiği ve nelerin kurtarılabildiği.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: tr
sourceHash: "40c46bd4e0729add"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Güvenlik Modeli

Bu sayfa, yapılandırma depolamanın neyi koruduğunu, hangi anahtarın neyi açtığını, tehlikeli komutların nasıl onaylandığını ve her çağıran türünün nelere ulaşabildiğini anlatır. Kurulum adımları için [Yapılandırma Depolama](/tr/docs/config-storage), oturumlar ve token'lar için [Hesap Güvenliği ve API](/tr/docs/account-security) sayfalarına bakın.

## Kural

Tek bir kuruluş anahtarı (CEK), tüm ekiplerin yapılandırmalarını şifreler. Sunucu yalnızca şifreli metni saklar; CEK'i, bir üyenin kilit açma gizli bilgisini ve özel anahtarını hiçbir zaman tutmaz, dolayısıyla hiçbir yapılandırmayı çözmez.

## Kim neyi görebilir

![Anahtar hiyerarşisi](/img/security-key-hierarchy.svg)

*Sunucu SDK ve kuruluş parola ifadesi anahtarlarını tutar; CEK'i yalnızca üyeler açar.*

![Yapılandırma içeriğini kimler görebilir](/img/security-who-can-see.svg)

*Her saldırgan türünün okuyabildikleri.*

Saklanan bir yapılandırma üç katmanda şifrelenir. Dış ve iç katmanların anahtarlarını sunucu yönetir. Orta katman, CEK altındaki yapılandırmanın kendi anahtarıdır ve yalnızca üyeler açabilir: üyenin kilit açma anahtarı kişisel özel anahtarını, o da CEK'in mühürlü kopyasını açar.

| Saldırganın elinde | Yapılandırma içeriğini görür mü | Neden |
|---|---|---|
| Yalnızca bir veritabanı kopyası | Hayır | Yapılandırma blob'ları veritabanında değil, nesne depolamasında durur |
| Veritabanı ve nesne depolaması | Hayır | Kuruluş parola ifadesi katmanı bir Worker gizli bilgisi, CEK katmanı ise bir üyenin kilit açma anahtarı ister |
| Sunucunun tamamen ele geçirilmesi | Hayır | Sunucu katmanları düşer, ancak sunucuda CEK, kilit açma gizli bilgisi veya özel anahtar yoktur |
| Kaldırılmış bir üyenin cihazı | Önceden çektiği kadarını | Bir sonraki anahtar değişikliği ona hiçbir şey vermez |
| Sızdırılmış bir ajan URL'si | Tek bir yapılandırma, o kullanıcı olarak | Bkz. [Ajanlar ve uzak MCP](#agents-and-remote-mcp) |

Sunucu hâlâ meta verileri (yapılandırma kimlikleri, ekipler, sürümler, zaman damgaları, blob boyutları) görebilir ve istekleri reddedebilir, geciktirebilir veya silebilir. Her blob kendi deposuna, yapılandırmasına, ekibine ve sürümüne bağlıdır; bu yüzden sunucu bir blob'u fark edilmeden değiştiremez ya da başkasıyla takas edemez ve CLI, daha önce gördüğünden eski bir sürümü reddeder.

## Anahtar kapsamı

![Anahtar kapsamı](/img/security-key-scope.svg)

*Kuruluş başına bir depo ve bir CEK; ekipler erişim denetimidir, ayrı anahtarlar değildir.*

- Kuruluş başına bir yapılandırma deposu, depo başına bir CEK. Ekipler sunucu tarafı erişim denetimidir, kriptografik yalıtım değildir.
- Her üyenin kişisel bir anahtar çifti vardır. CEK, bu çiftin genel yarısına mühürlenir ve üyenin her kilit açma anahtarı (PRF destekli passkey'ler ve kurtarma kodu) özel yarısını açar.
- Her yapılandırmanın CEK altında kendi içerik anahtarı vardır. Bir ajan izni tek bir yapılandırmanın içerik anahtarını taşır; bu yüzden onunla başka hiçbir yapılandırma açılmaz.
- Her yapılandırmanın yetkilendirme ilkesi, CEK'ten türetilen bir anahtarın altında ayrı bir kayıttır.
- Bir makine gizli bilgisi başsız bir makineyi kaydeder ve onu üreten üye olarak davranır.

## Passkey rolleri

| Rol | Passkey | Amaç |
|---|---|---|
| Kilit açma anahtarı | PRF destekli bir passkey: güvenlik anahtarı, telefon, iCloud Anahtar Zinciri, Google Password Manager, 1Password | Yapılandırmayı açar |
| Onay anahtarı | Bitwarden dahil herhangi bir passkey | Onayları imzalar; yapılandırmayı asla açmaz |

Bir passkey kilit açabiliyorsa varsayılan olarak ikisini de yapar. Bir üye ya da kuruluş ayrı bir onay anahtarı zorunlu kılabilir. Her üye kurtarma kodunu ve ikinci bir kilit açma anahtarını saklar.

## Onaylar

- **Güvenli mod (varsayılan).** Her tehlikeli komut için tek dokunuş. Her onay tam olarak o komutu imzalar ve bir kez geçerlidir.
- **Dangerously allow.** Kuruluş etkinleştirir (varsayılan olarak kapalı). Bir üye bunu 15 dakika ile 8 saat arasında açar; açıkken bir şerit görünür ve yapılandırma kilitlenince sona erer.
- **Her zaman sorar.** Grand depolar, tüm depoyu silme işlemleri ve bir yapay zekânın önerdiği her komut.
- **Zamanlanmış rutinler.** Güvenlik ve CVE kontrolleri, yedeklemeler ve sağlık kontrolleri yalnızca bir yöneticinin önceden onayladığı düzeltme türlerini, kendileri için onaylanmış makinelerde ve depolarda uygular; geri kalan her şey bir kişiyi bekler.

## Anahtar değişikliği

CEK'i değiştirmek yeni anahtarı mevcut her üyeye otomatik olarak mühürler, her yapılandırmayı, geçmişini ve ilkesini yeniden şifreler ve sunucunun kendi gizli bilgisini değiştirir. Kaldırılan üyeler hiçbir şey almaz. Yöneticiler, sunucunun üyenin gerçek anahtarını verdiğini doğrulamak için her üyeyle kısa bir doğrulama kodunu karşılaştırır. Kuruluş bunun yerine, anahtar değişikliğinden sonra her üyeyi yeniden davet etmeyi seçebilir.

## Komut servisi

Komut servisi, [web konsolu](/tr/docs/web-console) için komutları çalıştırır ([Proxy ve Executor](/tr/docs/proxy-and-executor) sayfasına bakın).

- Tarayıcı, servis için herhangi bir şeyi mühürlemeden önce, web uygulamasına ve CLI'ye sabitlenmiş imzalı servis anahtarını doğrular.
- Tarayıcının mühürlediği şey oturuma, kuruluşa ve hedefe bağlıdır. Oturumlar 30 dakika boşta kalınca ve en geç 8 saat sonra biter.
- Her komut ve çıktısı uçtan uca mühürlüdür. Barındırılan servis yalnızca her komutun ihtiyaç duyduğunu alır; gözetimsiz işler ise yalnızca kendileri için onaylanmış makineleri ve depoları alır.
- Ana makine kimliği kayıtlı olmayan bir makine, bir yönetici onu bir kez kaydedene kadar reddedilir (tara, sonra onayla).

Barındırılan servis yalnızca tek bir komutun ihtiyaç duyduğunu görür, o da dakikalar boyunca. Kendi sunucunuzda barındırılan servis ve CLI kuruluşun kendi ana makinelerinde çalışır; bu yüzden hiçbir Rediacc sistemi bir gizli bilgiyi görmez.

## Makine erişimi

İnsanlar makinelere kısa ömürlü makine geçişleriyle ulaşır: yöneticilerin elinde bulunan bir otoriteden alınan, yaklaşık 8 saatlik SSH sertifikaları. Kaldırılan bir üye, geçişi sona erdiğinde ya da acil kesme yoluyla anında makine erişimini kaybeder.

## Ajanlar ve uzak MCP

![Uzak MCP akışı](/img/security-remote-mcp-flow.svg)

*Bir istemci çağrısı MCP Worker üzerinden kuruluşun executor'ına ulaşır; süresi dolmuş bir izin istemciyi yeniden yetkilendirmeye geri gönderir.*

Ajan izni, bir uzak MCP URL'sinin arkasındaki anahtar sahibidir. Tek bir yapılandırmanın içerik anahtarını ve iznin kendi ekip yapılandırması ile kuruluş düzeyindeki yapılandırmanın ilke anahtarlarını taşır, CEK'i asla; böylece ajan, kişisinin okuduğunu tam olarak okur.

- **Ömür.** Bir URL varsayılan olarak 7 gün, en fazla 30 gün yaşar; sonra süresi dolar ya da iptal edilir. Süresi dolmuş izin reddedilir ve istemci yeniden yetkilendirir.
- **Kapsam.** Bir izin tek bir yapılandırmaya ulaşır ve tek bir bölgeye (eu, us veya asia) aittir. Başka bir bölgeye sunulan URL, doğru bölge belirtilerek reddedilir ve asla iletilmez. Şirket içi (on-premise) kurulumlar tek bölgedir.
- **İlke.** Ajan yalnızca hem insanın açık onayının hem de ilke tavanının izin verdiği yerde davranır ve önerdiği her tehlikeli komut bir kişinin onayını bekler. Ajan ilkeyi düzenleyemez, gizli değerleri okuyamaz ve kendi iznini genişletemez.
- **Etki alanı.** Sızdırılmış bir URL, süresi dolana ya da iptal edilene kadar o kullanıcı olarak yalnızca tek yapılandırmasında davranır.

Araç çıktısı, kullanıcının bağladığı ve Rediacc'in seçmediği model sağlayıcıya ulaşır.

### Şirket içi (On-premise)

Yolda Cloudflare yoktur. Bulutun Worker gizli bilgileri, müşteri ana makinesinde ortam değişkenlerine veya yapılandırmaya dönüşür; böylece ana makine erişimi yukarıdaki tablodaki Worker gizli bilgisi sınırının yerini alır ve araç çağrıları müşterinin kendi komut servisinde çalışır.

## İlke

![İlke tavanı](/img/security-policy-ceiling.svg)

*Ajan yalnızca hem insanın açık onayının hem de kuruluş ile ekip ilkelerinin kesişiminin izin verdiği yerde davranır.*

İlke ayrı bir kayıttır; her yapılandırma girdisi için depoyu, yapılandırmayı, ekibi, sürümü ve anahtar neslini bağlayan doğrulanmış verilerle mühürlenir. Sunucu onu okuyamaz ve yeniden oynatılan ya da takas edilen bir kayıt bütünlük etiketinde başarısız olur.

Kuruluş ilkesini yalnızca kuruluş sahibi veya yöneticisi, bir ekibin ilkesini ise yalnızca ekip yöneticisi (ya da sahip veya yönetici) yazar. Yazma işlemi 2FA, yükseltilmiş bir oturum ve bir onay gerektirir. Her üye ve onlara hizmet eden her komut servisi ilkeyi okur. Kuruluşun kilitlediği bir anahtar, ekip ilkesinde yok sayılır.

## Tarayıcıda

- CEK tek bir arka plan worker'ında kalır ve dışa aktarılamaz.
- Sayfalar gizli bilgileri maskeli gösterir ve aynı anda yalnızca bir değeri 2 dakika boyunca açığa çıkarır.
- Sıkı bir içerik güvenlik ilkesi, betiklere yalnızca web uygulamasının kendi kaynağından izin verir.

Hiçbir tasarımın engelleyemeyeceği şeyler: kişinin kendi kilidi açık tarayıcısındaki geliştirici araçları, kilit açıkken sayfada çalışan bir betik, güvenilmeyen bir sunucunun sunduğu kötü amaçlı bir web uygulaması ve sayfaya erişimi olan tarayıcı eklentileri.

## Nelerin kurtarılabildiği

![Kilit açma ve kurtarma yolları](/img/security-unlock-recovery.svg)

*Her kilit açma yöntemi CEK'te biter ve kurtarma kiti zorunludur.*

| Durum | Kurtarma |
|---|---|
| Cihaz kaybı | İkinci kilit açma anahtarıyla kilidi aç, sonra yedek bir tane ekle |
| Kilit açma anahtarlarının kaybı | Kurtarma kitiyle kilidi aç, sonra yeni bir passkey kaydet |
| Kitin kaybı | Çalışan bir kilit açma anahtarından yeniden oluştur; eski çıktı geçersiz olur |
| Her şeyin kaybı | Bir sahip veya yönetici üyeyi yeniden ekler |
| Son anahtar sahibi her şeyi kaybeder | Kurtarılamaz; bu yüzden ikinci bir kilit açma anahtarı ve ikinci bir anahtar sahibi istenir |
| Üye kaldırıldı | Anahtarları ve token'ları hemen silinir; bir sonraki anahtar değişikliği ona hiçbir şey vermez |

Sunucu, geride ikiden az anahtar sahibi ve hiç kurtarma kodu bırakacak bir kilit açma anahtarı silmeyi, üye kaldırmayı veya üyenin ayrılmasını reddeder.
