---
title: "Zamanlanmış Yedekler"
description: "Adlandırılmış yedekleme stratejileri tanımlayın, makinelere bağlayın, makinede zamanlamalar olarak dağıtın ve yedekleri çalıştırın, inceleyin veya iptal edin."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: tr
sourceHash: "9abc81b10c621981"
sourceCommit: "b6bcdfd60d408f1e1fdb52e1d606f054f5ae3bb3"
---

# Zamanlanmış Yedekler

Strateji; bir yedekleme modu, isteğe bağlı bir bant genişliği sınırı, depo filtreleri ve bir saklama politikası içeren adlandırılmış bir zamanlamadır. Stratejiler makinelere bağlanır ve bir dağıtım, bağlı olanları makinede zamanlayıcılara dönüştürür.

Yaygın bir kurulum, her depo için saatlik bir sıcak strateji ile [uygulama tutarlı anlık görüntüler](/en/docs/backup-restore-cold) gerektiren depolar için haftalık bir soğuk stratejidir. Ortak hücreler bir kez saklanır.

## Strateji tanımlama

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include shop,mail --enable
```

| Seçenek | Etki |
|--------|--------|
| `--destination <name>` | Hedef için bir etiket. Bir yedek deposu seçmek için `--target <storeId>` ekleyin, bkz. [Yedekleme Hedefleri](/en/docs/backup-destinations) |
| `--cron <expression>` | `"0 2 * * *"` gibi zamanlama |
| `--mode <hot\|cold>` | Yedekleme modu |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Yükleme, disk okuma ve CPU sınırları. `none` son ikisini temizler |
| `--include <repos>`, `--exclude <repos>` | Virgülle ayrılmış filtreler. Birini ayarlamak diğerini temizler ve `none` bir filtreyi temizler |
| `--retention <spec>` | Örneğin `last=7,daily=7,weekly=4,monthly=6`. `none` onu kaldırır |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Bkz. [Kritik seviye yedekler](/en/docs/backup-restore-critical) |
| `--enable`, `--disable` | Stratejiyi açar veya kapatır |

`--include` olmadan bir strateji veri deposundaki her depoyu kapsar. Çıplak bir ad depoyu ve fork'larını, `name:tag` ise tek bir fork'u kapsar. Bilinmeyen adlar, strateji kaydedilirken reddedilir.

Listelemek ve incelemek için `rdc backup strategy list` ve `rdc backup strategy show <name>` kullanın. Kaldırmak için `rdc backup strategy remove <name>` kullanın; her makineden çıkarmak için `--unbind`, yalnızca bir hedefi kaldırmak için `--destination <name>` ekleyin.

## Bağlama ve dağıtma

Hiçbir makineye bağlı olmayan bir strateji asla dağıtılmaz. Bağlama yalnızca yerel yapılandırmayı değiştirir; bu yüzden bir dağıtıma kadar makineye dokunulmaz.

1. Bağlayın: `rdc backup strategy bind hourly-hot --machine server-1`. `unbind` ile geri alın.
2. Önizleyin: `rdc backup schedule -m server-1 --dry-run`. Her stratejiyi `created`, `updated`, `unchanged` veya `removed` olarak listeler.
3. Dağıtın: `rdc backup schedule -m server-1`. Her strateji veya bağlama değişikliğinden sonra yeniden çalıştırın. Son strateji devre dışı bırakıldıktan veya bağlaması kaldırıldıktan sonra bu komut zamanlayıcıları makineden kaldırır. O zamana kadar çalışmaya devam ederler. Komut önce sorar, çünkü bu işlem o makinedeki tüm zamanlanmış yedekleri durdurur ve başka bir yapılandırmanın zamanlayıcıları da aynı görünebilir. Bir betik bunu `--adopt-origin` ile onaylar.

Dağıtım yalnızca içeriği değişen zamanlamalara dokunur; bu yüzden tekrarı hiçbir şey yapmaz. Değişmek üzere olan bir strateji için bir yedek çalışıyorsa dağıtım, onu iptal etmeyi ya da çalışmayı öldürmeden değişikliği bir sonraki tetiklenmede uygulayan `--force` vermeyi öneren bir ipucuyla durur. `--reset-failed`, başarılı bir dağıtımdan sonra makinenin önceki başarısız çalıştırmalara ilişkin kaydını temizler ve varsayılan olarak kapalıdır; böylece önceki hatalar uyarı sistemi için görünür kalır.

## Çalıştırma, inceleme ve iptal

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run`, hiçbir zamanlayıcı dağıtılmamış olsa bile bir yedeği hemen başlatır. `status` zamanlayıcıları, son sonuçları ve hedef başına bir satırı gösterir, kendi yedeği durmuş olan her depoyu da adıyla belirtir. Hepsi üzerinde işlem yapmak için strateji adını atlayın.

## Büyük depoları sık stratejilerin dışında tutma

Büyük, tamamen yeniden üretilebilir bir depo ya da yedeği aralıktan uzun sürecek bir depo, `--include` ile haftalık bir stratejiye aittir; çünkü bir taşma, sırasındaki her zamanlayıcı tetiklenmesini düşürür ([Soğuk anlık görüntüler](/en/docs/backup-restore-cold)). Yalnızca ham kaynakları yedeklemek çoğunlukla yeterlidir.

## Havuz alanı ve kesintiler

Her çalıştırma, anlıktaki bir veri deposu anlık görüntüsünden çalışır; böylece depolar yazmaya devam ederken veri tutarlıdır. Çalıştırma bitene kadar bu anlık görüntü paylaşılan blokları sabitler; bu yüzden silmeler ve [trim işlemleri](/en/docs/repositories-storage#reclaim-space-with-trim) daha az alan açar. [Depolama sağlığı raporu](/en/docs/monitoring#storage-health) ne kadarının sabitlendiğini gösterir. Bir durdurma veya yeniden başlatma aktarımı iptal eder ve sonraki çalıştırma zaten saklanmış hücrelerden devam eder.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Yedekleme Hedefleri](/en/docs/backup-destinations)
- [Saklama ve depolama](/en/docs/backup-restore-retention)
