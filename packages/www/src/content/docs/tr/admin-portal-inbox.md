---
title: İletişim, Geri Bildirim ve Bülten Yönetimi
description: Kök yöneticilerin iletişim mesajlarını, CLI geri bildirim raporlarını, bülten abonelerini ve lead magnet indirmelerini nasıl incelediği.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: tr
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# İletişim, Geri Bildirim ve Bülten Yönetimi

**/account/admin** altındaki bu yalnızca kök yöneticilere açık sayfalar, ziyaretçilerin ve kullanıcıların gönderdiklerini toplar.

## İletişim

| Sayfa | Yol | Kullanım |
|---|---|---|
| Overview | `/account/admin/contact` | İletişim formu gönderimlerinin sayıları: toplam, son yedi gün ve konuya göre |
| Submissions | `/account/admin/contact/submissions` | Her mesaj; ad, konu, kaynak ve dil ile birlikte. Duruma (new, read, replied, archived) ve konuya göre filtreleyin. Bir durum atayın veya mesajı silin |

## Geri bildirim

Geri bildirim `rdc feedback` komutundan gelir.

| Sayfa | Yol | Kullanım |
|---|---|---|
| Overview | `/account/admin/feedback` | Ayrı parmak izleri ve toplam görülme sayısı; raporlara bağlantı ile birlikte |
| Reports | `/account/admin/feedback/reports` | Parmak izine göre gruplanmış raporlar: komut, hata, görülme sayısı, bildirenler, organizasyonlar, sürümler, ilk ve son görülme. Bir grubun durumunu buradan değiştirin. Düzeltilmiş bir grup, düzelten sürümü kaydeder |

## Bülten

| Sayfa | Yol | Kullanım |
|---|---|---|
| Growth | `/account/admin/newsletter` | Kaynağa göre aboneler, dönüşüm oranı ve lead magnet indirmeleri |
| Subscribers | `/account/admin/newsletter/subscribers` | Kaynak, dil ve durumla (pending, confirmed veya unsubscribed) aboneler. Duruma veya kaynağa göre filtreleyin ve bir aboneyi silin |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Web sitesindeki erişimi sınırlı kaynakların indirmeleri; magnet ve tarih ile birlikte |

## İlgili sayfalar

- [Yönetici Portalı](/en/docs/admin-portal)
- [Partner Yönetimi](/en/docs/admin-portal-partners)
