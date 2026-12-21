---
title: "Lisans Zinciri ve Yetki Devri"
description: "Rediacc'ın lisans düzenlemesini nasıl kurcalamaya karşı görünür kıldığı ve şirket içi dağıtımlar için devredilmiş imzalamanın nasıl çalıştığı."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: tr
sourceHash: "d7b52786d30bb780"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Lisans Zinciri ve Yetki Devri

Bir hesap sunucusunun düzenlediği her lisans yalnızca eklenebilen bir deftere kaydedilir ve her kayıt kriptografik olarak öncekine bağlanır. Kurcalama, tekrar oynatma ve lisans paylaşımı makinenin kendisinde algılanabilir olur. Şirket içi dağıtımlar bunu, yerel bir sunucunun aboneliğin sınırları içinde lisans imzalamasına izin veren bir yetki devri sertifikasıyla genişletir.

## Zincirin neye karşı koruduğu

- **Atlanan veya yeniden sıralanan kayıtlar.** Sıra numaraları abonelik başına tekdüze artar.
- **Değiştirilmiş geçmiş.** Her kayıt kendinden önceki her kayda bağlıdır; bu yüzden geçmiş bir lisansı değiştirmek sonrakilerin hepsini geçersiz kılar.
- **Sunucu geri alma.** Her sunucudaki Rediacc ajanı, her depo için gördüğü en yüksek sırayı hatırlar; böylece zamanda geriye giden bir sunucu reddedilir.

Bir makine, bu denetimlerden herhangi birinde başarısız olan bir lisansı reddeder ve nedeni bildirir. Zaten kurulu lisansı yeniden doğrulamak kabul edilir; böylece depolar her seferinde normal şekilde başlar.

## Bir makinenin denetledikleri

| Denetim | Başarısızlık anlamı |
|---|---|
| İmza geçerli | Lisans sahte veya değiştirilmiş |
| Sıra, görülen son sıradan düşük değil | Sunucu zinciri geri aldı |
| Tekrarlanan bir sıra aynı zincir özetini taşıyor | Çatallanmış bir zincir bir numarayı yeniden kullandı |
| Zincir özeti lisans içeriğiyle eşleşiyor | Bir zincir kaydı değiştirildi |

Yalnızca tam düzeyde doğrulayan işlemler kayıtlı zincir durumunu okur veya ilerletir. Bir depoyu başlatmak onu asla hareket ettirmez. Bkz. [Her işlemin neye ihtiyaç duyduğu](/en/docs/subscription-licensing-operations).

## Bir lisans nasıl düzenlenir ve yenilenir

İş istasyonu kimliği doğrulanmışken bir lisans ister ve sunucu onu bir sonraki sıra numarasıyla imzalar. Yenileme, hesap kimlik bilgisi tutmayan makineden çalışır: kurulu lisansın kendisi hak sahipliğinin kanıtıdır. Yenileme depo kimliğini korur ve yeni geçerlilik pencereleri alır. Ücretli bir planda makine sınırının aşılması nedeniyle asla başarısız olmaz; yeni bir düzenleme olur. Ücretsiz sağlanan bir planda sınırı aşan bir yenileme reddedilir, ancak ücretli bir planın bitişini izleyen 30 gün içinde reddedilmez. Bkz. [Makinelerde lisans yenileme](/en/docs/subscription-licensing-renewal).

Bir yenileme şu kodlardan biriyle reddedilebilir. Reddetme kurulu lisansa dokunmaz.

| Kod | Anlamı |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | İmza veya zincir özeti sunucunun kaydıyla eşleşmiyor |
| `INVALID_LICENSE_PAYLOAD` | Lisans hatalı biçimlendirilmiş |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Ekli yetki devri sertifikası başarısız oldu, süresi doldu veya iptal edildi |
| `LICENSE_IDENTITY_MISMATCH` | Makine lisanslı olan değil ve 40 günlük ek süre geçti |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED`, `TRIAL_REQUIRED` | Abonelik ilgi gerektiriyor |
| `RENEWAL_OVER_MACHINE_LIMIT` | Ücretsiz sağlanan bir planda yenileme makine sınırını aşacak ve ücretli bir planın bitişini izleyen 30 gün geçmiş |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Depo farklı bir aboneliğe ait |
| `LICENSE_RENEWAL_FAILED` | Diğer her başarısızlık |

## Şirket içi için yetki devri

Şirket içi bir sunucu, üst akıştaki hesap sunucusundan alınan bir yetki devri sertifikasıyla yetkilendirilmiş kendi anahtarıyla lisans imzalar. Rediacc ajanı her iki düzeyi doğrular: sertifikayı Rediacc'a karşı, ardından lisansı sertifikaya karşı. Şirket içi sunucu plan limitlerinin dışında imzalayamaz, sertifikadaki toplam düzenlemeyi aşamaz ve geçerliliğinin ötesinde imzalamaya devam edemez. Her aboneliğin bir etkin sertifikası vardır ve müşteriler onu portalda **/account/delegation-certs** adresinde yönetir.

Geçerlilik, plan varsayılanları, tek etkinlik zorunluluğu ve portal iş akışı [Yetki devri sertifikaları](/en/docs/license-chain-delegation) sayfasındadır. Çevrimdışı yenileme, çatallanma algılama ve denetimler [İnternete kapalı yenileme ve denetim](/en/docs/license-chain-air-gapped) sayfasındadır.

## İlgili sayfalar

- [Yetki devri sertifikaları](/en/docs/license-chain-delegation)
- [İnternete kapalı yenileme ve denetim](/en/docs/license-chain-air-gapped)
- [Şirket İçi Kurulum](/en/docs/on-premise)
- [Abonelik ve Lisanslama](/en/docs/subscription-licensing)
- [Sürüm Kanalları](/en/docs/release-channels)
