---
title: Partner Müşterileri, Anlaşmalar ve Teklifler
description: Partnerlerin müşterileri ve test lisanslarını nasıl yönettiği, anlaşmaları nasıl kaydettiği ve müşteri tekliflerini nasıl oluşturduğu.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: tr
sourceHash: "8923f161751aa8d1"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Partner Müşterileri, Anlaşmalar ve Teklifler

**/account/partner** altındaki bu sayfalar bir partnerin ticari işini kapsar: müşteriler, test lisansları, kayıtlı anlaşmalar ve teklifler.

## Müşteriler

**/account/partner/customers** sayfası ortağın yönettiği kuruluşları listeler; şirket veya kişiye göre aranabilir. Yazılan bir adres hesap açmaz ve e-posta göndermez. Müşteri bir bağlantıyı kabul ederek bağlanır:

1. **Müşteri ekle** seçilip şirket, iletişim kişisi ve isteğe bağlı bir e-posta girilir. E-posta yalnızca bir nottur.
2. Portalın gösterdiği bağlantı kopyalanıp müşteriye gönderilir. Gösterilen tarihe kadar bir kez çalışır.
3. Müşteri bağlantıyı açar, kendi hesabıyla giriş yapar ve kabul eder. Yalnızca kuruluşunun sahibi kabul edebilir.

Ardından müşteri beklemede yerine kabul etti olarak görünür. Beklerken **Yeni bağlantı oluştur** eski bağlantıları geçersiz kılar ve iletişim e-postası yazılabilir veya düzeltilebilir. Bir müşteri yalnızca bir ortağa aittir.

### Yanlış kabulü geri alma

Yanlış hesap kabul ettiyse ortak yöneticisi müşteri sayfasını açıp **Yanlış hesap mı?** seçer. Müşteri yeniden beklemeye geçer, eski bağlantılar çalışmaz ve yenisi gönderilebilir. Müşterinin etkin bir test lisansı (önce iptal edilir), verilmiş bir teklifi (önce arşivlenir) veya süren ücretli bir lisansı (desteğe başvurulur) varsa portal bunu reddeder. Müşteri bağlantıları var olmadan önce bağlanan bir müşteriyle de destek ilgilenir.

## Test lisansları

**/account/partner/customers/:id** müşteri sayfası iletişim bilgilerini ve test lisanslarını gösterir. Aşağıdaki işlemler kabul etmiş bir müşteri gerektirir.

- **Giriş bağlantısı gönder** müşteriye e-postayla giriş bağlantısı gönderir.
- **Test lisansı ver**, Enterprise'ı ciddi olarak düşünen bir müşteri içindir. Seçilen gün sayısı kadar, bir üst sınıra kadar geçerlidir. Müşteri başına bir test lisansı vardır; yanlışlıkla verilen bir lisans 24 saat içinde iptal edilip yeniden verilebilir. Aynı anda kaç lisansın geçerli olabileceği ortak için sınırlıdır.
- Her lisans indirilebilir, yeniden gönderilebilir veya iptal edilebilir. İptal müşterinin erişimini sonlandırır.

Müşteriler test lisanslarını [Abonelik ve lisanslama](/tr/docs/subscription-licensing) sayfasında anlatılan Test licenses sekmesinde görür.

## Anlaşmalar

Bir anlaşmayı kaydetmek, anlaşma onaylandıktan sonra 90 gün boyunca partnerin bir fırsattaki marjını korur. Bu süre boyunca bir müşteriyi yalnızca tek bir onaylı kayıt tutabilir; müşteri şirket alan adıyla tanınır. İkinci bir kayıt yine gönderilebilir. Portal bu durumda onaylı bir kaydın bulunduğunu belirtir ve ilki geçerliyken ikincisi onaylanamaz.

1. **/account/partner/deals/new** sayfasını açın.
2. Mevcut bir müşteriyi seçin veya yenisini girin (şirket ve alan adı).
3. Değeri ve para birimini, yeterince ileri bir beklenen kapanış tarihini ve bir açıklamayı girin. Yenilemeler yeni anlaşma olarak kaydedilemez.
4. Onay için gönderin.

**/account/partner/deals** adresindeki liste numarayı, müşteriyi, değeri, durumu ve koruma penceresini gösterir ve duruma göre filtrelenebilir. **/account/partner/deals/:id** adresindeki anlaşma sayfası açıklamayı, durum zaman çizelgesini, koruma penceresini ve bağlı teklifleri gösterir. Anlaşma onaylıyken ve penceresi içindeyken, kayıtlı anlaşma indirimi bağlı tekliflere uygulanır. **Kazanıldı olarak işaretle** ve **Kaybedildi olarak işaretle** yalnızca pencere açıkken çalışır.

## Teklifler

**/account/partner/offers** sayfası, müşteri tekliflerini teklif numarası, durum ve son güncellemeyle listeler. **Yeni teklif**, bir ad ve bir müşteri alır. Bir satır açılabilir, çoğaltılabilir, verildikten sonra arşivlenebilir veya taslakken silinebilir.

**/account/partner/offers/:id** adresindeki oluşturucu; **Kurulum**, **Kapasite** ve **Özellik Ödünleri** bölümlerine, her hizmet için birer bölüme (eğitim, destek, taşıma, kurtarma ve güvenlik), **Dahil hizmetler** ve **İndirim** bölümlerine sahiptir ve `/account/partner/offers/:id/:section` bir bölümü açar. Düzenlemeler otomatik kaydedilir ve kayıtlı bir anlaşma **İndirim** bölümünde bağlanır. **Teklifi ver** bir anlık kopyayı dondurur, bir teklif numarası atar ve teklifi salt okunur yapar.

**/account/partner/offers/:id/proposal** adresindeki öneri, müşteriye dönük görünümdür. **PDF indir**, gönderilecek belgeyi üretir.

## Dahil hizmetler

Büyük bir anlaşma ücretsiz ek hizmetler getirir: bir güvenlik paketi, herkese açık grup eğitiminde daha fazla kontenjan ve en büyük anlaşmalarda 7/24 destek. Oluşturucudaki **Dahil hizmetler** bölümü, anlaşmada hangilerinin bulunduğunu ve sıradaki için ne eksik olduğunu gösterir. Rediacc ekibinin hizmetleri, imzalı sözleşmede belirtilen tarihte başlar.

- Kendiliğinden eklenirler. Teklif, her birini liste değeriyle birlikte yazar ve kimin sunduğunu belirtir.
- Eşik, anlaşmanın tüm süre için liste değerine göre hesaplanır. Partnerin kendi indirimi bunu değiştirmez.
- Ücretlerini Rediacc öder ve hizmetleri Rediacc sunar. Partner bunlar için bir şey ödemez, bunlardan bir şey de kazanmaz.
- Dahil bir paketi içeren daha büyük bir paket yalnızca fark kadar tutar. Partner bu farkı her zamanki alış fiyatıyla satın alır.

Geçerli sertifikası olan bir partner, sabit bir ücret karşılığında Rediacc adına bir güvenlik paketi veya eğitim kontenjanı sunabilir:

1. Teklifi verin, **Dahil hizmetler** bölümünü açın ve **Sunmak için iste** seçeneğini seçin. İki taraf her sipariş için anlaşır. Rediacc da bir partnere sorabilir. Bu istek **Teklifler** sayfasında görünür.
2. İki taraf anlaşınca teklif, partneri Rediacc adına hizmet sunan taraf olarak yazar. Partner, hizmeti siparişten sonra 90 gün içinde sunar.
3. Müşteri hizmeti onayladıktan sonra partner faturasını gönderir ve numarasını **Teklifler** sayfasına girer. Rediacc 30 gün içinde öder.

## İlgili sayfalar

- [Partner Portalı](/tr/docs/partner-portal)
- [Partner yönetimi](/tr/docs/admin-portal-partners)
