---
title: Partner Yönetimi
description: Kök yöneticilerin partnerleri, başvuruları, anlaşmaları, teklifleri, sertifikaları, sınavları ve değerlendirme lisanslarını nasıl yönettiği.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: tr
sourceHash: "0e63445d25b10fe0"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Partner Yönetimi

**/account/admin** altındaki bu yalnızca kök yöneticilere açık sayfalar partner programını yürütür. Partner tarafı [Partner Portalı](/en/docs/partner-portal) sayfasında anlatılır.

## Partnerler ve başvurular

| Sayfa | Yol | Kullanım |
|---|---|---|
| Partners | `/account/admin/partners` | Etkin partnerlerin listesi: şirket, kademe ve katılım tarihi. Kademeye ve duruma göre filtreleyin |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, askıya alma ve yeniden etkinleştirme, herkese açık dizin kaydını onaylama, değerlendirme limitlerini geçersiz kılma, uyumluluk kontrol listesi, üyeler, sertifikalar ve anlaşmalar |
| Applications | `/account/admin/partner-applications` | Katılım taleplerinin kuyruğu. **Review** ayrıntıları gösterir. **Approve** partner organizasyonunu oluşturur ve bir oturum açma bağlantısını e-postayla gönderir. **Reject** için başvurucunun göreceği bir gerekçe gerekir |

Silver veya üstü bir kademede iki geçerli sertifika yoksa etkin kademe Registered'a düşer.

## Anlaşmalar ve teklifler

| Sayfa | Yol | Kullanım |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Kayıtlı anlaşma kuyruğu. Birden fazla partnerin kaydettiği bir alan adı çakışma olarak işaretlenir. **Approve** 90 günlük koruma süresini başlatır. **Reject** için bir gerekçe gerekir. Düzenlenmiş bir teklif, gerektiğinde **Grant manually** ile birlikte tanım durumunu gösterir |
| Quotes | `/account/admin/partner-quotes` | Partnerler genelinde düzenlenen teklifler: müşteri, toplam sözleşme değeri, marj ve geçerlilik. Partnere ve lisansın verilip verilmediğine göre filtreleyin |
| Quote detail | `/account/admin/partner-quotes/:id` | Teklif özeti, partner ekonomisi, bağlı anlaşma ve müşteri |

Teklif ayrıntı sayfasında **Record payment and grant license**, ödeme geldikten sonra müşterinin aboneliğini teklifteki sürüme yükseltir. Bu işlem geri alınamaz ve etkin bir değerlendirme lisansının yerini alır.

## Sertifikasyon

| Sayfa | Yol | Kullanım |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Sınav sorularını parkura, konuya ve zorluğa göre; seçenekler, doğru cevap ve açıklamayla oluşturun ve düzenleyin. **Deactivate** bir soruyu yeni sınavlardan çıkarır, önceki denemelerin çözülebilir kalmasını sağlar |
| Certificates | `/account/admin/certificates` | Partnerler genelindeki sertifikalar; partnere göre filtrelenebilir. **Revoke** bir sertifikayı hemen geri alır |
| Catalog versions | `/account/admin/catalog-versions` | Yayımlanmış teklif oluşturucu katalogları. **View** bir sürümü gösterir. Yeni bir sürümü JSON'unu yapıştırarak yayımlayın; kaydedilmeden önce doğrulanır |

## Değerlendirme denetimi

**/account/admin/evals** sayfası, partnerlerin verdiği değerlendirme lisanslarını partner, müşteri, plan, veriliş ve bitiş tarihleriyle listeler. Duruma ve yedi gün içinde sona erecek lisanslara göre filtreleyin. **Revoke** bir değerlendirmeyi sonlandırır, müşterinin deneme aboneliğini askıya alır ve partnerin değerlendirme kotalarından birini serbest bırakır.

## İlgili sayfalar

- [Yönetici Portalı](/en/docs/admin-portal)
- [Partner Portalı](/en/docs/partner-portal)
