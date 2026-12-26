---
title: Yönetici Portalı
description: Rediacc yönetici portalının yalnızca kök yöneticilere açık sayfalarının; panodan aboneliklere, müşterilere, yapay zekâ kredilerine ve faturalara kadar ne işe yaradığı.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: tr
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Yönetici Portalı

Yönetici portalı, web portalının **/account/admin** altındaki yalnızca kök yöneticilere açık bölümüdür. Bir hesap sunucusunun işletmecisi içindir: barındırılan hizmette Rediacc, şirket içi kurulumda ise aynı sayfaları sunan kök yönetici. Müşteriler ve partnerler bu bölümü hiç görmez. Bu sayfa kurulum, abonelik ve müşteri yönetimini kapsar. Partner yönetiminin ve iletişim, geri bildirim ile bülten sayfalarının kendi sayfaları vardır.

## Kurulum ve abonelikler

| Sayfa | Yol | Kullanım |
|---|---|---|
| Dashboard | `/account/admin` | Müşteriler, abonelikler ve makineler; plana ve duruma göre abonelikler; en son makine etkinleştirmeleri. Hizmet sağlığını kontrol etmek için ilk durak |
| Activity | `/account/admin/activity` | Kurulum genelinde olay günlüğü. Kategoriye, türe, müşteri kimliğine ve abonelik kimliğine göre filtreleyin; bir olay için **View details** açın |
| Subscriptions | `/account/admin/subscriptions` | Her abonelik; müşteri, plan, durum, makine sayısı ve bitiş tarihiyle. Arama, filtreleme, **View**, **Create New** ve silme |
| New subscription | `/account/admin/subscriptions/new` | Elle abonelik verin: müşteri e-postası veya kimliği, tür (abonelik veya süresiz), en fazla etkinleştirme sayısı ve isteğe bağlı bitiş tarihi |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, özellikler, kaynak limitleri, aylık verme sayaçları ve son bildirim zamanıyla etkinleştirilmiş makineler. **Edit** limitleri değiştirir, **Delete** aboneliği kaldırır |

## Müşteriler ve destek

**/account/admin/customers/:id** adresindeki müşteri sayfası kayıt bilgilerini, rolü ve abonelikleri gösterir. **Unlock Account**, oturum açma kilidini kaldırır. Konsol denetim ayarı, plandan bağımsız olarak bir müşterinin denetim geçmişini seçilen bir tarihten itibaren görünür kılar.

**/account/admin/name-changes** sayfası, üyelerin görünen ad taleplerini inceler. **Approve** adı hemen uygular. **Reject** için üyenin göreceği bir not gerekir.

## Yapay zekâ kredileri

**/account/admin/ai-credits** sayfası Rediacc AI hizmetini denetler.

1. Genel anahtarla yapay zekâyı tüm kuruluşlar için duraklatın veya sürdürün.
2. Kuruluş başına bakiyeyi okuyun ve **Block AI** veya **Unblock AI** kullanın.
3. **Grant credits** ile tutar, ödeme referansı ve ay cinsinden son kullanma süresi içeren bir kredi partisi ekleyin. Bir parti iade edilebilir.

## Faturalar

**/account/admin/invoices** sayfası, tüm müşterilerin faturalarını fatura sayısı, ödenen faturalar ve gelirle birlikte arşivler. Fatura numarasına göre arayın, duruma (paid, open, void veya uncollectible) göre filtreleyin ve bir belgeyi yeniden oluşturmak için **Regenerate PDF** kullanın. Açık bir faturanın satırında, bankaya ulaşan bir ödeme tam veya kısmi olarak, gün ve banka referansıyla birlikte kaydedilir. Bir faturanın satırında, para bankadan gönderildikten sonra iade de tutar, gün ve nedenle birlikte kaydedilir. Müşteriyi bir ortak tanıştırdıysa ücret kendiliğinden buna uyar. Satış temsilcisinin komisyonu koruyup korumayacağını neden belirler.

**/account/admin/contract-notices** sayfası fesihleri ve caymaları listeler. Her bildirim ulaştığı andan itibaren geçerlidir. Bildirimi bir hesapla eşleştirip yerine getirin veya müşteriye yazılı yanıt verin. Bir caymadan sonra sayfa, hangi güne kadar ne kadar para iade edileceğini gösterir: parayı bankadan gönderin, ardından iadeyi faturaya "Cayma" gerekçesiyle kaydedin. Mektup veya e-postayla gelen bir bildirim aynı sayfada girilir.

Aynı sayfadaki **Kabul kanıtı** kartı, bir e-posta adresiyle nelerin kabul edildiğini bulur: Hizmet Koşulları sürümleri, yeni koşullar hakkındaki e-postalar ve gözetimsiz modlara verilen onaylar, her biri kendi tarihiyle. Hesap silindikten sonra da çalışır, çünkü silinmiş bir hesap yalnızca adresiyle bulunabilir. Her arama yeni bir kimlik doğrulaması ister; etkinlik günlüğü kimin aradığını yazar, adresi yazmaz.

Her iade için bir alacak dekontu oluşur ve müşteriye e-postayla gider. Geri çekilen bir ödeme için oluşmaz, çünkü bedel hâlâ borçtur. **AB’deki işletmelere satışlar** kartı, KDV’sini müşterinin ödediği satışları KDV numarasına göre, listenin son günü ve bir CSV dosyasıyla gösterir. Altında dönemin alacak dekontları ve iptal edilen faturaları yer alır.

**Hizmet kredileri** kartı bir kurtarmayı saatleri, nedeni ve varsa istisnasıyla kaydeder ve krediyi hesaplar. Krediyi bir kişi onaylar. Kredi önce gecikmiş faturalardan mahsup edilir, sonra sonraki faturaların her birini en fazla yarı yarıya azaltır ve hiçbir zaman para olarak ödenmez. Her düzeyin kararlaştırılan süresi, o düzey için kendi süre testimiz oraya girilene kadar kapalıdır.

**Vadesi geçenler** listesi kalan tutarı, geciken gün sayısını ve son hatırlatmayı gösterir; her faturanın yanında **Ödeme kaydet** vardır.

Bir ödemeyle birlikte kimin ödediğini not edebilirsiniz. Ödeyen müşteri değilse kısa bir neden seçin; ödeme hemen sayılır. Para yalnızca geldiği hesaba geri gider: iade formu hesabı gösterir ve onayınızı ister, başka bir hesap için neden gerekir. Bireysel müşteride ad ve hesabın en az son dört rakamı zorunludur ya da bankanın neden göstermediğine dair kısa bir neden gerekir. Bir fatura birden çok hesaptan ödendiyse, bir hesaba oradan gelenden fazlası geri gitmez.

## Ülkeler

**/account/admin/countries** adresindeki **Ülkeler** sayfası her ülkeyi ve bölgeyi ücretsiz plan, şirketler ve bireyler için ücretli planlar ve ortakların katılıp katılamayacağıyla listeler. Ada göre arayın ya da yalnızca kapalı yerleri, henüz açılmamış yerleri veya bekleyen siparişleri gösterin. **Ayrıntılar** bir yerle ilgili her şeyi gösterir ve işlemlerini içerir.

**Bir ülkeyi hariç tut** her şeyi, ücretli planları veya bireyler için ücretli planları kapatır. Ziyaretçilerin okuyacağı en çok üç neden seçin ve yalnızca root kullanıcıların gördüğü bir not ekleyin. Kaydetmeden önce form, herkese açık sözleri ve kaç bekleyen siparişin, açık teklifin ve süren sözleşmenin etkilendiğini gösterir. Yeni siparişler, teklifler ve hesaplar için hemen geçerlidir. Süren sözleşmelere dokunulmaz. **Yeniden aç** önceki durumu geri getirir.

**Geçmiş**, bir satırı kimin, ne zaman ve nasıl değiştirdiğini gösterir. Her değişiklik geri alınabilir. Yasayla kapalı bir yer yalnızca yazılı bir nedenle açılır. Her değişiklik yeni bir kimlik kontrolü ister. Her sipariş, ülkesinin sipariş günündeki durumunu saklar.

## Kök API token'ları

**/account/admin/root-tokens** sayfası, TOTP oturumu arkasında, tek bir bağlı IP'den kök olarak çalışan bir ajan için kök kapsamlı token'lar üretir.

1. Bir ad ve gün cinsinden bir son kullanma süresi girin, ardından token'ı oluşturun.
2. Gizli değeri kopyalayın. Yalnızca bir kez gösterilir.
3. Canlı token limitine ulaşıldıysa yenisini üretmeden önce kullanılmayan bir token'ı iptal edin.

Tablo bağlı IP'yi, son kullanımı ve bitiş tarihini gösterir; **Revoke** bir token'ı sonlandırır.

## İlgili sayfalar

- [Partner yönetimi](/tr/docs/admin-portal-partners)
- [İletişim, geri bildirim ve bülten yönetimi](/tr/docs/admin-portal-inbox)
- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
- [Şirket İçi Kurulum](/tr/docs/on-premise)
- [Güvenlik Olayı Müdahalesi](/tr/docs/security-incident-response)
- [Yapılandırma Depolama](/tr/docs/config-storage)
