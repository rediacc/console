---
title: "Depo gizli değerleri"
description: "Dağıtım zamanı kimlik bilgilerini depo imajına yazmadan konteynerlere enjekte edin ve fork'lardan uzak tutun."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: tr
sourceHash: "f0f7cffdf2673779"
sourceCommit: "8a6c49a43d4fee1fa44aa4e2ccea0ba31c3ca8c0"
---

# Depo gizli değerleri

Depo başına gizli değerler, şifreli depo imajına yazılmadan konteynerlere teslim edilen dağıtım zamanı kimlik bilgileridir. Deponun verisinden ayrı durur; bu yüzden bir fork onları asla devralmaz. Bir fork boş bir gizli değer haritasıyla başlar ve dış servislere karşı üretim kimliği olarak davranamaz.

Gizli değerler yalnızca yazılabilir. `get`, insanlara ve ajanlara aynı şekilde değeri değil, bir SHA-256 özeti döndürür. Unutulan bir değer bir parola yöneticisinden bulunur ve döndürülür.

Ayarlama, dağıtma, doğrulama ve döndürme üzerine rehberli bir çalışma için bkz. [Gizli Değerleri Yönetme eğitimi](/en/docs/tutorial-managing-secrets).

## Gizli değerleri yönetme

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. Yeni bir anahtarı `--current ""` ile **ayarlayın**.
2. Mevcut bir anahtarı, onu bildiğinizin kanıtı olarak o anki değerini stdin üzerinden vererek `--current -` ile **kaldırın**. Bir anahtarın **üzerine yazmak** için önce onu kaldırın, sonra yeni değeri ayarlayın.
3. Önceki değeri bilmeden **döndürmek** için bunun yerine `--rotate-secret` verin. Bir döndürme olarak denetlenir. `--current` ve `--rotate-secret` birbirini dışlar.

`-` bir değeri stdin'den okur; bu da onu kabuk geçmişinden ve süreç listesinden uzak tutar. Bir çağrı tek bir değer okur; bu yüzden üzerine yazmak iki komut gerektirir. Gizli bir değer asla komut satırına yazılmaz. Yukarıdaki `DB_HOST` bir adrestir, gizli bir değer değildir; bu yüzden değeri orada durabilir.

## Teslimat modları

| Mod | Teslimat | Ne için kullanılır |
|---|---|---|
| `env` | `REDIACC_SECRET_<KEY>` olarak dışa aktarılır, compose'da `${REDIACC_SECRET_<KEY>}` ile başvurulur | Uygulamanın zaten ortamdan okuduğu bağlantı dizeleri |
| `file` | Ana makinede bellek destekli bir dosyaya yazılır, compose `secrets:` ile bağlanır, `/run/secrets/<name>` yolunda okunur | Hassas her şey. Değer `docker inspect` çıktısında veya süreç ortamında görünmez |

İkisini de kullanan bir compose dosyası:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Küçük harfli ad (`stripe_live_key`), konteyner içindeki dosya adıdır. Ana makine yolunun büyük harfli kuyruğu, `secret set` komutuna verilen `--key` ile eşleşir. `renet compose`, `${REDIACC_NETWORK_ID}` değerini doldurur.

## Yalıtım kuralları

- Başka bir deponun gizli değerler dizinine işaret eden bir compose `secrets:`, `configs:` veya `env_file:` yolu reddedilir ve `--unsafe` bunu geçersiz kılmaz.
- Rediaccfile sandbox'ı yalnızca kendi deposunun gizli değerlerini okuyabilir.
- `rdc repo fork` gizli değerleri kopyalamaz. Fork'a kendi gizli değerlerini vermek için onda `rdc repo secret set` çalıştırın.

## Ajanlar

`repo secret list` ve `repo secret get`, yapay zekâ ajanlarına MCP araçları olarak sunulur ve yalnızca adları ve özetleri döndürür. `set` ve `unset` CLI'da kalır; orada ajanlar insanlarla aynı `--current` kapısıyla karşılaşır. Kapı reddettiğinde JSON hatası, bir ajanın kullanıcıya olduğu gibi ilettiği komutları `errors[].next.options[].run` içinde taşır. Bkz. [Yapay zekâ ajanı güvenliği](/en/docs/ai-agents-safety).

## İlgili sayfalar

- [Depolar](/en/docs/repositories)
- [Servisler](/en/docs/services)
- [Komut kopya kağıdı](/en/docs/rdc-cheat-sheet#per-repo-secrets)
