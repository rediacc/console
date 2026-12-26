---
title: "Depo depolaması ve boyutlandırma"
description: "Bir depoyu yeniden boyutlandırın, boşalan alanı trim ile havuza geri verin ve makinenin depoları otomatik büyütüp trim etmesini sağlayın."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: tr
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Depo depolaması ve boyutlandırma

Bir deponun boyutu bir ayırma değil, bir üst sınırdır: depo, veri deposu alanını yalnızca gerçekten yazılan veri için kullanır. Üç araç bunu yönetir: üst sınır için yeniden boyutlandırma, boşalan blokları havuza geri vermek için trim ve ikisini de otomatik yapan bir boyut politikası.

## Yeniden boyutlandırma

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` depo bağlıyken çalışır ve küçültemez. `repo resize` önce deponun bağlantısının kesilmesini gerektirir (`rdc repo down my-app --unmount`).

## Trim ile alan geri kazanma

Bir depo içindeki dosyaları silmek yalnızca o depo için alan açar. `repo trim`, bu blokları paylaşılan veri deposu havuzuna çevrimiçi ve kesintisiz geri verir.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Etkin bir yedek altındaki depo, yedek bloklarına başvurmaya devam ettiği için atlanır ve bildirilir.
- İlk trim'in hemen ardından gelen ikinci bir trim 0 bayt bildirir. Bu beklenen bir durumdur.
- `--docker` etiketli imajları asla kaldırmaz. `--docker-volumes` ayrıca kullanılmayan birimleri kaldırır; bu veriyi siler ve yalnızca CLI'dan kullanılabilir. `--docker` bir yedek sırasında bile çalışır.

Bir deponun Docker depolamasının daha derin temizliği için `rdc repo prune` kullanın (`--apply`'a kadar deneme çalıştırması).

## Otomatik boyut politikası

Bir politika, çevrimiçi otomatik büyütmeyi ve zamanlanmış trim'leri etkinleştirir. Makine politikaları birkaç dakikada bir uygular.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Bayrak | Anlamı | Varsayılan |
|---|---|---|
| `--auto-grow` | Dosya sistemi eşiği aştığında çevrimiçi büyür | kapalı |
| `--max-quota` | Otomatik büyütme için tavan. `--auto-grow` ile zorunludur: onu ayarlamak havuzun aşırı tahsisine onay vermektir | yok |
| `--grow-threshold` | Büyümeyi tetikleyen dosya sistemi kullanım yüzdesi | 85 |
| `--grow-step` | Adım başına büyüme: mutlak (`10G`) veya yüzde (`20%`) | 20% |
| `--grow-when-free-bytes` | Boş alan bu boyutun altına düştüğünde de büyür | kapalı |
| `--auto-trim` | Zamanlanmış trim'leri çalıştırır | kapalı |
| `--trim-interval` | Trim'ler arasındaki en az saat | 24 |

Korumalar:

- Otomatik büyütme, havuzun boş alanı bir rezervin altındayken reddeder.
- Otomatik büyütme, aynı deponun iki büyütmesi arasında bekler ve `--max-quota` değerini asla aşmaz.
- Hiçbir şey otomatik küçülmez. Üst sınırı düşürmek depo bağlı değilken elle yapılan bir `repo resize` olarak kalır.
- Depo başına bir ayar makine genelindeki varsayılanı geçersiz kılar ve tekrarlanan bir `policy set` yalnızca verilen bayrakları değiştirir.

Aynı komut [kaynak limitlerini](/tr/docs/repositories-limits) de ayarlar.

## İlgili sayfalar

- [Depolar](/tr/docs/repositories)
- [Temizleme](/tr/docs/pruning)
- [İzleme](/tr/docs/monitoring)
