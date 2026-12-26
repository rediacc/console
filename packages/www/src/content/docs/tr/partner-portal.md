---
title: Partner Portalı
description: Bayi ortak sayfaları, yönlendirme programı, satış temsilcisi alanı, kazançlar ve liderlik tablosu.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: tr
sourceHash: "4b54a5a125460a9c"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner Portalı

Partner portalı, web portalının **/account/partner** altındaki, Rediacc partner programı üyelerine ayrılmış bölümüdür. Programa katılmayı, sertifika almayı, müşterileri ve test lisanslarını yönetmeyi ve anlaşma kaydetmeyi ve teklif oluşturmayı kapsar. Hem programa hem de normal bir hesaba ait olan kişi, oturum açarken birini seçer ve kenar çubuğundan geçiş yapabilir. Program dışındaki bir hesap, partner erişimi gerektiğini belirten bir bildirim görür. Müşteriler, anlaşmalar ve teklifler [Partner müşterileri, anlaşmalar ve teklifler](/tr/docs/partner-portal-customers) sayfasında anlatılır.

Yönlendirme programının ve satış temsilcisi rolünün **/account/partner-program** altında kendi sayfaları vardır; bunlar [Yönlendirme programına katılma](#join-the-referral-program) başlığından itibaren anlatılır. Bu sayfalar program açık olduğunda görünür.

## Programa katılma

1. Davet e-postasındaki bağlantıyı açın. Bu sizi **/account/partner/invite/accept** sayfasına götürür.
2. Bağlantı partner kuruluşuna katılır ve portala devam eder.

Token'ı olmayan, süresi dolmuş veya zaten kullanılmış bir bağlantı bir açıklama gösterir. Bir partner yöneticisi yeni bir davet gönderebilir. Bu davet bayi programına aittir. Yönlendirme programına portalın içinden katılınır.

## Panel, ekip ve profil

| Sayfa | Yol | Kullanım |
|---|---|---|
| Dashboard | `/account/partner` | Sonraki kademenin gereksinimleriyle kademe ilerlemesi, sertifikalar 30 gün içinde sona erecekse uyarı, son anlaşmalar, başarılar ve alıştırma serisi |
| Team | `/account/partner/team` | Üyeler ve bekleyen davetler. Partner yöneticileri iş e-postasıyla **Üye davet et** yapabilir, bir üyeyi **Kaldır** edebilir ve bir daveti **İptal** edebilir. Diğer üyeler yalnızca listeyi görür |
| Public profile | `/account/partner/profile` | Herkese açık Find a partner dizinindeki kayıt. Listelenmek isteğe bağlıdır. Alanlar görünen ad, açıklama, logo URL'si, ülkeler, diller ve hizmetlerdir. **Kaydı kaydet** bunları saklar |
| Agreement | `/account/partner/agreement` | Okumak, imzalamak ve indirmek için İngilizce ve Almanca bayi sözleşmesi. Sayfa, Rediacc açtığında görünür. Yalnızca kuruluşun sahibi veya bir yöneticisi imzalayabilir ve imza olmadan hiçbir şey sona ermez |

Bir yönetici her kaydı onaylar ve herhangi bir herkese açık alanı değiştirmek kaydı yeniden onaya gönderir. Yalnızca bir partner yöneticisi düzenleyebilir.

## Sertifika alma

1. **/account/partner/study** sayfasını açın. Üç parkur (satış, teknik ve kümeleme) modül dizileridir.
2. Bir modülü açın. Dersi etkileşimli etkinlikler içerir ve **Tamamlandı olarak işaretle**, her etkinlik denendikten sonra açılır.
3. Bir parkurun modülleri bittiğinde sonraki adım **Sınava gir** olur.
4. **/account/partner/exam/:track** sayfasını açın ve **Sınava başla** öğesini seçin. Sınav 30 dakikada 20 sorudur. **Sınavı gönder** puanlar.
5. 10 veya daha yüksek puan geçer ve standart bir sertifika verir. 17 veya daha yüksek puan Pro sertifikasını verir. Kaçırıldığında sonuç görünümü yeniden bakılacak modülleri önerir.

**/account/partner/drill** adresindeki günlük alıştırma, zamanlayıcısız günde beş sorudur. Yanlış cevabın bedeli yoktur, her cevap bir açıklama gösterir ve özet mevcut ve en uzun serileri gösterir.

## Sertifikalar

**/account/partner/certificates** sayfası sertifikaları numara, sahip, parkur, tarihler ve durumla listeler. **PDF indir** birini kaydeder ve **Doğrulama bağlantısını kopyala** herkesin açabileceği bir bağlantı verir. Yenileme tarihleri panel uyarılarını yönlendirir.

**/account/verify** adresindeki herkese açık sayfa bir sertifika numarasını denetler ve **/account/verify/:certificateNumber** sonucu doğrudan açar. Oturum açmak gerekmez. Sahibi, parkuru, programı, durumu ve tarihleri gösterir ya da numaranın bulunamadığını belirtir.

## Satış desteği

**/account/partner/enablement** adresindeki dizin, konuşma noktalarını ve rehberleri toplar: Rediacc nedir, asansör konuşması, temel yetenekler, ilk görüşme rehberi, itiraz yönetimi, rekabetçi konumlandırma, çözüm seçici, ürün ve hizmet ayrımı ve fiyatlandırma açıklaması. Her konu **/account/partner/enablement/:slug** adresinde açılır.

## Yönlendirme programına katılma

Program açık olduğunda bir kuruluş **/account/partner-program/join** sayfasından yönlendirme ortağı olabilir. Yalnızca kuruluşun sahibi veya yöneticisi başvurabilir. Sayfa beş adımda ilerler:

1. **Ülke**: işletmenin kayıtlı olduğu ülke ve ortak olarak işin çoğunlukla yapıldığı ülke ile işletme türü, serbest çalışan veya şirket. İki ülke de açık olmalıdır. Biri açık değilse sayfa bunu belirtir ve hiçbir şey kaydedilmez. Bazı ülkeler bir onay veya sicil numarası ister. Sayfa orada neyin geçerli olduğunu gösterir ve yanıtlar sözleşmenin parçası olur.
2. **Şirket**: ad, web sitesi ve bir KDV numarası ya da sicil numarası.
3. `Ne kazanırsınız`: ücret tablosu, ek prim, üst sınır ve tek sayfalık kurallar, geçerli tutarlarla.
4. **Kurallar**: gerektiği kadar tekrar denenebilen beş kısa soru.
5. **Sözleşme**: ad, görev unvanı ve imza yetkisinin onayı. Portal önce kimlik doğrulaması isteyebilir.

Sözleşmenin İngilizce ve Almanca metni vardır; bir seçici birini veya diğerini gösterir. İkisi birlikte imzalanır ve tek bir PDF'te yer alır. İngilizce metin geçerlidir. Almanca metin ortak için daha iyiyse ortak ona dayanabilir. İmzanın yanında sözleşmenin parçası olmayan bir soru bulunur: [liderlik tablosu](#leaderboard-and-leaving-it) bir ad gösterebilir mi? Hiçbir yanıt önceden seçili değildir; Evet ile de Hayır ile de imzalanabilir.

Bir başvuru bekleyebilir; örneğin bir kişinin incelemesini, boş bir ortaklık yerini veya KDV kontrolünü. Sayfa nedeni ve sonraki adımı gösterir. Reddedilen başvuruda inceleyen kişinin yazdığı ve yeniden başvurunun ne zaman mümkün olduğu görünür. İmzadan sonra bir karşılama sayfası kişisel bağlantıyı ve kodu gösterir ve imzalı sözleşmeyi sunar. Sözleşmesi sona eren bir ortak ana sayfadan yeniden katılabilir. Kontroller yeniden yapılır; önceki sözleşmeyi Rediacc sona erdirdiyse veya geçmişe bakılması gerekiyorsa önce bir kişi karar verir.

## Yönlendirme ana sayfası ve bağlantı

**/account/partner-program** sayfası yönlendirme ortağının ana sayfasıdır. Kişisel bağlantıyı ve kodu kopyalama düğmeleriyle, ayrıca gönderenin ücret aldığını açıkça söyleyen hazır bir mesajı gösterir. Ortak, bağlantıyı veya kodu paylaştığı her yerde bunu belirtir; izinsiz e-posta göndermez, soğuk arama yapmaz. Bu sayfayı yalnızca kuruluşun sahibi veya yöneticisi görür. Ücretler, bildirim süresi ve ödeme kuralları imzalanan sözleşme sürümünden gelir; bu yüzden yeni tutarlar bir ortağa ancak yeni bir imzadan sonra uygulanır. Sayfadaki bir bant bu imzayı ister ve imzalı kopyalar buradan indirilebilir.

Bir işletme, bağlantı üzerinden kaydolduğunda veya kodu abonelik sayfasında girdiğinde sayılır. Kod, o şirketin ilk kaydından başlayarak sayılan ve orada gösterilen süre içinde ve yalnızca şirketin ilk ödemesinden önce kabul edilir. Birden fazla hesabı olsa da, örneğin aynı sahip, aynı iş e-postası alan adı veya aynı KDV numarası varsa bir şirket tek müşteri sayılır. İki ortak aynı şirketi tanıştırırsa önceki tanıştırma sayılır. Müşteri, ortağın adını içeren bir bildirim görür. Tanıştırma listesi durumu ve o ana kadarki ücreti, müşterinin özel bilgileri olmadan gösterir.

| Durum | Anlamı |
|---|---|
| Kaydoldu | Müşterinin hesabı var. Henüz kazanç yok |
| Satın aldı | Bir sipariş var. Ücret ödemeyi izler |
| Ödüyor | Müşteri taksitle ödüyor ve ücret her ödemeyle artıyor |
| Ödendi | Müşteri ödedi |
| Sayılmadı | Ücret yok. Satır nedeni yazar, örneğin başka bir ortağın önce gelmesi |

Duraklatılan veya sona eren ortak hesabı listesini korur; sayfa bunun bağlantı için ne anlama geldiğini açıklar.

Bazı tanıştırmalar ücret getiremez, çünkü ortağın müşteriye karşı da bir yükümlülüğü vardır. Bu yüzden sayfa ilk ödemeden önce birkaç soru sorar; örneğin ortağın bir müşteride satın almaya karar verip vermediğini veya ona ücretli danışmanlık yapıp yapmadığını. Evet yanıtı bir suçlama değildir. Bir kişi bunu inceler ve ortakla konuşur. Bir şey değişirse sorular yeniden yanıtlanabilir. Sayfa yılda bir kez, iş gelirinin çoğunun Rediacc'ten gelip gelmediğini de sorar. Bu yanıt yüzünden hiçbir ücret kaybolmaz.

## Kazançlar ve ekstreler

**/account/partner-program/earnings** sayfası kazanılanı, sonraki ekstreye gireceği, devredeni ve ödeneni, sonraki ekstrenin tarihiyle birlikte gösterir. Her ay için bir ekstre vardır ve para en geç sonraki ayın son gününde gelir. Her ekstre görüntülenebilir veya PDF olarak indirilebilir; bir düzeltme nedeniyle birlikte listelenir.

Ücretler ABD doları olarak hesaplanır ve avro olarak ödenir. Ekstre, kendi gününden önceki son Avrupa Merkez Bankası kurunu kullanır. Bundan sonra avro tutarı değişmez.

Yönlendirme ortağı için sayfada belirtilen en küçük ödemenin altındaki tutar devreder ve kaybolmaz. Yılda en az bir kez aralık ayı ekstresiyle, ortak sayfada isterse sonraki ekstreyle ödenir. Satış temsilcisi için en küçük tutar yoktur.

Bir müşteri parasını geri aldığında yönlendirme ortağının ücreti düşebilir. Bir müşteri için ücret, Rediacc'te kalan paranın sabit bir payını hiçbir zaman aşmaz. Bu pay sözleşmede yazar ve küçük bir iade çoğu zaman hiçbir şeyi değiştirmez. Ekstre alınan, iade edilen ve kalan tutarı, ayrıca ücretin bu durumda en çok ne kadar olabileceğini gösterir. Satış temsilcisinin komisyonu yalnızca iadenin nedeni Rediacc'ten kaynaklanmadığında düşer.

Ortak **Kendi faturalarımı göndermek istiyorum** seçmedikçe her ekstre aynı zamanda faturadır. Seçerse, sonraki ekstreden itibaren faturayı PDF olarak contact@rediacc.com adresine gönderir ve numarasını ekstre sayfasına girer. Ödeme bu numarayı bekler.

Bir ekstredeki **Bir yanlışlık var**, orada gösterilen tarihe kadar ve ödemeden sonra da bir kişiye kısa bir mesaj gönderir. Ekstredeki tutarın ödenmesini durdurmaz. Yalnızca sorulan kısım yanıtı bekler.

**Faturaya itiraz et** başka bir şeydir ve yanlış bir tutar için gerekmez. Yasa, ortağın ekstreye fatura olarak itiraz etmesine izin verir. Belge o anda fatura olmaktan çıkar ve bu, sayfadan geri alınamaz. Tutar yine ödenir. Ortak kendi faturasını düzenler ve numarasını ekstre sayfasına girer.

## Vergi ve ödeme bilgileri

Kazançlar sayfasındaki bir kart yasal adı, adresi ve ülkeyi, KDV veya vergi numarasını, KDV uygulanıp uygulanmadığını, hesap sahibini, IBAN'ı ve isteğe bağlı BIC kodunu tutar. Ödeme için bu bilgiler eksiksiz olmalıdır. Kaydederken kimlik doğrulaması istenir. Sonrasında vergi numarası ile IBAN'ın yalnızca son dört karakteri görünür; boş bırakılan alan kayıtlı değeri korur. Banka hesabı veya hesap sahibindeki her değişiklik, kuruluşun sahiplerine ve yöneticilerine de e-posta gönderir.

Banka hesabı iş ortağının kendi adına veya şirketinin adına olmalıdır. Başka bir ada ait hesaba önce Rediacc'ten bir kişi bakar ve iş ortağı bir e-posta alır. Para iş ortağının olarak kalır. Yeni bir hesaba ilk ödeme en az iki, en fazla yedi gün bekler ve ödemeden önce Rediacc iş ortağını arar. Bu, iş ortağının parasını korur.

## Hesaplayıcı

**/account/partner-program/calculator** sayfası bir siparişin ne kazandırdığını gösterir. Plan, lisans sayısı, aylık veya yıllık faturalama ve isteğe bağlı indirim girilir. Sonuç ilk yılın fiyatını, ücreti ve siparişin ödeyebileceği en yüksek tutarı verir. Yönlendirme ortağı ek prim basamaklarını da görür. İki rolü olan ortak hangisini göreceğini seçer. Bayiler kendi tekliflerini teklif oluşturucuda hazırlar. İmza atmış bir ortak, imzaladığı sürümün tutarlarını görür. Tanıştırılan bir müşterinin büyük siparişini Rediacc doğrudan satar ve bir bayi müşteriyi daha önce kaydetmediyse en yüksek ücret ödenir.

## Satış temsilcileri

Satış temsilcileri davetle katılır. **/account/partner-program/agent** sayfası o anki adımı gösterir:

1. **Başvuru**: çalışan sayısı ve bunun nerede görülebileceği, giriş yolu (müşterileri ödeme yapmış yönlendirme ortağı veya köklü bir şirket), soruları ile iki ülke, şirket bilgileri, deneyimle ilgili birkaç soru ve referanslar. Temsilciler en az 3 çalışanı olan şirketlerdir. Daha küçük bir işletme yönlendirme programının yolunu görür ve hiçbir şey kaydedilmez. Her başvuruyu bir kişi okur.
2. [Görüşmeyi](#agent-interview) yapmak.
3. Daveti gösterilen tarihten önce, sözleşmeyi okuyup imzalayarak kabul etmek. Ardından Rediacc imzalar ve PDF indirilebilir. İki dil ve ad sorusu [yönlendirme programındaki](#join-the-referral-program) gibi çalışır.

Etkin bir temsilci kişisel bağlantı ve kod kartını, kazançlarını, ekstre ve hesaplayıcı bağlantılarını, müşterilerini, müşterilerle konuşmadan önce okunacak materyali ve sözleşmeyi görür. İmzalı kopyalar indirilebilir. Yılda bir kez kısa bir beyan, işin hâlâ bağımsız yürütüldüğünü doğrular. Sözleşmenin yeni sürümü okunup imzalanmak üzere sunulur.

Bazen bir müşteri temsilcinin çalışmasıyla gelir, ama bağlantı veya kod kullanmaz ya da başkalarının da katkısı olur. Temsilci bu müşteriyi aynı sayfadan bildirebilir; bu, sözleşme bittikten sonra da mümkündür. Müşterinin adı, hesabın e-posta adresi, ilk temasın günü ve temsilcinin ne yaptığı sorulur. Temsilci, bildirimi göndermeden önce müşterideki ilgili kişiye haber verir. Bir kişi karar verir ve nedenini yazar. Müşteri başka bir ortaktaysa temsilci bir pay alabilir.

## Temsilci görüşmesi

**/account/partner-program/interview** sayfası davet edilen aday içindir ve temsilci sayfası buraya bağlanır. Karşılama sayfası süreci anlatır; herhangi bir sorudan önce bir onay metni gelir. Yanıtlar sözlü veya yazılı olabilir. İki yol da aynı soruları kullanır ve eşit sayılır.

Sözlü görüşmede adayla bir insan değil, bir yapay zekâ konuşur. Önce mikrofon denenir; görüşme istendiği anda durdurulup yazılı sürdürülebilir. Yazılı taslak yazılırken kaydedilir ve gönderilen yanıtlar değiştirilemez.

Yanıtları bir kişi okur ve karar verir. Puan yoktur. Yanıtlar sayfada gösterilen tarihe kadar metin olarak saklanır, ses saklanmaz. Aynı sayfadan indirilebilir veya silinebilir. Başvuru hakkında henüz karar verilmediyse başvuru yeniden bir kişinin önüne gelir ve bu kişi adayı yeni bir görüşmeye davet edebilir. Sözlü görüşmeden sonra aday yazıya geçirilen metni okuyabilir ve karara kadar metindeki yanlışları bildirebilir.

## Fesih bildirimi

İmzalı bir sözleşmeyi taraflardan her biri sona erdirebilir. Sahip veya yönetici, yönlendirme ana sayfasında ya da temsilci sayfasında **Fesih bildir** ile portaldan bildirim verir. Portal önce bitiş tarihini gösterir ve kimlik doğrulaması isteyebilir. Mektup veya e-postayla verilen bildirim de geçerlidir ve Rediacc'ten bir kişi bunu kaydeder. Bitiş tarihine kadar her şey eskisi gibi sürer. Bildirim süresi ve sonrasındaki kurallar, PDF olarak erişilebilir kalan sözleşmenin içindedir. Bildirimi kendisi veren bir satış temsilcisi sözleşme sonundaki bir ödemeyi kaybedebilir; o maddeyi önceden okumakta yarar vardır.

Sona erdikten sonra bağlantı ve kod yeni müşteri saymaz, tanıştırma listesi görünür kalır ve kazanılan ücretler korunur. Daha sonra geri dönmek mümkündür; bazen önce bir kişi karar verir.

Sözleşme sürerken, ödenmemiş para varken veya tanıştırılan bir müşteri hâlâ ücret kazandırabilecekken hesap kapatılamaz. Yönlendirme sözleşmesi bittikten sonra sahip bu ücretleri bekleyebilir ya da onlardan vazgeçip hesabı hemen kapatabilir. Vazgeçme geri alınamaz. Satış temsilcisinin komisyonundan vazgeçilemez; bu yüzden o hesap, komisyon doğma ihtimali bitene kadar açık kalır.

## Liderlik tablosu ve ayrılma

**/account/partner-program/leaderboard** sayfası kişisel ilerlemeyi ve rozetleri gösterir. Yeterli ortak katıldığında bir karşılaştırma, ardından ortak kilometre taşları, daha sonra da her biri bir müşteri aralığıyla ilk on ortak eklenir. Bir ad yalnızca ortak evet dediyse görünür. Diğerleri "İş ortağı" olarak görünür. Bu liste ancak önizlemeli bir ön bildirimden sonra başlar. Sayfa hiçbir zaman para veya müşterilerin kim olduğunu göstermez.

Ad sorusu imza sırasında gelir. Gösterilecek adı ortak seçer; bu ad işletme adından farklı olabilir. Yanıt bu sayfada istendiği zaman tek tıkla değiştirilebilir ve sözleşmede veya ödemede hiçbir şeyi değiştirmez. Rediacc'ten bir kişi, örneğin başka bir işletmeye ait olan bir adı geri alabilir. Sayfa o zaman nedeni gösterir ve ortak başka bir ad seçebilir.

**Sıralamadan ayrıl** bir ortağı hemen ve istediği zaman diğerlerinin gördüğü listeden çıkarır. Sözleşme ve ücretler aynı kalır, **Geri dön** yeniden katılır.

## Ortak sohbeti

**/account/partner-program/chat** sayfasında bir yapay zekâ, ürün ve ortaklık programıyla ilgili soruları herkese açık belgelerden ve satış kılavuzlarından, kaynak bağlantılarıyla yanıtlar. Yanılabilir; bağlantılı sayfaları kontrol etmekte yarar vardır. Sorular İngilizce en iyi sonucu verir. Müşteri adları ve gizli bilgiler sohbete yazılmaz; sayfa metnin nasıl işlendiğini belirtir. Sohbet etkin ortaklar içindir.

## Tavsiye et, kazan

**/account/refer** sayfası kurumsal müşteriler içindir. Etkin bir ortak bunun yerine ortak bağlantısını paylaşır. [Abonelik ve lisanslama](/tr/docs/subscription-licensing#refer-and-earn) sayfasında anlatılır.

## İlgili sayfalar

- [Partner müşterileri, anlaşmalar ve teklifler](/tr/docs/partner-portal-customers)
- [Partner yönetimi](/tr/docs/admin-portal-partners)
- [Abonelik ve Lisanslama](/tr/docs/subscription-licensing)
