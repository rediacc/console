---
title: Yapay Zeka Ajanları için Gizli Değerler, Maskeleme ve Fork'lar
description: --current ön koşulu, maskeleme taslakları ve depo başına gizli değerler, bir yapay zeka ajanının kimlik bilgilerini okumasını veya değiştirmesini nasıl engeller ve bir fork'un yine de neyi devraldığı.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 36
language: tr
sourceHash: "82a6cbde3627f10a"
sourceCommit: "fbaba986ab16064d5a009ec985e70b8ca47ba65d"
---

Hassas değişiklikler `passwd(1)` kuralını izler: bir gizli değeri değiştirmek için mevcut değeri bildiğinizi kanıtlayın. İnsanlar ve ajanlar aynı kapıdan geçer, klavye için bir atlama yolu yoktur. Gizli değerler okunurken de maskelenir; böylece bir ajan bir değeri görmeden takip edebilir.

## `--current` ön koşulu

1. Çağıran, mevcut düz metni `--current "$OLD"` ile verir.
2. CLI bunun özetini alır ve saklanan değerin özetiyle karşılaştırır.
3. Eşleşirse değişiklik yazılır. Eşleşmezse reddedilir ve denetim günlüğüne işlenir.

```bash
rdc config field get --pointer /credentials/cfDnsApiToken
printf '%s' "$NEW_CF_TOKEN" | rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD_CF_TOKEN" --new -
```

`--new -` yeni değeri stdin'den okur; bu da onu kabuk geçmişinden ve süreç listesinden uzak tutar. Bu örnekte eski değer komut satırında ve süreç listesinde kalır. `--current -` onu stdin'den okur, ancak tek bir çağrıda stdin'i yalnızca biri kullanabilir; bu yüzden orayı yeni değer alır, çünkü değişiklik uygulandıktan sonra eski değer geçerliliğini yitirir. Aynı `-` biçimi `rdc repo secret set` komutundaki `--value` için de geçerlidir.

Eski değere hiç sahip olmayan bir ajan bu kapıyı geçemez. Kapı sessiz döndürmeyi, düz metin yoklamasını (özet yanıtı düz metin taşımaz) ve bir üretim kabuğundan test değeri ayarlanmasını engeller.

Eski değer olmadan döndürmek için etkileşimli bir terminaldeki insan `rdc config field rotate --pointer <pointer> --new <value>` çalıştırır ya da `rdc repo secret set` komutuna `--rotate-secret` verir. Terminali olmayan ajanlar ve betikler için yine de `--current` gerekir.

Çağıranın hassas saymak zorunda olduğu alanları listelemek için `rdc config field list --sensitive --output json` çalıştırın. Her işaretçi şablonunu ve türünü (`secret`, `credential`, `pii` veya `identifier`) döndürür.

### Sonraki eylem ipuçları

Başarısız bir ön koşul, JSON zarfında bir `errors[].next` nesnesi döndürür. Ajan, komut uydurmak yerine `next.options[].run` değerini olduğu gibi insana iletir. Döndürme seçeneği insanın çalıştırması içindir ve ajana reddedilir. Alan yapısı [JSON çıktısı](/tr/docs/ai-agents-json-output#structured-next-action-hints) sayfasındadır.

## Maskeleme

`config show`, `config field get` ve `config edit --dump --redacted` gibi okumalar, gizli alanlar için taslak değerler döndürür:

```
"cfDnsApiToken": "<redacted:secret>:abc12345"
```

8 karakterlik sonek kısa bir özettir. İki değeri birbirinden ayırır ve geri çevrilemez. `--reveal` yalnızca etkileşimli bir terminaldeki insan için çalışır. Ajanlar reddedilir ve her izin veya ret denetim günlüğüne işlenir.

## Rediacc'ın yalıtmadıkları

Fork, üst deponun diskinin yazarken kopyalanan (copy-on-write) bir kopyasıdır. Kod, veri ve `.env` dosyaları fork'ta aynıdır. Bu nedenle depo içindeki üçüncü taraf bir servisin uzun ömürlü kimlik bilgisi (bir ödeme anahtarı, bir bulut erişim anahtarı), fork'ta çalışan bir ajan tarafından okunabilir ve üçüncü taraf servis fork'u üretimden ayırt edemez.

| Sınır | Sahibi |
|---|---|
| Depo verisi, erişim kapsamı, ajan korumaları, denetim günlüğü, dağıtım sırasında gizli değer enjeksiyonu | Rediacc |
| Gizli değerleri kullanan uygulama kodu ve bir imaja gömülü kimlik bilgileri | Depo geliştiricisi |

Yerleşik önlem [depo başına gizli değerlerdir](/tr/docs/repositories-secrets). Bunlar depo diskinden ayrı durur ve bir fork'a kopyalanmaz; bu yüzden fork boş bir gizli değer haritasıyla açılır. Aynı `--current` kapısı bunları da korur. Bir depodaki compose dosyası başka bir deponun gizli değerlerine başvuramaz.

Kalan boşlukları iki uygulama kapatır:

1. Üretim kimlik bilgilerini deponun kendi dosyalarından uzak tutun. İmaja işlenmiş bir `.env` ya da `up()` sırasında bir birime yazılan bir kimlik bilgisi her fork'a kopyalanır. Mevcutları depo başına gizli değerlere taşıyın.
2. Uygulama izin veriyorsa bir fork'un dışa giden ağını kısıtlayın. Yeni bir fork `registry` politikasıyla gelir; `rdc repo policy set <fork> --egress` komutu bunu `none` değerine daraltır ya da bir ana makine listesine genişletir ([Fork çıkışı](/tr/docs/repositories-limits#fork-egress)).

## İlgili sayfalar

- [Yapay Zeka Ajanı Güvenliği](/tr/docs/ai-agents-safety)
- [Denetim günlüğü](/tr/docs/ai-agents-safety-audit)
- [Şifreli yapılandırma deposu](/tr/docs/config-storage)
