---
title: "Olay Müdahalesi: Soruşturma, Bildirim ve Kanıtı Koruma"
description: "Bir depoda veya makinede soruşturma açın, kanıtı doğrulayın, dondurmak için bir olay bildirin, 24 saatlik ve 72 saatlik sayaçları başlatın ve rdc ile dışa aktarın."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: tr
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# Olay müdahalesi

Bu iş akışı, bir müşterinin kendi depolarındaki bir olayı kapsar. [Adli Bilişim](/tr/docs/forensics) sayfasında anlatılan kayıtları okur. Rediacc'ın barındırdığı hesaplarda bu kayıtlar planlanıyor ve henüz kullanıma sunulmadı. Rediacc'ın kendi sistemlerindeki olaylar [Güvenlik olayı müdahalesi](/tr/docs/security-incident-response) sayfasını izler.

## Erişim

Soruşturma için ücretli bir plan ve sahip veya yönetici rolü gerekir. Bir soruşturma açmak yakın tarihli bir yeniden kimlik doğrulama ister. Soruşturma bundan sonra 60 dakika açık kalır. Her görüntüleme denetlenir. Rediacc destek ekibi veriyi yalnızca müşterinin verdiği, en fazla 7 gün süren ve istenildiği zaman iptal edilebilen bir grant altında görür.

CLI okumaları için `forensics:read` kapsamı, bildirme ve kapatma için `incident:manage` gerekir. Sahipler ve yöneticiler, portalda yükseltilmiş bir tarayıcı onayından sonra ikisini de alır.

## Zaman çizelgesini okuma

Portaldaki **İncele** önce bir uygulama veya sunucu ile bir zaman aralığı ister. Liste, hiç kayıt göndermemiş olanları işaretler. Uygulama sayfasında ve sunucu sayfasında, doğrudan kendi zaman çizelgesine götüren bir **İncele** düğmesi vardır.

Investigate sayfası, bir depoyu veya makineyi denetim olaylarının, çalıştırmaların, ağ akışlarının, dosya açılışlarının ve anomalilerin 31 güne kadar bir pencere için zaman çizelgesinde birleştirir. Kanıtın olmadığı bir aralık, makineyi ve nedeni adlandıran bir boşluk satırı olarak görünür. Aynı veri CLI'dan da alınabilir:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` ve `--until`, bir ISO 8601 anı veya `90m`, `24h` ya da `7d` gibi şimdiden geriye bir süre alır. Varsayılan pencere son 24 saattir.

## Kanıtı doğrulama

**Kanıtları doğrula**, pencere için karma zincirlerini tarayıcıda yeniden hesaplar ve her boşluğu ve düzenlemeyi listeler. 2 GiB üzerindeki kanıt tarayıcı için çok büyüktür; bu yüzden bir dizinden doğrulayın:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Komut bir boşluk veya düzenleme bulduğunda `1` koduyla çıkar. `--machine-key`, dizinin dışından 64 karakterlik bir makine anahtarı sağlar ve tekrarlanabilir.

## Olay bildirme

Bildirmek kanıtı dondurur: olay penceresi, bildiren kişi ve farkına varma zamanıyla kaydedilir, pencere kaldırılmaya karşı tutulur, depo `incident-<id>` etiketli bir anlık görüntü olarak fork'lanır ve yakalama `full` seviyesine geçer.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Üç sayaç, bildirimden daha erken ayarlanabilen ama asla daha geç olamayan farkına varma anında başlar:

| Sayaç | Son tarih |
|---|---|
| Erken uyarı | Farkına varmadan 24 saat sonra |
| Bildirim | Farkına varmadan 72 saat sonra |
| Nihai rapor | Bildirimden bir takvim ayı sonra |

`rdc incident status [id]` her sayacı beklemede, 6 saat içinde dolacak, gecikmiş veya tamamlandı olarak gösterir.

Başarısız bir makine adımı kaydı korur, `1` koduyla çıkar ve yalnızca başarısız adımları yineleyen komutu adlandırır:

```bash
rdc incident declare mail --resume <id>
```

`--resume` özgün pencereyi ve farkına varma anını korur; bu yüzden `--since`, `--until` ve `--aware-at` ile birlikte kullanılamaz.

## Kanıtı dışa aktarma

```bash
rdc incident export <id> --out ./incident-evidence
```

Dışa aktarma olay kaydını, zaman çizelgesini ve ham kanıt dosyalarını içerir. Zincirler yolda doğrulanır ve sonuç `verification.json` içindedir. Kanıt bir boşluk veya düzenleme gösterdiğinde komut `1` koduyla çıkar. `--stage` ile bunun yerine imzalı bir rapor yazar ([Olay raporları](/tr/docs/incident-reports)).

## Olayı kapatma

```bash
rdc incident close <id>
```

Kanıt üzerindeki tutma, kapatmadan 30 gün sonra sona erer.

## İlgili sayfalar

- [Adli Bilişim](/tr/docs/forensics)
- [Olay raporları](/tr/docs/incident-reports)
- [Güvenlik olayı müdahalesi](/tr/docs/security-incident-response)
