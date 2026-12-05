---
title: Hesap Yönetimi
description: Rediacc'ta organizasyonlar, üyeler, roller ve ekipler.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: tr
sourceHash: "522f7470f37b4f03"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Hesap Yönetimi

Bir hesap kaydettiğinizde otomatik olarak bir organizasyon oluşturulur. Organizasyon; makinelerin, depoların, aboneliklerin ve bunlar üzerinde çalışmaya davet edilen kişilerin en üst düzey kapsayıcısıdır. Hesap başına tam olarak bir organizasyon vardır ve her ekip ile kaynak ona bağlıdır. Planlar, faturalandırma ve lisanslama [Abonelik ve Lisanslama](/en/docs/subscription-licensing) sayfasında anlatılır.

![Registration Flow](/img/account-registration-flow.svg)

## Organizasyonlar

Her organizasyonun benzersiz bir adı (varsayılan olarak sahibin e-postası), bir aboneliği ve her üyenin otomatik katıldığı varsayılan bir ekibi vardır. Yeni hesaplar 14 günlük deneme sürümüyle başlar. Kayıt sırasında seçilen veri bölgesi kalıcıdır ve portaldaki bölge rozeti bunu gösterir. Bkz. [Veri Bölgeleri](/en/docs/data-regions). Edge kanalındaki hesaplarda kenar çubuğunda bir Edge rozeti görünür. Bkz. [Sürüm Kanalları](/en/docs/release-channels).

## Plan limitleri

Her plan, bir aboneliğin taşıdığı kayan lisansları ve bunlardan doğan limitleri belirler. Bir kayan lisans bir makineyi etkinleştirir.

| Plan | Kayan lisanslar | Lisans başına makine | Depo boyutu (GB) | Aylık kurulum | Kullanıcılar | Depolar | Makine başına CPU | Lisans başına aylık fiyat (USD) |
|---|---|---|---|---|---|---|---|---|
| Free | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Ücretsiz |
| Community | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Ücretsiz |
| Professional | 1 ile {{limit:PROFESSIONAL.floatingMax}} arası | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 ile {{limit:BUSINESS.floatingMax}} arası | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sınırsız | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} ve üzeri | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sınırsız | Sınırsız | Sınırsız | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

## Üyeler ve roller

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rol | Yetkiler |
|---|---|
| Owner (Sahip) | Tam denetim: faturalandırma, sahiplik devri, tüm üyeler ve ekipler |
| Admin (Yönetici) | Üye davet etme ve çıkarma, ekipleri yönetme, API token'larını iptal etme |
| Member (Üye) | Organizasyon verilerini görüntüleme, API token'ı oluşturma, atanan ekipleri kullanma |

Faturalandırmayı yalnızca sahip yönetir: plan başlatma, ödeme yöntemini değiştirme, yükseltme veya iptal etme. İptal edildiğinde hesap ücretsiz Community planına düşer.

### Üye davet etme

1. Portalda **Organization > Members** sayfasını açın.
2. **Invite**'ı seçin ve iş e-postasını girin.
3. Daveti gönderin. Kabul edilene kadar beklemede kalır.

Bekleyen davetler planın kullanıcı limitine sayılır. Bir üyeyi çıkarmak, API token'larını ve yapılandırma depolama token'larını hemen iptal eder.

## Ekipler

Ekipler, bir organizasyon içindeki kaynakları kapsamlandırır. Her organizasyon varsayılan bir ekiple başlar.

![Team Structure](/img/account-team-structure.svg)

| Ekip rolü | Yetkiler |
|---|---|
| Team Admin (Ekip Yöneticisi) | Ekibin üyelerini ekleme ve çıkarma |
| Member (Üye) | Ekibin kaynaklarını kullanma |

Organizasyon sahipleri ve yöneticileri, üye olmadan tüm ekiplere erişebilir.

## İlgili sayfalar

- [Hesap Güvenliği ve API](/en/docs/account-security)
- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
- [Yetki devri sertifikaları](/en/docs/license-chain-delegation)
- [Portal Bildirimleri ve E-posta Bildirimleri](/en/docs/portal-notifications)
