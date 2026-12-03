---
title: Yönetici Portalı
description: Rediacc yönetici portalının yalnızca kök yöneticilere açık sayfalarının; panodan aboneliklere, müşterilere, yapay zeka kredilerine ve faturalara kadar ne işe yaradığı.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: tr
sourceHash: "baa85db010a4abe1"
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
| New subscription | `/account/admin/subscriptions/new` | Ödeme dışında kapanan bir anlaşma için elle abonelik verin: müşteri e-postası veya kimliği, tür (abonelik, deneme veya süresiz), en fazla etkinleştirme sayısı ve isteğe bağlı bitiş tarihi |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, özellikler, kaynak limitleri, aylık verme sayaçları ve son bildirim zamanıyla etkinleştirilmiş makineler. **Edit** limitleri değiştirir, **Delete** aboneliği kaldırır |

## Müşteriler ve destek

**/account/admin/customers/:id** adresindeki müşteri sayfası kayıt bilgilerini, rolü ve abonelikleri gösterir. **Unlock Account**, oturum açma kilidini kaldırır. Konsol denetim ayarı, plandan bağımsız olarak bir müşterinin denetim geçmişini seçilen bir tarihten itibaren görünür kılar.

**/account/admin/name-changes** sayfası, üyelerin görünen ad taleplerini inceler. **Approve** adı hemen uygular. **Reject** için üyenin göreceği bir not gerekir.

## Yapay zeka kredileri

**/account/admin/ai-credits** sayfası Rediacc yapay zeka hizmetini denetler.

1. Genel anahtarla yapay zekayı tüm organizasyonlar için duraklatın veya sürdürün.
2. Organizasyon başına bakiyeyi okuyun ve **Block AI** veya **Unblock AI** kullanın.
3. **Grant credits** ile tutar, ödeme referansı ve ay cinsinden son kullanma süresi içeren bir kredi partisi ekleyin. Bir parti iade edilebilir.

## Faturalar

**/account/admin/invoices** sayfası, tüm müşterilerin faturalarını fatura sayısı, ödenen faturalar ve gelirle birlikte arşivler. Fatura numarasına göre arayın, duruma (paid, open, void veya uncollectible) göre filtreleyin ve bir belgeyi yeniden oluşturmak için **Regenerate PDF** kullanın.

## Kök API token'ları

**/account/admin/root-tokens** sayfası, TOTP oturumu arkasında, tek bir bağlı IP'den kök olarak çalışan bir ajan için kök kapsamlı token'lar üretir.

1. Bir ad ve gün cinsinden bir son kullanma süresi girin, ardından token'ı oluşturun.
2. Gizli değeri kopyalayın. Yalnızca bir kez gösterilir.
3. Canlı token limitine ulaşıldıysa yenisini üretmeden önce kullanılmayan bir token'ı iptal edin.

Tablo bağlı IP'yi, son kullanımı ve bitiş tarihini gösterir; **Revoke** bir token'ı sonlandırır.

## İlgili sayfalar

- [Partner yönetimi](/en/docs/admin-portal-partners)
- [İletişim, geri bildirim ve bülten yönetimi](/en/docs/admin-portal-inbox)
- [Lisans Zinciri ve Yetki Devri](/en/docs/license-chain)
- [Şirket İçi Kurulum](/en/docs/on-premise)
- [Güvenlik Olayı Müdahalesi](/en/docs/security-incident-response)
- [Yapılandırma Depolama](/en/docs/config-storage)
