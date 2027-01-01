---
title: Hesap Yönetimi
description: Rediacc'ta kuruluşlar, üyeler, roller ve ekipler.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: tr
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Hesap Yönetimi

Bir hesap kaydettiğinizde otomatik olarak bir kuruluş oluşturulur. Kuruluş; makinelerin, depoların, aboneliklerin ve bunlar üzerinde çalışmaya davet edilen kişilerin en üst düzey kapsayıcısıdır. Hesap başına tam olarak bir kuruluş vardır ve her ekip ile kaynak ona bağlıdır. Planlar, faturalandırma ve lisanslama [Abonelik ve Lisanslama](/tr/docs/subscription-licensing) sayfasında anlatılır.

![Registration Flow](/img/account-registration-flow.svg)

## Kuruluşlar

Her kuruluşun benzersiz bir adı (varsayılan olarak sahibin e-postası), bir aboneliği ve her üyenin otomatik katıldığı varsayılan bir ekibi vardır. Yeni hesaplar Ücretsiz planla başlar. Kayıt sırasında seçilen veri bölgesi kalıcıdır ve portaldaki bölge rozeti bunu gösterir. Bkz. [Veri Bölgeleri](/tr/docs/data-regions).

## Plan limitleri

Her plan, bir aboneliğin taşıdığı lisans sayısını ve bunlardan doğan limitleri belirler. Bir lisans en fazla 5 makineyi kapsar. Bir makinenin nasıl sayıldığı için [Makineler ve Kümeler](/tr/docs/subscription-licensing-slots) sayfasına bakın.

| Plan | Lisanslar | Makineler | Depo boyutu (GB) | Aylık kurulum | Kullanıcılar | Depolar | Makine başına CPU |
|---|---|---|---|---|---|---|---|
| Ücretsiz lisans | 1 | Sınırsız sayıda | 3 | 0 | 1 | 1 | 16 |
| Ücretsiz | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 ile {{limit:PROFESSIONAL.floatingMax}} arası | Lisans başına 5 | {{limit:PROFESSIONAL.repoSizeGb}} | Lisans başına {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 ile {{limit:BUSINESS.floatingMax}} arası | Lisans başına 5 | {{limit:BUSINESS.repoSizeGb}} | Lisans başına {{limit:BUSINESS.issuancesPerMonth}} | Sınır yok | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ve üzeri | Lisans başına 5 | {{limit:ENTERPRISE.repoSizeGb}} | Lisans başına {{limit:ENTERPRISE.issuancesPerMonth}} | Sınır yok | Sınır yok | Sınır yok |

Enterprise'ta depo boyutu ve aylık kurulum, bir Enterprise teklifinin yükseltebileceği varsayılan değerlerdir. Fiyatlar [fiyatlandırma sayfasındadır](/tr/pricing).

## Üyeler ve roller

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rol | Yetkiler |
|---|---|
| Owner (Sahip) | Tam denetim: faturalandırma, sahiplik devri, tüm üyeler ve ekipler |
| Admin (Yönetici) | Üye davet etme ve çıkarma, ekipleri yönetme, API token'larını iptal etme |
| Member (Üye) | Kuruluş verilerini görüntüleme, API token'ı oluşturma, atanan ekipleri kullanma |

Faturalandırmayı yalnızca sahip yönetir: plan başlatma, fatura profilini değiştirme, yükseltme veya iptal etme. İptal edilen bir plan, ödenmiş dönemin sonuna kadar sürer ve hesap ardından Ücretsiz plana geçer. Bkz. [İptal ve cayma](/tr/docs/subscription-licensing#cancelling-and-withdrawing).

### Üye davet etme

1. Portalda **Organization > Members** sayfasını açın.
2. **Üye Davet Et** altında iş e-postasını girin.
3. **Davet Gönder** seçeneğini seçin. Davet kabul edilene kadar beklemede kalır.

Bekleyen davetler planın kullanıcı limitine sayılır. Bir üyeyi çıkarmak, API token'larını ve yapılandırma depolama token'larını hemen iptal eder.

## Ekipler

Ekipler, bir kuruluş içindeki kaynakları kapsamlandırır. Her kuruluş varsayılan bir ekiple başlar.

![Team Structure](/img/account-team-structure.svg)

| Ekip rolü | Yetkiler |
|---|---|
| Team Admin (Ekip Yöneticisi) | Ekibin üyelerini ekleme ve çıkarma |
| Member (Üye) | Ekibin kaynaklarını kullanma |

Kuruluş sahipleri ve yöneticileri, üye olmadan tüm ekiplere erişebilir.

## İlgili sayfalar

- [Hesap Güvenliği ve API](/tr/docs/account-security)
- [Abonelik ve Lisanslama](/tr/docs/subscription-licensing)
- [Yetki devri sertifikaları](/tr/docs/license-chain-delegation)
- [Portal Bildirimleri ve E-posta Bildirimleri](/tr/docs/portal-notifications)
