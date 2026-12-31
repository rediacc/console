---
title: Yapay Zekâ Ajanları için Gizli Değerler, Maskeleme ve Fork'lar
description: --current ön koşulu, maskeleme taslakları ve depo başına gizli değerler, bir yapay zekâ ajanının kimlik bilgilerini okumasını veya değiştirmesini nasıl engeller ve bir fork'un yine de neyi devraldığı.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: tr
sourceHash: "3b6944cdcea76b02"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Hassas değişiklikler `passwd(1)` kuralını izler: bir gizli değeri değiştirmek için mevcut değeri bildiğinizi kanıtlayın. İnsanlar ve ajanlar aynı kapıdan geçer, klavye için bir atlama yolu yoktur. Gizli değerler okunurken de maskelenir; böylece bir ajan bir değeri görmeden takip edebilir.

## `--current` ön koşulu

1. Çağıran, mevcut düz metni `--current -` ile stdin üzerinden verir.
2. CLI bunun özetini alır ve saklanan değerin özetiyle karşılaştırır.
3. Eşleşirse değişiklik yazılır. Eşleşmezse reddedilir ve denetim günlüğüne işlenir.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$OLD_CF_TOKEN" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
```

`-` bir değeri stdin'den okur; bu da onu kabuk geçmişinden ve süreç listesinden uzak tutar. Bir çağrı tek bir değer okur; bu yüzden önce eski değer kaldırılır, ardından `--current null` mevcut bir değer olmadığını belirtir. Depo başına gizli değer için iki komut sırasıyla `rdc repo secret unset <repo> --key <KEY> --current -` ve `rdc repo secret set <repo> --key <KEY> --value - --current ""` komutlarıdır.

Eski değere hiç sahip olmayan bir ajan bu kapıyı geçemez. Kapı sessiz döndürmeyi, düz metin yoklamasını (özet yanıtı düz metin taşımaz) ve bir üretim kabuğundan test değeri ayarlanmasını engeller.

Eski değer olmadan döndürmek için etkileşimli bir terminaldeki insan `rdc config field rotate --pointer <pointer> --new -` çalıştırır ya da `rdc repo secret set` komutuna `--rotate-secret` verir. Terminali olmayan ajanlar ve betikler için yine de `--current` gerekir.

Çağıranın hassas saymak zorunda olduğu alanları listelemek için `rdc config field list --sensitive --output json` çalıştırın. Her işaretçi şablonunu ve türünü (`secret`, `credential`, `pii` veya `identifier`) döndürür.

### Sonraki eylem ipuçları

Başarısız bir ön koşul, JSON zarfında bir `errors[].next` nesnesi döndürür. Ajan, komut uydurmak yerine `next.options[].run` değerini olduğu gibi insana iletir. Döndürme seçeneği insanın çalıştırması içindir ve ajana reddedilir. Alan yapısı [JSON çıktısı](/tr/docs/ai-agents-json-output#structured-next-action-hints) sayfasındadır.

## Maskeleme

`config show`, `config field get` ve `config edit --dump --redacted` gibi okumalar, gizli alanlar için taslak değerler döndürür:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 karakterlik sonek kısa bir özettir. İki değeri birbirinden ayırır ve geri çevrilemez. `--reveal` yalnızca etkileşimli bir terminaldeki insan için çalışır. Ajanlar reddedilir ve her izin veya ret denetim günlüğüne işlenir.

[Web portal sohbeti](/tr/docs/ai-console) de araç çıktısındaki gizli değerleri, model okumadan önce maskeler. Redactor, konuşmanın açtığı gizli değerlerin tam karşılıklarını (türü `secret` veya `credential` olan yapılandırma alanları ile kayıtlı depo gizli değerleri) yaygın yazım biçimleriyle birlikte bilir. Ayrıca anahtar-değer çiftleri, komut satırı bayrakları ve URL içindeki kimlik bilgileri gibi bilinen gizli değer kalıplarına uyan değerleri de maskeler. Model, her değerin yerine bir yer tutucu okur.

İkinci bir denetim, giden istemin tamamını bilinen değerlere karşı tarar. İlk maskeden kaçan bir değer burada değiştirilir ve bu olay `secret_redacted_late` olarak sayılır.

Sohbeti okuyan kişi gerçek çıktıyı görmeye devam eder. Maskelenen her değer, "Yapay zekâdan gizlendi: " ifadesi ve ardından gizli değerin etiketiyle bir çip olarak gösterilir. Çipe tıklamak değeri o noktada gösterir. Değer, sayfanın zaten elinde bulunan çıktı kopyasından gelir ve değeri getirmek için herhangi bir istek yapılmaz.

Sohbet sınırı kendisi belirtir: bilinen gizli değerler yapay zekâdan gizlenir, ancak her gizli değerin gizlendiği anlamına gelmez. Redactor'ın değerini veya kalıbını bilmediği bir gizli değer modele düz metin olarak ulaşır; bu yüzden kimlik bilgilerini mümkün olduğunca dosyaların ve komut çıktısının dışında tutun ([depo başına gizli değerler](/tr/docs/repositories-secrets)). Altı karakterden kısa gizli değerler her zaman maskelenmeyebilir.

## Rediacc'ın yalıtmadıkları

Fork, üst deponun birebir aynı bir kopyası olarak başlar. Kod, veri ve `.env` dosyaları fork'ta aynıdır. Bu nedenle depo içindeki üçüncü taraf bir servisin uzun ömürlü kimlik bilgisi (bir ödeme anahtarı, bir bulut erişim anahtarı), fork'ta çalışan bir ajan tarafından okunabilir ve üçüncü taraf servis fork'u üretimden ayırt edemez.

| Sınır | Sahibi |
|---|---|
| Depo verisi, erişim kapsamı, ajan korumaları, denetim günlüğü, dağıtım sırasında gizli değer enjeksiyonu | Rediacc |
| Gizli değerleri kullanan uygulama kodu ve bir imaja gömülü kimlik bilgileri | Depo geliştiricisi |

Yerleşik önlem [depo başına gizli değerlerdir](/tr/docs/repositories-secrets). Bunlar depo diskinden ayrı durur ve bir fork'a kopyalanmaz; bu yüzden fork boş bir gizli değer haritasıyla açılır. Aynı `--current` kapısı bunları da korur. Bir depodaki compose dosyası başka bir deponun gizli değerlerine başvuramaz.

Kalan boşlukları iki uygulama kapatır:

1. Üretim kimlik bilgilerini deponun kendi dosyalarından uzak tutun. İmaja işlenmiş bir `.env` ya da `up()` sırasında bir birime yazılan bir kimlik bilgisi her fork'a kopyalanır. Mevcutları depo başına gizli değerlere taşıyın.
2. Uygulama izin veriyorsa bir fork'un dışa giden ağını kısıtlayın. Yeni bir fork `registry` politikasıyla gelir: fork'un kendisi dışarıda hiçbir şeye ulaşmaz, yalnızca Docker daemon'u imaj indirir. Fork'un kendisi, makinesinin ad sunucuları üzerinden yine de ad çözümleyebilir; `none` bunu da sona erdirir. `rdc repo policy set <fork> --egress` komutu bunu `none` değerine daraltır ya da bir ana makine listesine genişletir ([Fork çıkışı](/tr/docs/repositories-limits#fork-egress)).

## İlgili sayfalar

- [Yapay Zekâ Ajanı Güvenliği](/tr/docs/ai-agents-safety)
- [Denetim günlüğü](/tr/docs/ai-agents-safety-audit)
- [Şifreli yapılandırma deposu](/tr/docs/config-storage)
