---
title: İş Ortağı Portalı
description: 'Rediacc iş ortağı portalının her sayfasının ne işe yaradığı: panodan eğitim programına, müşterilerden anlaşmalara ve tekliflere kadar.'
category: Guides
tags:
  - account
subcategory: account
order: 15
language: tr
sourceHash: "80b3664c74935763"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# İş Ortağı Portalı

İş ortağı portalı, web portalının **/account/partner** altındaki, Rediacc iş ortağı programının üyelerine ayrılmış bölümüdür. Dört işi kapsar: programa katılmak, sertifika almak, müşterileri ve değerlendirme lisanslarını yönetmek, anlaşma kaydetmek ve teklif hazırlamak. Hem programa hem de normal bir hesaba üye olan kişi oturum açarken birini seçer ve kenar çubuğundan geçiş yapabilir. Programın dışındaki bir hesap, iş ortağı erişimi gerektiğini belirten bir uyarı görür.

Aşağıdaki her bölüm tek bir sayfadır; ne işe yaradığı ve başlıca eylemleri anlatılır.

## İş Ortağı Davetini Kabul Et

**/account/partner/invite/accept** sayfası, bir iş ortağı kuruluşuna katılma davetini tamamlar. Davet e-postasındaki bağlantı bir jeton taşır; bağlantıyı açmak programa katılmayı sağlar ve portala devam eder. Jetonu olmayan, süresi dolmuş veya daha önce kullanılmış bir bağlantı bir açıklama gösterir; iş ortağı yöneticisi yeni bir davet gönderebilir.

## İş Ortağı Panosu

**/account/partner** adresindeki pano, iş ortağının durumunu özetler: sonraki seviyenin gereksinimleriyle seviye ilerlemesi, sertifikalar 30 gün içinde sona eriyorsa bir uyarı, son anlaşmalar, kazanılan başarılar ve güncel günlük alıştırma serisi. Bir seviyeyi korumak için sertifikayı yenilemek gibi, sonraki adıma karar vermek için başlangıç noktasıdır.

## İş Ortağı Ekibi

**/account/partner/team** adresindeki ekip sayfası, iş ortağı kuruluşunun üyelerini ve bekleyen davetleri listeler. İş ortağı yöneticileri **Üye davet et** (iş e-postasıyla), bir üyeyi **Kaldır** ve bir daveti **İptal et** eylemlerini kullanabilir. Diğer üyeler yalnızca listeyi görür.

## Herkese Açık Profil

**/account/partner/profile** adresindeki profil sayfası, şirketin herkese açık İş ortağı bul dizinindeki listesini denetler. Listelenmek isteğe bağlıdır. Alanlar görünen ad, açıklama, logo URL'si, hizmet verilen ülkeler, diller ve hizmetlerdir; **Listeyi kaydet** bunları saklar. Her listeyi bir yönetici onaylar ve herkese açık alanlardan herhangi birini değiştirmek listeyi yeniden onaya gönderir. Yalnızca iş ortağı yöneticisi düzenleyebilir.

## Eğitim Programı

**/account/partner/study** adresindeki eğitim sayfası; her biri bir modül dizisi olan satış, teknik ve kümeleme parkurlarını listeler. Sertifikaya giden yol budur: önce bir parkurun modülleri tamamlanır, ardından sıradaki adım **Sınava gir** olur. Her modül ilerlemesini gösterir; yayımlanmış modülü olmayan bir parkur bunu belirtir.

## Eğitim Modülü

**/account/partner/study/:track/:moduleId** adresindeki modül sayfası ders içeriğini ve etkileşimli etkinlikleri barındırır. **Tamamlandı olarak işaretle** her etkinlik denendikten sonra açılır; Önceki ve Sonraki parkurda ilerletir.

## Günlük Alıştırma

**/account/partner/drill** adresindeki alıştırma, ürün bilgisini taze tutan günde beş kısa sorudur. Süre sayacı yoktur ve yanlış cevabın bir bedeli yoktur. Her cevap bir açıklama gösterir; özet ise puanı ve güncel ile en uzun seriyi gösterir. Günün alıştırması bittiğinde sayfa yarın tekrar gelmenizi ister.

## Sertifika Sınavı

**/account/partner/exam/:track** adresindeki sınav sayfası bir parkurun sınavını yürütür: 30 dakikada 20 soru, geçmek için 17 doğru gerekir. **Sınavı başlat** süreyi başlatır, **Sınavı gönder** puanlar. Sonuç görünümü puanı gösterir ve sınav geçilemezse yeniden bakılacak modülleri önerir. Geçilen sınav bir sertifika verir.

## Sertifikalar

**/account/partner/certificates** adresindeki sertifika sayfası, kazanılan sertifikaları numara, sahip, parkur, veriliş ve sona erme tarihleri ile durumla listeler. **PDF indir** sertifikayı kaydeder, **Doğrulama bağlantısını kopyala** ise herkesin doğrulama sayfasında açabileceği bir bağlantı verir. Yenileme tarihleri, panodaki seviye uyarılarını belirler.

## Sertifika Doğrula

**/account/verify** adresindeki herkese açık sayfa bir sertifika numarasını denetler; **/account/verify/:certificateNumber** biçimindeki bir bağlantı sonucu doğrudan açar. Oturum açmayı gerektirmez; sahibi, parkuru, programı, durumu, veriliş tarihini ve sona erme tarihini gösterir ya da numaranın bulunamadığını bildirir. Bir iş ortağının sertifikalı olduğunun kanıtını isteyen müşteri içindir.

## Satış Destek Materyalleri

**/account/partner/enablement** adresindeki dizin, Rediacc'i anlatmak ve satmak için konuşma noktalarını ve kılavuzları bir araya getirir: Rediacc nedir, asansör konuşması, temel yetenekler, ilk görüşme kılavuzu, itirazları karşılama, rekabet konumlandırması, çözüm seçici, ürün ve hizmet ayrımı ve fiyatlandırma açıklaması.

## Destek Materyali Sayfası

**/account/partner/enablement/:slug** adresindeki bir kılavuz, bu konulardan birini dizine geri dönen bir bağlantıyla birlikte tam olarak gösterir. Bilinmeyen bir slug sayfa bulunamadı uyarısı gösterir.

## Müşteriler

**/account/partner/customers** adresindeki müşteri sayfası, iş ortağının yönettiği kuruluşları şirket veya kişiye göre aramayla listeler. **Müşteri ekle** şirketi, bir iletişim kişisinin adını ve isteğe bağlı bir iletişim e-postasını ister. Müşteri eklemek e-posta göndermez: iletişim kişisi ilk teklif düzenlendiğinde bir oturum açma bağlantısı alır. Bir müşteri yalnızca bir iş ortağına aittir ve eksik bir iletişim e-postası listeden bir kez eklenebilir.

## Müşteri Ayrıntısı

**/account/partner/customers/:id** sayfası bir müşterinin iletişim bilgilerini ve değerlendirme lisanslarını gösterir. **Oturum açma bağlantısı gönder** müşteriye e-postayla bir oturum açma bağlantısı yollar. **Değerlendirme lisansı ver** seçilen gün sayısı için, bir üst sınıra kadar, değerlendirme lisansı oluşturur; müşteri başına bir etkin lisans ve eşzamanlı lisanslar için bir sınır vardır. Her lisans indirilebilir, müşteriye yeniden e-postalanabilir veya iptal edilebilir; iptal müşterinin erişimini sona erdirir. Müşteri bunları [Abonelik ve Lisanslama](/tr/docs/subscription-licensing) belgesinde anlatılan Denemeler sekmesinde görür.

## Anlaşmalar

**/account/partner/deals** adresindeki anlaşma sayfası, kayıtlı anlaşmaları numara, müşteri, tutar, durum ve koruma penceresiyle listeler; duruma göre süzülebilir, müşteri veya numaraya göre aranabilir. Bir anlaşmayı kaydetmek, anlaşma onaylandıktan sonra 90 günlük bir pencere boyunca iş ortağının bir fırsattaki marjını korur.

## Anlaşma Kaydet

**/account/partner/deals/new** adresindeki form bir fırsatı onaya gönderir. Mevcut veya yeni bir müşteri (şirket ve alan adı), tutar ve para birimi, en az belirli sayıda gün sonrası için beklenen kapanış tarihi ve bir açıklama ister. Yenilemeler yeni anlaşma olarak kaydedilemez.

## Anlaşma Ayrıntısı

**/account/partner/deals/:id** sayfası bir anlaşmanın açıklamasını, durum zaman çizelgesini, koruma penceresini ve bağlı teklifleri gösterir. Anlaşma onaylıyken ve koruma penceresi içindeyken, kayıtlı anlaşma indirimi ona bağlı tekliflere uygulanır. **Kazanıldı olarak işaretle** ve **Kaybedildi olarak işaretle** sonucu kaydeder; bunlar yalnızca koruma penceresi hâlâ açıkken kullanılabilir.

## Teklifler

**/account/partner/offers** adresindeki teklif sayfası, müşteri tekliflerini fiyat teklifi numarası, durum ve son güncellemeyle listeler. **Yeni teklif** bir teklif adı ve müşteri ister. Her satır açılabilir, çoğaltılabilir, düzenlendikten sonra arşivlenebilir veya taslakken silinebilir.

## Teklif Oluşturucu

**/account/partner/offers/:id** adresindeki oluşturucu, bir teklifi her seferinde bir bölüm olarak yapılandırır: kurulum, kapasite, özellikler, eğitim, destek, geçiş, kurtarma, güvenlik, kilit açmalar ve indirim. `/account/partner/offers/:id/:section` adresi belirli bir bölümü açar. Değişiklikler otomatik kaydedilir ve kayıtlı bir anlaşma indirim bölümünde bağlanabilir. **Fiyat teklifini kesinleştir** bir anlık görüntüyü dondurur, bir fiyat teklifi numarası atar ve teklifi salt okunur yapar.

## Teklif Sunumu

**/account/partner/offers/:id/proposal** sayfası, bir teklifin müşteriye yönelik görünümüdür. **PDF indir** gönderilecek belgeyi üretir, **Oluşturucuya dön** oluşturucuya geri götürür.
