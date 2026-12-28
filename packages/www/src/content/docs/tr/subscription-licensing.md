---
title: "Abonelik ve Lisanslama"
description: "Planların, makinelerin ve depo lisanslarının nasıl bir araya geldiği ve lisanslamanın CLI'dan nasıl denetlenip yenileneceği."
category: "Guides"
tags:
  - account
subcategory: account
order: 7
language: tr
sourceHash: "bbce4734116655b2"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Abonelik ve Lisanslama

Lisanslama, bir aboneliğin kaç makineyi kapsadığına ve bir deponun oluşturulup oluşturulamayacağına, yeniden boyutlandırılıp boyutlandırılamayacağına veya yedeklenip yedeklenemeyeceğine karar verir. Üç parça iş birliği yapar. Hesap sunucusu lisansları imzalar ve kullanımı izler. İş istasyonundaki `rdc` lisansları ister ve SSH üzerinden makinelere kurar. Her makinedeki Rediacc ajanı, kurulu lisansı hesap sunucusunu çağırmadan yerelde doğrular.

## İki tür limit

- **Lisanslar** makineleri kapsar: her lisans aynı anda en fazla 5 makineyi kapsar. Eklediğiniz bir makine ilk 7 gün ücretsizdir. Bkz. [Makineler ve kümeler](/tr/docs/subscription-licensing-slots).
- **Depo lisansları**, bir makinedeki bir depoya yetki veren imzalı dosyalardır. Plan limitlerini ve bir son kullanma tarihini taşırlar. Bkz. [Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations).

Plan limitleri paylaşılan paketteki tek bir tablodan gelir ve [fiyatlandırma sayfasındaki](/tr/pricing) lisans ve ekip hücrelerinin aynı tabloyla uyumlu olduğunu bir test doğrular. Enterprise, müşterinin ülkesindeki sertifikalı bir ortak veya doğrudan Rediacc tarafından satılır.

| Plan | Lisanslar | Makineler | Depo boyutu (GB) | Aylık kurulum | Kullanıcılar | Depolar | Makine başına CPU |
|---|---|---|---|---|---|---|---|
| Ücretsiz lisans | 1 | Sınırsız sayıda | 3 | 0 | 1 | 1 | 16 |
| Ücretsiz | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 ile {{limit:PROFESSIONAL.floatingMax}} arası | Lisans başına 5 | {{limit:PROFESSIONAL.repoSizeGb}} | Lisans başına {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 ile {{limit:BUSINESS.floatingMax}} arası | Lisans başına 5 | {{limit:BUSINESS.repoSizeGb}} | Lisans başına {{limit:BUSINESS.issuancesPerMonth}} | Sınır yok | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ve üzeri | Lisans başına 5 | {{limit:ENTERPRISE.repoSizeGb}} | Lisans başına {{limit:ENTERPRISE.issuancesPerMonth}} | Sınır yok | Sınır yok | Sınır yok |

Enterprise'ta depo boyutu ve aylık kurulum, bir Enterprise teklifinin yükseltebileceği varsayılan değerlerdir. Fiyatlar [fiyatlandırma sayfasındadır](/tr/pricing).

## Bir depo komutu nasıl lisanslanır

1. `rdc auth login` ile oturum açın.
2. `rdc repo create` veya `rdc repo up` gibi bir depo komutu çalıştırın.
3. Gereken lisans eksik veya süresi dolmuşsa `rdc` hesap sunucusundan yenisini ister.
4. `rdc`, imzalı lisansı makineye yazar; makine işlem sürmeden önce onu yerelde doğrular.

Lisans bulamayan ilk lisanslı işlem, etkileşimli bir terminalde bir yetkilendirme devri başlatır: CLI bir URL yazdırır, tarayıcıyı açmayı dener ve onaydan sonra bir kez yeniden dener. Etkileşimsiz ortamlar asla bir tarayıcıyı beklemez. Bunun yerine kapsamlı bir token gerekir:

```bash
printf '%s' "$REDIACC_TOKEN" | rdc auth login --token -
```

Ortamda `REDIACC_TOKEN` ve `REDIACC_ACCOUNT_SERVER` ayarlamak da çalışır. Token'ı otomasyonun ihtiyaç duyduğu işlemlerle kapsamlandırın. İş istasyonu ve sunucu ayrımı için bkz. [CLI ve sunucu ajanı](/tr/docs/cli-and-server-agent).

<a id="license-check"></a>

## Lisans denetimi ne gönderir

`rdc`, bir uygulama oluşturulduğunda, kopyalandığında, taşındığında veya geri yüklendiğinde hesap sunucusundan lisans ister. Makine lisansı kendisi yeniler: yaklaşık 30 günde bir, bir kopya için yaklaşık 4 günde bir. Hesapsız lisans 48 saatte bir yenilenir. Çalışan uygulamalar bu iletişime hiçbir zaman gerek duymaz.

| Gönderilen | Amaç | Saklama süresi |
|---|---|---|
| Bir makine kodu: donanım kimliğinin, sistem kimliğinin ve ağ kartı adreslerinin özeti | Lisansı makineye bağlamak ve makineleri saymak | Son kullanımdan sonra 13 ay |
| CPU sayısı | Planın makine boyutunu denetlemek | 400 gün |
| Uygulamanın ve aslının kimlikleri, asıl mı kopya mı olduğu ve istenen boyut | Doğru lisansı düzenlemek | Lisans geçmişinde uygulamanın son lisansından sonra 13 ay veya uygulama için bir kuruluş kaydedilmemişse geçmiş durduğu sürece. Gerisi 400 gün |
| Ait olduğu kuruluşla birlikte saklanan uygulama kimliği | Müşterinin kendi verilerini her zaman geri yüklemek ve kötüye kullanıma karşı korumak | Hesap var olduğu sürece, ardından 24 ay boyunca kimliğin hesap olmadan sağlama toplamı. Free License ile kimliğin bitiş tarihi yoktur: uygulama başına böyle bir lisans |
| Depolamanın kimliği | Lisansı ona bağlamak | 400 gün |
| Kubernetes gibi tek bir şifreli diskten oluşmayan uygulamalarda depolamanın türü, boyutu, değişiklik zamanı ve erişim hakları. Diğerlerinde şifreli diskin kimliği | Başka yerde kullanılan bir lisansı fark etmek | Saklanmaz |
| Oturum açılmış hesap | Kimin istediğini bilmek | 400 gün |
| İşin yeni mi yoksa geri yükleme mi olduğu ve hangi uygulamaya ait olduğu | Geri yükleme hiçbir zaman beklemez | Saklanmaz |
| `rdc`'nin bir yapay zekâ aracısı için çalışıp çalışmadığı | Makine, aracının makinesi olarak kaydedilir | Makine kadar |
| Yenilemede geçerli lisans veya tarihleri | Yenilemeyi kanıtlamak ve zamanı gelmeyeni atlamak | Saklanmaz |
| `rdc` sürümü | Çok eski sürümleri reddetmek | Saklanmaz. Free License için onayla birlikte 3 yıl |
| Yalnızca Free License için Koşulların kabulü ve kapalı ülkelerle ilgili beyan | Kanıt | Kabul 3 yıl, beyan yapıldığı yılın sonundan itibaren 5 yıl |

IP adresi bir lisansla birlikte saklanmaz. Free License için bu adresin anahtarla üretilmiş özeti 72 saat saklanır. Yeni bir lisansın orada mümkün olup olmadığına adresin ülkesi karar verir. Bu ülkeyi beyanla aynı süre boyunca saklarız. Bkz. [Kapalı ülkeler](/tr/docs/installation#closed-countries).

Lisans isteği makine ve uygulama adlarını veya dosya içeriklerini taşımaz. Bundan ayrı olarak `rdc`, kuruluşunuzun [etkinlik günlüğünü](/tr/docs/account-security-activity) yazar: makinenin ve uygulamanın adı, komut, sonucu ve bir hata metni. Bu kayıtlar üç ay saklanır. [Kendi hesap sunucunuzla](/tr/docs/on-premise) makineler yalnızca o sunucuyla konuşur.

## Ücretli planlar nasıl başlar, yenilenir ve biter

Ücretli planlar hemen başlar ve faturalandırılır. Ödeme 14 gün içinde yapılmalıdır; bundan yaklaşık 7 gün sonra fatura hâlâ ödenmemişse hesap daha önce ödenmiş olan plana, böyle bir plan yoksa ücretsiz bir plana döner. Hesap portalında bir yıllık sipariş veren ve bize hiç fatura ödememiş olan bir işletmenin ilk lisansı daha erken bir bitiş tarihiyle başlar; bu tarih sipariş sayfasında belirtilir. Ödeme, lisansa ilk günden itibaren tam süresini verir. Ücretli planların denemesi yoktur. Sertifikalı bir Rediacc iş ortağı, Enterprise'ı ciddi olarak düşünen bir müşteriye test lisansı verebilir: en fazla 10 makinede en fazla 30 gün, müşteri başına bir kez.

Aylık bir plan faturayla yenilenir. Bir sonraki ayın faturası, ödenmiş ayın bitiminden 14 gün önce gelir ve vadesi o ayın son günüdür. Kuruluş sahipleri ve yöneticiler e-postayla hatırlatma alır. Vade gününden itibaren portal da onlara kalan tutarı, banka bilgilerini ve planın değişeceği günü gösterir.

Bir işletmenin yıllık planı da faturayla yenilenir. 60 gün önce gelen e-posta bir sonraki yılın fiyatını bildirir. Fatura, ödenmiş yılın bitiminden 30 gün önce gelir ve vadesi o yılın son günüdür. Bir bireyin yıllık planı kendi yılının sonunda biter: yaklaşık bir ay önce bir e-posta gelir ve o andan itibaren aynı plan, ödenmiş günler kaybedilmeden yeniden sipariş edilebilir.

Hizmet Koşulları değiştiğinde ödenmiş bir plan, ödenmiş dönemin sonuna kadar kabul edilen sürümle devam eder. Bir sahip veya yönetici yeni sürümü kabul ettiğinde sonraki dönem faturalandırılır.

Ücretsiz plan (ücret alınmayan kayıtlı bir hesap) her yeni hesabın başladığı yerdir ve kalıcı tabandır. Ücretli bir abonelik iptalle veya ödenmemiş bir faturayla sona erdiğinde hesap buraya döner. Neyin ne zaman durduğu için bkz. [Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations).

Edge ve Stable kanallarında hesap, planlar ve limitler aynıdır. Bkz.[Sürüm Kanalları](/tr/docs/release-channels).

## Siparişler, fiyatlar ve KDV

Sipariş sayfası kimin sipariş verdiğini sorar: bir işletme, kamu kurumu veya başka bir kuruluş ya da bir birey. Sipariş düğmesinin üzerinde planı, lisans sayısını, fatura dönemini, fiyatı, KDV'yi ve planın ne zaman yenileneceğini veya biteceğini gösterir. Para birimini fatura ülkesi belirler: Avrupa Birliği, İzlanda, Lihtenştayn, Norveç, İsviçre, Birleşik Krallık, Andorra, Monako, San Marino ve Vatikan'da euro, diğer her yerde ABD doları. Bir ülkede birden fazla para birimi varsa, sipariş sayfası ve **Konum ve dil** menüsü seçim sunar. Bu durumda fiyat o para biriminin listesinden, KDV ise fatura ülkesinden gelir. Ödenmiş bir dönem para birimini korur. Faturalar banka havalesiyle ödenir.

| Kim sipariş veriyor | Gösterilen fiyat | Faturadaki KDV |
|---|---|---|
| Başka bir AB ülkesindeki işletme, KDV numarası doğrulanmış | KDV hariç | Yok, işletme kendisi beyan eder (ters yükleme) |
| AB dışındaki işletme | KDV hariç | Yok; ülkenin veya eyaletin yasası orada bir vergi gerektiriyorsa eklenir ve siparişten önce gösterilir |
| Diğer tüm işletmeler | KDV hariç | Eklenir ve siparişten önce gösterilir |
| AB'deki birey | KDV dahil toplam fiyat | Dahildir ve faturada gösterilir |
| AB dışındaki birey | Toplam fiyat | Varsa o ülkenin vergisi, faturada gösterilir |

Bireysel müşteriler Professional ve Business planlarını aylık veya yıllık sipariş edebilir. [Rediacc hangi ülkelerde sunuluyor](/tr/availability) sayfası, her ülke için şirketlerin ve bireysel müşterilerin ne sipariş edebileceğini ve bir şeyin neden henüz mümkün olmadığını gösterir. Enterprise, teklifler, yapay zekâ kredileri, Bakım Politikaları ve ücretli hizmetler yalnızca işletmeler ve diğer kuruluşlar içindir. [Fiyatlandırma sayfası](/tr/pricing), **Bireysel (KDV dahil)** altında her AB ülkesi için toplam fiyatı gösterir. O sayfada işletmeler için gösterilen fiyatlar KDV hariçtir.

Ek lisanslar veya Professional planından Business planına geçiş hemen geçerli olur. Yalnızca ödenmiş dönemin kalan günlerinin farkı faturalandırılır ve dönemin bitişi aynı kalır. Bu fatura ödenmezse yalnızca değişiklik geri alınır ve ödenmiş plan devam eder. Aylık faturalandırmadan yıllığa geçiş yeni bir dönem başlatır ve ödenmiş ayın kullanılmayan günleri yeni faturadan düşülür. Lisans sayısı, bir sonraki dönemden itibaren destek üzerinden azaltılabilir.

## İptal ve cayma

Ücretli bir plan istenildiği zaman iptal edilebilir. Ödenmiş dönemin sonuna kadar sürer ve başka fatura kesilmez. Üç yol vardır:

1. Kuruluş sahibi portalın abonelik sayfasında iptal eder (**/account/subscription**). Son güne kadar iptal orada geri alınabilir.
2. [Sözleşmeleri buradan feshet](/tr/cancel-contract) sayfası oturum açmadan çalışır. Web sitesinin her sayfasının altında bağlantısı vardır.
3. [contact@rediacc.com](mailto:contact@rediacc.com) adresine bir e-posta.

Portal ve sayfa, alındığını tarih ve saatiyle birlikte e-postayla hemen teyit eder. Sayfadaki bir beyandan sonra hesabın sahibi de beyanı yerine getiren düğmeli bir e-posta alır. Düğme kullanılmazsa işlemi bir kişi yapar ve beyan ulaştığı andan itibaren geçerlidir.

Bir birey ayrıca portalda veya [Sözleşmeden cay](/tr/withdraw-contract) sayfasında, gerekçe göstermeden 14 gün içinde bir siparişten cayabilir. Ödenen para 14 gün içinde banka havalesiyle geri gelir. Kullanım günleri yalnızca müşteri siparişte bu 14 gün bitmeden başlanmasını istediyse ücretlendirilir. Hesap daha sonra siparişten önceki plana sahip olur. Caymadan sonra aynı kişinin sonraki planı, ödemesi ulaştığında başlar.

## Lisansları denetleme ve yenileme

Abonelik durumunu ya da tek bir makinenin durumunu gösterin:

```bash
rdc plan status
rdc plan status -m <machine>
```

Bir makinedeki bir deponun lisansını yenileyin:

```bash
rdc plan refresh -m <machine> --repo <repo>
```

`--repo` referansı yerel `rdc` yapılandırmasında çözülmelidir. Makinede bulunan ama yapılandırmada olmayan bir depo başarısızlık olarak bildirilir. Yenileme durumu dahil kurulu lisans ayrıntıları için `rdc machine status <machine> --licenses` çalıştırın.

## Test lisansları

Hesap ayarlarının Test licenses sekmesi (**/account/eval-licenses**), kuruluşa, genellikle bir kavram kanıtı yürüten bir Rediacc partneri tarafından verilen test lisanslarını listeler. Her satır sürümü, veriliş tarihini, kalan günlerle son kullanma tarihini ve durumu gösterir. **İndir**, etkin bir test lisansının dosyasını kaydeder ve süre dolduktan sonra devre dışıdır. Sona erme kesin bir duruştur. E-posta uyarıları, [Portal Bildirimleri ve E-posta Bildirimleri](/tr/docs/portal-notifications) sayfasındaki test lisansı sona erme tercihini izler.

## Tavsiye et, kazan

Program açık olduğunda kurumsal müşteriler portalda **/account/refer** sayfasını bulur. Burada kişisel bir bağlantı ve paylaşılacak kısa bir metin vardır. Sayfa ödülü belirtir: bir faturadan indirim veya daha fazla depo; davet edilen de bir ödül alabilir. Kurallar ödülün ne zaman geleceğini ve bir sınır olup olmadığını söyler. Kişinin kendi hesapları veya şirketi için ve bir Rediacc ortağının tanıştırdığı kişi için ödül yoktur. Yeni davet edilen kişi önce bir kişi tarafından kontrol edilebilir.

Faturadan indirim iki şekilde işler. Davet edilen için bu, KDV'den önceki fiyatı düşüren bir indirimdir. Bağlantıyı paylaşan müşteri için bir ödüldür: KDV tam fiyat üzerinden hesaplanır ve ödül toplamdan düşülür. Fatura bunu toplamın altında gösterir. Ödül, ABD doları cinsinden bir tutardır. Euro cinsinden bir fatura aynı değeri, euro fiyat listesinin kuruyla euro olarak gösterir. Fatura daha küçükse kalan kısım kaybolur.

Rediacc'i bir ortaktan duyan müşteri, ortak kodunu abonelik sayfasında girebilir. Orada gösterilen süre her hesaptan değil, şirketin ilk kaydından başlar. Bu bir indirim kodu değildir.

## İlgili sayfalar

- [Makineler ve kümeler](/tr/docs/subscription-licensing-slots)
- [Her işlemin ihtiyaç duyduğu](/tr/docs/subscription-licensing-operations)
- [Makinelerde lisans yenileme](/tr/docs/subscription-licensing-renewal)
- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
- [Şirket İçi Kurulum](/tr/docs/on-premise)
