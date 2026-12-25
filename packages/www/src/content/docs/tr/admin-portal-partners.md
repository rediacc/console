---
title: Partner Yönetimi
description: Kök yöneticilerin partnerleri, başvuruları, anlaşmaları, teklifleri, sertifikaları, sınavları ve test lisanslarını nasıl yönettiği.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: tr
sourceHash: "71e49d883362ae99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner Yönetimi

**/account/admin** altındaki bu yalnızca kök yöneticilere açık sayfalar partner programını yürütür. Partner tarafı [Partner Portalı](/en/docs/partner-portal) sayfasında anlatılır.

## Partnerler ve başvurular

| Sayfa | Yol | Kullanım |
|---|---|---|
| Partners | `/account/admin/partners` | Etkin partnerlerin listesi: şirket, kademe ve katılım tarihi. Kademeye ve duruma göre filtreleyin |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, askıya alma ve yeniden etkinleştirme, herkese açık dizin kaydını onaylama, test lisansı limitlerini geçersiz kılma, uyumluluk kontrol listesi, üyeler, sertifikalar ve anlaşmalar |
| Applications | `/account/admin/partner-applications` | Katılım taleplerinin kuyruğu. **Review** ayrıntıları gösterir. **Approve** partner kuruluşunu oluşturur ve bir oturum açma bağlantısını e-postayla gönderir. **Reject** için başvurucunun göreceği bir gerekçe gerekir |

Silver veya üstü bir kademede iki geçerli sertifika yoksa etkin kademe Registered'a düşer.

Bir partner, son 12 aydaki ödenmiş siparişleri ve geçerli sertifikalarıyla daha yüksek bir seviyeye ulaşır. Liste ve partner sayfası, kimin bir seviyeye ulaştığını ve kimin kendi seviyesinin tutarının altında olduğunu gösterir. Kararı bir kişi verir. Ulaşılanın üzerindeki bir seviye gerekçe ister; daha düşük bir seviye ancak bayi sözleşmesindeki bildirim süresinden sonra başlar. Partner bir e-posta alır ve bu tarihten önce tutara yeniden ulaşırsa seviyesini korur.

## Anlaşmalar ve teklifler

| Sayfa | Yol | Kullanım |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Kayıtlı anlaşma kuyruğu. Birden fazla partnerin kaydettiği bir alan adı çakışma olarak işaretlenir. **Approve** 90 günlük koruma süresini başlatır. **Reject** için bir gerekçe gerekir. Düzenlenmiş bir teklif, gerektiğinde **Grant manually** ile birlikte tanım durumunu gösterir. Müşteriyi başka bir kayıt tutarken onay reddedilir. |
| Quotes | `/account/admin/partner-quotes` | Partnerler genelinde düzenlenen teklifler, geçerlilik ve durumla birlikte. Müşterinin fiyatı ve partnerin marjı hiçbir zaman gösterilmez. Müşteri yalnızca kayıtlı bir anlaşma varsa görünür. Partnere ve lisansın verilip verilmediğine göre filtreleyin |
| Quote detail | `/account/admin/partner-quotes/:id` | Partnerin ne sipariş ettiği ve Rediacc'e ne ödediği, bağlı anlaşma ve müşteri. Kayıtlı bir anlaşma yoksa müşterinin adı ancak bir gerekçe yazıldıktan sonra açılır ve gerekçe kaydedilir |

Teklif ayrıntı sayfasında **Record payment and grant license**, ödeme geldikten sonra müşterinin aboneliğini teklifteki sürüme yükseltir. Bu işlem geri alınamaz ve etkin bir test lisansının yerini alır.

## Dahil hizmetler

`/account/admin/partner-quotes/:id` adresindeki teklif sayfası, teklifin dahil hizmetlerini listeler. Bunları Rediacc sunar ya da sertifikalı bir partnerle sabit bir ücret üzerinde anlaşır:

1. Bir partnerin isteğini yanıtlayın veya bir partner seçip **Bu partnere sor** seçeneğine tıklayın. Diğer tarafın kabul etmesi gerekir.
2. Müşteri hizmeti yazılı olarak onayladığında **Müşteri onayladı** seçeneğini seçin, günü ve onayın nerede olduğunu kaydedin.
3. Partnerin faturası bankadan ödendiğinde **Fatura ödendi** seçeneğini seçin, günü ve banka referansını kaydedin. Portal para göndermez.

**Geri al**, partner hizmeti sunmadığında anlaşmayı sona erdirir. O zaman hizmeti Rediacc sunar ya da başka bir partnere sorulur. İstekler, ödenecek faturalar ve geciken hizmetler `/account/admin/partner-quotes` sayfasının üstünde yer alır.

## Sertifikasyon

| Sayfa | Yol | Kullanım |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Sınav sorularını parkura, konuya ve zorluğa göre; seçenekler, doğru cevap ve açıklamayla oluşturun ve düzenleyin. **Deactivate** bir soruyu yeni sınavlardan çıkarır, önceki denemelerin çözülebilir kalmasını sağlar |
| Certificates | `/account/admin/certificates` | Partnerler genelindeki sertifikalar; partnere göre filtrelenebilir. **Revoke** bir sertifikayı hemen geri alır |
| Catalog versions | `/account/admin/catalog-versions` | Yayımlanmış teklif oluşturucu katalogları. **View** bir sürümü gösterir. Yeni bir sürümü JSON'unu yapıştırarak yayımlayın; kaydedilmeden önce doğrulanır |

## Test lisansı denetimi

**/account/admin/evals** sayfası, partnerlerin verdiği test lisanslarını partner, müşteri, plan, veriliş ve bitiş tarihleriyle listeler. Duruma ve yedi gün içinde sona erecek lisanslara göre filtreleyin. **Revoke** bir test lisansını sonlandırır, müşterinin aboneliğini askıya alır ve partnerin test lisansı haklarından birini serbest bırakır.

## Ortaklık programının işletilmesi

**/account/admin/partner-program** sayfası yönlendirme programını ve satış temsilcisi rolünü yönetir. Bugünün dosyaları, ortaklar, temsilciler, para, ayarlar, anahtarlar ve sözleşmeler için sekmeleri vardır. Her bölüm, işletmeci açana kadar kapalıdır; bir sekme hangi anahtarın gerektiğini söyler.

## Bugünün listesi

**Today** sekmesi bir kişiyi bekleyen dosyaları listeler. Her karar bir gerekçe ister; yanıt olumsuzsa ortak bunu okuyabilir. Reddedilen başvurana yeniden başvurma izni verilebilir.

| Dosya | Karar |
|---|---|
| Katılmak istiyor | Şirketi onaylamak veya reddetmek |
| İlk ödeme | İlk ödemeden önce her ortağa bir bakış |
| Temsilci adayı | Görüşmeye davet etmek veya reddetmek |
| Temsilcinin yıllık yanıtları | Kabul etmek veya kabul edilmediğini kaydetmek |
| Ortağı askıya alma | Askıya almak veya etkin tutmak |
| Bekletilen ödeme | Serbest bırakmak veya bekletmeye devam etmek |
| Ekstreyle ilgili soru | Ortak haklı veya ekstre doğru. Ekstredeki tutar her iki durumda da zamanında ödenir |
| Faturaya itiraz | Kimin haklı olduğunu kaydetmek. Belge artık fatura değildir, ortak kendi faturasını gönderir ve tutar yine ödenir |
| KDV belirsiz veya AB küçük işletme numarası | Eksik bilgiyi netleştirmek veya numarayı kontrol etmek |
| Sıfırın altındaki bakiye | Parayı ortaktan istemek veya sonraki ücretlerden düşmek |
| Tavsiye ödülü | İki hesap da aynı internet adresinden kaydolduğunda ödülü verip vermemek |
| Temsilci bir müşteri bildiriyor | Müşteriyi temsilci için saymak veya saymamak. Müşteri başka bir ortaktaysa önce ikisine sormak ve payı seçmek |
| Bir duraklatma yakında bitiyor | Duraklatmayı bitirmek veya şimdilik sürdürmek |
| Çıkar çatışması | Ortakla konuşmak, ardından ücrete izin vermek veya parayı bekletmek |
| Gelirinin çoğu Rediacc'ten | Sözleşmenin hâlâ uygun olup olmadığını kaydetmek. Ortak hiçbir ücret kaybetmez |
| Bir ortağın müşterisinin ödemesi veya iadesi | Bir sorun olup olmadığını kaydetmek. Kendiliğinden başka bir şey olmaz |
| Bir ülkenin yükümlülüğü | Tamam veya çözülmedi olarak kaydedin. Hiçbir ödeme bunu beklemez |
| Taşınma veya değişen bilgiler | Yeni ülkeleri ve yanıtları işleyin veya eskileri bırakın. Hiçbir şey kendiliğinden sona ermez |
| Bu banka hesabı kimin? | Hesaba ödemeye izin verin veya başka bir hesap isteyin. Karardan önce oraya para gitmez |

## Program ortakları ve temsilciler

**Partners** sekmesi ortakları rol, durum, sözleşme sürümü, tanıştırmalar ve henüz ödenmemiş ücretlerle listeler ve etkin ortak sınırını gösterir. Her satırda **Suspend**, **End the suspension**, **End the agreement** ve **A customer forgot the code** bulunur. Askıdaki bir ortağın bağlantısı yeni müşteri saymaz, kazanılmış para ise ödenmeye devam eder. Askıyı kaldırırken ara sırasında yapılan kayıtlar sayılabilir. Sözleşme, mektup veya e-postayla gelen bildirimler dahil bildirim süresi sonunda, ağır bir neden varsa hemen biter. Unutulan bir kod kayıt gününden itibaren sayılır; bu yüzden önce müşteriye kimin getirdiği sorulmalıdır. Askının bir azami süresi vardır; **Today** sekmesindeki bir dosya süre dolmadan bunu sorar.

**Agents** sekmesi başvuruları ve yanıtları gösterir. Bir kart neyin kontrol edildiğini gösterir: 10 veya daha fazla çalışanla ve açık nokta yoksa tek tıklama kalır; 3 ile 9 arasında önce açık noktalar gelir. Her zaman bir kişi karar verir. **Invite**, daveti yalnızca rezerv sözleşme bitiminde doğabilecek ödemeyi karşılıyorsa gönderir.

## Para ve rezerv

**Money** sekmesi ödemeleri kaydeder, ödeme göndermez. Önce bankadan havale yapılır, ardından **Mark as paid** tarihi ve banka referansını kaydeder. Banka hesabı burada gösterilebilir ve her bakış kayda geçer. Değişen bir hesap, önceden bilinen bir telefon veya adresle ortaktan doğrulanır. **Recorded by mistake**, yalnızca para bankadan çıkmadıysa kaydı geri alır; sonraki bir ekstre çıktıktan sonra geri alınamaz. **Correct an amount** ile **Count a customer of another region for a partner** ortağın sonraki ekstresine bir satır ekler. Sekme ayrıca ücret için bir bilgisi eksik olan ödenmiş faturaları ve geri alınabilen arkadaş daveti ödüllerini listeler. Temsilci rezervi ayrılan, gereken ve serbest tutarı gösterir; kayıt para taşındıktan sonra girilir. Bir müşterinin kimliği girildiğinde sekme o müşterinin yönlendirme bağlantısını da gösterir. Bağlantı, koşullar ihlal edildiğinde kapatılabilir ve yeniden açılabilir. Karara bağlanan bir dosya anlaşmazlık var olarak işaretlenebilir ve işaret kaldırılana kadar saklanır.

Avro tutarı, ekstredeki Avrupa Merkez Bankası kuruyla hesaplanan ve ekstrede yazan tutardır. Kur her gün okunur ve eksik bir kur elle girilebilir. **Hold** bir ödemeyi bekletir ve ortak nedenini okur. Sekme, ortaklardan geri istenen parayı ve KDV beyanı için yurt dışındaki ortaklara ödenen ücretleri de gösterir. Müşteriye yapılan iade [faturalar sayfasında](/tr/docs/admin-portal#invoices) kaydedilir ve ücret kendiliğinden buna uyar.

Ödemeler yalnızca iş ortağının kendi adına veya şirketinin adına olan bir hesaba gider. Hesap sahibi bildiğimiz adlardan hiçbiri değilse ödemeler, **Bugün** sekmesindeki **Bu banka hesabı kimin?** vakasını karara bağlayana kadar bekler. Daha önce ödeme yapılmış eski bir hesap kullanılmaya devam edebilir. İki iş ortağında aynı hesabın olması da bir vaka açar ve hiçbiri diğerinden haberdar edilmez. Yeni bir hesaba ilk ödeme en fazla yedi gün, en geç ödemenin vadesi gelene kadar, ancak değişiklikten sonra her zaman en az iki gün bekler ve iş ortağının aranmasını gerektirir; bu arama sekmede kaydedilir. O zamana kadar yeni hesap gösterilmez.

## Program ayarları

**Settings** sekmesi önce yazılı koşullardan 1. sürümü yükler. Kuralları okunan ülkeler bu sürümde kendi koşullarıyla açıktır. Sonraki her değişiklik hemen veya ileri bir tarihte başlayan yeni bir sürümdür ve geçmiş eskileri saklar. Kazanılmış tutarlar değişmez. Bir ülke, kuralları resmi metinden okunduktan sonra tarih, okuyan kişi, bağlantı ve kimlerin katılabileceği kaydedilerek açılır. Ortak, imzaladığı sözleşme sürümünün taşıdığı ayarları korur. Yeni tutarlar veya bildirim süreleri ortaklara yalnızca yeni bir sözleşmeyle ulaşır ve ayarlar yayımlanan metinden farklı olduğu sürece **Agreements** sekmesi uyarır.

## Anahtarlar

Açmadan önce nelerin hazır olması gerektiği gösterilir. Kapatma hemen etkili olur ve hiçbir şeyi silmez. Liderlik tablosu da buradan duraklatılabilir. Aynı sekmedeki geçmiş, hangi bölümü kimin açıp kapattığını gösterir. Liderlik tablosu açıkken sekme, ortakların gösterilmesine izin verdiği adları da listeler. **Take back** bir adı, örneğin başka bir işletmeye ait olanı, hemen kaldırır. Ortak nedeni okur, "İş ortağı" olarak görünür ve başka bir ad seçebilir.

| Anahtar | Neyi açar |
|---|---|
| Joining | Yönlendirme ortağı başvuruları |
| Signing | Sözleşme imzaları |
| Sales agents | Temsilci başvuruları, davetleri ve sözleşmeleri |
| Reseller agreement | Bayilerin portalda okuyup imzaladığı sözleşme |
| Calculators | Ödeme hesaplayıcısı |
| Recording earnings | Müşteri ödediğinde kaydedilen ücretler |
| Payouts | Ekstreler ve ödemeler |
| Invite a friend | Müşteriler için tavsiye et, kazan |
| Interviews | Temsilci görüşmeleri |
| Leaderboard | Ortak karşılaştırması |
| Partner chat | Ortaklar için yapay zekâ sohbeti |

## Sözleşmeler

**Agreements** sekmesi bir metni taslak olarak ekler ve okunduktan sonra yayımlar. Yayımlanan metin asla değişmez; yeni bir sürüm yeniden imza isteyebilir. Yönlendirme sözleşmeleri Rediacc adına otomatik imzalanır. Temsilci sözleşmeleri temsilciden sonra elle imzalanır. İmzalı dosyalar indirilebilir ve harici bir imza hizmetinden alınan kopya saklanabilir. Taslak, bir ayar sürümünün tutar ve sürelerini ekine alır. Her sürümün aynı numaralı bölümlere sahip İngilizce ve Almanca metni vardır ve imzalı PDF ikisini de içerir. İngilizce metin geçerlidir; Almanca metin kendisi için daha iyiyse ortak ona dayanabilir.

## Temsilci görüşmeleri

**/account/admin/partner-program/interviews** sayfası görüşmeleri aday, tarih, sözlü veya yazılı olması ve durumuyla listeler. Ayrıntı görünümü her sorunun altındaki yanıtları alıntılarla, yanıtsız soruları ve görüşmenin tamamını gösterir. Yapay zekâ yalnızca sözleri sınıflandırır, puan vermez. Bir kişi, adayın gördüğü bir gerekçeyle onaylar veya reddeder.

## İlgili sayfalar

- [Yönetici Portalı](/en/docs/admin-portal)
- [Partner Portalı](/en/docs/partner-portal)
