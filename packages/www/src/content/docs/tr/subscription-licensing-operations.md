---
title: "Her İşlemin İhtiyaç Duyduğu"
description: "Hangi depo işlemlerinin geçerli bir lisans gerektirdiği, bir abonelik bittikten sonra nelerin çalışmaya devam ettiği ve lisans hatalarından nasıl kurtulunduğu."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: tr
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Her İşlemin İhtiyaç Duyduğu

Bir depo lisansı, bir depoyu bir makineye ve bir aboneliğe bağlar. İşlemler dört düzeyden birinde denetlenir ve düzey, süresi dolmuş bir lisansın veya sona ermiş bir aboneliğin neyi durduracağına karar verir.

| Düzey | İşlemler | Süre denetlenir mi |
|---|---|---|
| Provisioning | `repo create`, `repo fork`, `repo commit` | Evet ve önce bir lisans düzenlenir |
| Full | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, zamanlanmış yedekler | Evet |
| Operate | `repo up`, `repo up --all`, `repo exec`, yeniden başlatmada otomatik başlatma | Hayır |
| None | `repo down`, `repo delete`, listeleme ve salt okunur komutlar | Lisans gerekmez |

İmzalar, makine bağlaması ve depo bağlaması her düzeyde uygulanır. Yalnızca zaman pencereleri operate için gevşetilir; bu yüzden süresi dolmuş bir lisans bir deponun çalışmasını veya kapanmasını asla durduramaz.

Plan sınırını aşan bir makine yeni iş almaz; çalışanlar çalışmaya devam eder. Bkz. [Makineler ve kümeler](/tr/docs/subscription-licensing-slots).

## Bir abonelik bittikten sonra

Çalışan depolar çalışmaya devam eder. Geri kalan her şey için iki kural geçerlidir:

- **Hesap sunucusuna ihtiyaç duyan işlemler** hemen durur; çünkü sunucu imzalamayı reddeder: `create`, `fork` ve her yenileme.
- **Yalnızca geçerli, kurulu bir lisansa ihtiyaç duyan işlemler** o kesin olarak sona erene kadar sürer: `resize`, `expand` ve yedek aktarımı. Bir deponun lisansı, abonelik bitiş tarihinden 60 gün sonra kesin olarak sona erer. Bir fork'un lisansı en fazla 7 gün sürer; bu yüzden çok fork'lu makineler [kendi kendine yenilemeye](/tr/docs/subscription-licensing-renewal) güvenir.

Sona ermiş bir abonelik bu nedenle filo büyümesini hemen, mevcut depoların büyümesini ise 60 gün sonra durdurur.

## Çevrimdışı makineler

Doğrulama makinede gerçekleşir; bu yüzden çalışan komutlar hesap sunucusuna bağlantı gerektirmez. İmza doğrulaması devre dışı bırakılamaz. Süresi dolmuş bir lisans, `resize` veya `expand` işleminden önce, iş istasyonundan ya da makinenin kendini yenilemesiyle değiştirilmelidir.

## Bir VM'yi taşıma

Makine kimliği donanım tanımlayıcılarından türetilir ve bir sağlayıcı bir VM'yi taşıdığında değişir. Bir lisans, makine kimliği artık eşleşmese de, düzenlendiği günden itibaren 40 gün boyunca kabul edilir. Bu süre içinde yapılan bir yenileme onu yeni kimliğe bağlar. Hiç ödeme yapmamış bir kuruluşun ücretsiz sağlanan planında bu ek süre 72 saattir. Bu süre içinde depolar elle adım olmadan çalışmaya devam eder ve yenilemeden sonra taşınan makine, [makine sayısı](/tr/docs/subscription-licensing-slots) açısından aynı makine sayılır. `rdc machine status <machine> --system --licenses` ile denetleyin.

## Hatalardan kurtarma

| Sonuç | Davranış |
|---|---|
| `missing` | `rdc` gerekirse yetkilendirir, lisansları yeniler ve bir kez yeniden dener. Yeni fork'lanmış bir veri deposunda ilk kullanımda normaldir |
| `expired` | `rdc` lisansları yeniler ve bir kez yeniden dener |
| `machine_mismatch` | Başarısız olur; mevcut makineden yeniden düzenleyin |
| `repository_mismatch` | Başarısız olur; lisansları `rdc plan refresh` ile açıkça yenileyin |
| `identity_mismatch` | Başarısız olur; depo kurulu lisansla eşleşmiyor, örneğin başka bir veri deposundan kopyalanmış bir dosya |
| `invalid_signature`, `sequence_regression` | Bir bütünlük sorunu olarak başarısız olur |
| `cert_expired` | Provisioning ve Full düzeylerindeki her işlem başarısız olur, `repo up` ve otomatik başlatma ise çalışmaya devam eder. Yetki devri sertifikasını yenileyin |
| `cert_invalid` | Başarısız olur; ihlal edilen limiti düzelttikten sonra sertifikayı yeniden düzenleyin |

Başarısız durumlar hesap yenileme veya düzenleme çağrılarını tüketmez.

## İlgili sayfalar

- [Abonelik ve Lisanslama](/tr/docs/subscription-licensing)
- [Lisans Zinciri ve Yetki Devri](/tr/docs/license-chain)
- [Depolar](/tr/docs/repositories)
