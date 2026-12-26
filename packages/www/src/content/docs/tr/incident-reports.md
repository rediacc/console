---
title: "Olay Raporları: Aşamalı, İmzalı ve Doğrulanabilir"
description: "Bir olay için erken uyarı, bildirim ve nihai raporu JSON, STIX 2.1 veya PDF olarak, imzalı ve doğrulanabilir biçimde oluşturun; alanlar NIS2 ve GDPR'a eşlenir."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: tr
sourceHash: "e5e95424f08100dd"
sourceCommit: "b1b9f27040dca1831906a6c426c3c760a1f186f4"
---

# Olay raporları

Bildirilmiş bir olay ([Olay müdahalesi](/tr/docs/incident-response)), bir düzenleyici kuruma sunulmak üzere üç aşamalı rapor üretir. Raporlar planlanıyor ve Rediacc'ın barındırdığı hesaplarda henüz kullanıma sunulmadı. Rediacc belgeleri kanıttan oluşturur. Bir olayın önemli veya bildirilebilir olup olmadığı müşterinin kararı olarak kalır ve her rapor bunu belirtir. Rediacc müşteri adına hiçbir şey sunmaz.

## Aşamalar

Her aşama, kendinden öncekinin bölümlerini devralır.

| Aşama | Son tarih | Ekler |
|---|---|---|
| Erken uyarı | Farkına varmadan 24 saat sonra | Başlık, zaman çizelgesi, ele geçirilme göstergeleri, şüphelenilen kötü niyet ve sınır ötesi etki |
| Bildirim | Farkına varmadan 72 saat sonra | İlk değerlendirme, veri etkisi ve ATT&CK teknikleri |
| Nihai | Bildirimden bir takvim ayı sonra | Kök neden ve hafifletme adımları |

Nihai rapor bir bildirimi izler; bu yüzden önce bildirimi oluşturun. Her olgu nasıl bilindiğini belirtir: kanıtta gözlemlendi, müşteri tarafından girildi veya çıkarıldı. Çıkarılan bir olgu bir güven düzeyi ve bir neden taşır. Değerlendirme, veri kategorileri, üye devletler, şüphelenilen neden, alınan önlemler, iletişim noktası ve teknikler, oluşturmadan önce olay sayfasında girilir.

## Rapor oluşturma

Raporların kullanılabildiği yerlerde raporlar şöyle oluşturulur:

1. Olay sayfasını açın ve aşama için müşteri girdilerini doldurun.
2. Aşamayı gereken biçimde indirin veya şunu çalıştırın:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` yalnızca `--stage` ile geçerlidir ve varsayılanı `json`'dur. Dosya, rapor kimliğinden adını alır.

| Biçim | Kullanım |
|---|---|
| JSON | Kurallı, doğrulanabilir biçim |
| STIX 2.1 | Tehdit istihbaratı araçları için bir gösterge paketi |
| PDF | Her alt bilgide sorumluluk reddi, bir QR kodu ve rapor özeti bulunan okunabilir belge |

PDF raporları web sitesinin tüm dillerinde kullanılabilir.

## Raporu doğrulama

Her rapor imzalanır; bu yüzden imzadan sonraki her değişiklik algılanır. Üç denetim vardır:

- **Doğrulama sayfası.** PDF'deki QR kodu `/account/verify/report/<id>` adresini açar. Denetim tarayıcıda çalışır ve hiçbir şey yüklenmez. Bir JSON dosyası tamamen denetlenir. Bir PDF yalnızca rapor özetiyle eşleştirilebilir; bu yüzden geldiği JSON'u doğrulayın.
- **CLI.** Bir JSON raporu için:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  İçerik veya imza eşleşmediğinde komut `1` koduyla çıkar.
- **Kanıt damgası.** Her raporun içinde, pencere için **Kanıtları doğrula** sonucu.

## Alan eşlemesi

Rapor alanları NIS2 Madde 23(4) ve GDPR Madde 33(3) ile eşlenir; böylece içerik yeniden yazmadan aktarılır. DORA büyük olay şablonu ((AB) 2025/302 Uygulama Tüzüğü, Ek I) kendi numaralı alanlarına sahip ayrı bir rapor setidir ve NIS2 aşamalarından türetilmez. Örneğin farkına varma zamanı NIS2 Madde 23(4)(a) ve GDPR Madde 33(1) ile, kronoloji ise Madde 23(4)(d) ve Madde 33(3)(a) ile eşlenir. Bir rejimde karşılığı olmayan bir alan nedenini belirtir.

## Bir raporun iddia etmedikleri

- Akış kayıtları içeriği değil, hacmi ve hedefi kanıtlar.
- Olayın önemli veya bildirilebilir olup olmadığı müşterinin kararıdır.

## İlgili sayfalar

- [Olay müdahalesi](/tr/docs/incident-response)
- [Adli Bilişim](/tr/docs/forensics)
- [Güvenlik olayı müdahalesi](/tr/docs/security-incident-response)
