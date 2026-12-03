---
title: Partner Müşterileri, Anlaşmalar ve Teklifler
description: Partnerlerin müşterileri ve değerlendirme lisanslarını nasıl yönettiği, anlaşmaları nasıl kaydettiği ve müşteri tekliflerini nasıl oluşturduğu.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: tr
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner Müşterileri, Anlaşmalar ve Teklifler

**/account/partner** altındaki bu sayfalar bir partnerin ticari işini kapsar: müşteriler, değerlendirmeler, kayıtlı anlaşmalar ve teklifler.

## Müşteriler

**/account/partner/customers** sayfası, partnerin yönettiği organizasyonları şirkete veya iletişim kişisine göre aranabilir şekilde listeler.

1. **Add customer**'ı seçin ve şirketi, bir iletişim kişisi adını ve isteğe bağlı olarak bir iletişim e-postasını girin.
2. Eklemek e-posta göndermez. İletişim kişisi, ilk teklif verildiğinde bir oturum açma bağlantısı alır.
3. Eksik bir iletişim e-postası listeden bir kez eklenebilir.

Bir müşteri yalnızca tek bir partnere aittir.

## Değerlendirme lisansları

**/account/partner/customers/:id** adresindeki müşteri sayfası iletişim bilgilerini ve değerlendirme lisanslarını gösterir.

- **Send login link**, müşteriye bir oturum açma bağlantısı e-postalar.
- **Issue eval license**, üst sınıra kadar seçilen gün sayısı için bir değerlendirme oluşturur. Her müşterinin bir etkin lisansı vardır ve partnerin eşzamanlı olanlar için bir limiti bulunur.
- Her lisans indirilebilir, yeniden e-postalanabilir veya iptal edilebilir. İptal etmek müşterinin erişimini sonlandırır.

Müşteriler değerlendirmeleri [Abonelik ve Lisanslama](/en/docs/subscription-licensing) sayfasında anlatılan Trials sekmesinde görür.

## Anlaşmalar

Bir anlaşmayı kaydetmek, anlaşma onaylandıktan sonra 90 gün boyunca partnerin bir fırsattaki marjını korur.

1. **/account/partner/deals/new** sayfasını açın.
2. Mevcut bir müşteriyi seçin veya yenisini girin (şirket ve alan adı).
3. Değeri ve para birimini, yeterince ileri bir beklenen kapanış tarihini ve bir açıklamayı girin. Yenilemeler yeni anlaşma olarak kaydedilemez.
4. Onay için gönderin.

**/account/partner/deals** adresindeki liste numarayı, müşteriyi, değeri, durumu ve koruma penceresini gösterir ve duruma göre filtrelenebilir. **/account/partner/deals/:id** adresindeki anlaşma sayfası açıklamayı, durum zaman çizelgesini, koruma penceresini ve bağlı teklifleri gösterir. Anlaşma onaylıyken ve penceresi içindeyken, kayıtlı anlaşma indirimi bağlı tekliflere uygulanır. **Mark won** ve **Mark lost** yalnızca pencere açıkken çalışır.

## Teklifler

**/account/partner/offers** sayfası, müşteri tekliflerini teklif numarası, durum ve son güncellemeyle listeler. **New offer**, bir ad ve bir müşteri alır. Bir satır açılabilir, çoğaltılabilir, verildikten sonra arşivlenebilir veya taslakken silinebilir.

**/account/partner/offers/:id** adresindeki oluşturucu; kurulum, kapasite, özellikler, eğitim, destek, taşıma, kurtarma, güvenlik, kilit açmalar ve indirim bölümlerine sahiptir ve `/account/partner/offers/:id/:section` bir bölümü açar. Düzenlemeler otomatik kaydedilir ve kayıtlı bir anlaşma indirim bölümünde bağlanır. **Issue quote** bir anlık kopyayı dondurur, bir teklif numarası atar ve teklifi salt okunur yapar.

**/account/partner/offers/:id/proposal** adresindeki öneri, müşteriye dönük görünümdür. **Download PDF**, gönderilecek belgeyi üretir.

## İlgili sayfalar

- [Partner Portalı](/en/docs/partner-portal)
- [Partner yönetimi](/en/docs/admin-portal-partners)
