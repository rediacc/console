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
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Zamanlanmış Yedekler

Strateji; bir yedekleme modu, isteğe bağlı bir bant genişliği sınırı, depo filtreleri ve bir saklama politikası içeren adlandırılmış bir zamanlamadır. Stratejiler makinelere bağlanır ve bir dağıtım, bağlı olanları makinede zamanlayıcılara dönüştürür.

Yaygın bir kurulum, her özgün depo için saatlik bir sıcak strateji ile [uygulama tutarlı anlık görüntüler](/tr/docs/backup-restore-cold) gerektiren depolar için haftalık bir soğuk stratejidir. Ortak hücreler bir kez saklanır.

## Strateji tanımlama

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| Seçenek | Etki |
|--------|--------|
| `--destination <name>` | Hedef için bir etiket. Bir yedek deposu seçmek için `--target <storeId>` ekleyin, bkz. [Yedekleme Hedefleri](/tr/docs/backup-destinations) |
| `--cron <expression>` | `"0 2 * * *"` gibi zamanlama |
| `--mode <hot\|cold>` | Yedekleme modu |
| `--bwlimit`, `--read-bwlimit`, `--cpu-limit` | Yükleme, disk okuma ve CPU sınırları. `none` son ikisini temizler |
| `--include <repos>`, `--exclude <repos>` | Virgülle ayrılmış filtreler. Birini ayarlamak diğerini temizler ve `none` bir filtreyi temizler |
| `--include-forks`, `--no-include-forks` | Stratejinin kapsadığı her deponun fork'larını da yedekler. Varsayılan olarak kapalıdır |
| `--retention <spec>` | Örneğin `last=7,daily=7,weekly=4,monthly=6`. `none` onu kaldırır. Hangi uygulamalara ulaştığı için bkz. [Politika tanımlama](/tr/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`, `--repo-rpo`, `--repo-cell-size` | Bkz. [Kritik seviye yedekler](/tr/docs/backup-restore-critical) |
| `--enable`, `--disable` | Stratejiyi açar veya kapatır |

Bilinmeyen adlar, strateji kaydedilirken reddedilir.

Listelemek ve incelemek için `rdc backup strategy list` ve `rdc backup strategy show <name>` kullanın. Kaldırmak için `rdc backup strategy remove <name>` kullanın; her makineden çıkarmak için `--unbind`, yalnızca bir hedefi kaldırmak için `--destination <name>` ekleyin.

## Özgün depolar ve fork'lar

Bir strateji özgün depoları yedekler. Fork, üzerinde çalışmak için bir kopyadır; bu yüzden yedeklenmesi isteğe bağlıdır. `--include` olmadan bir strateji, yapılandırmada kayıtlı fork'lar dışında veri deposundaki her şeyi kapsar. Yapılandırmanın bilmediği bir depo kapsamda kalır.

| Yedeklenecek | Kullanın |
|------------|-----|
| Bir özgün depo | `--include orders` |
| Bir fork | `--include orders:test` |
| Bir özgün depo ve fork'ları | `--include 'orders:*'` |
| Tüm fork'lar | `--include-forks` |

`--include`, bir stratejiyi listelediği adlarla sınırlar. Her şeyi kapsayan bir stratejiye tek bir fork eklemek için fork'a `--repo-rpo orders:test=24h` ile bir hedef verin ya da ikinci bir strateji kullanın. `--exclude orders` özgün depoyu, `--exclude 'orders:*'` ise fork'larını da dışarıda bırakır.

Bir bilgisayarda rdc ile bir fork oluşturmak, silmek veya promote etmek, dağıtılmış zamanlamayı günceller. Barındırılan hizmet üzerinden çalışan bir komuttan sonra, bir yedekleme sürerken ve zamanlayıcılar hiçbir hesap sunucusu belirtmediğinde zamanlama olduğu gibi kalır. rdc bu durumda bunu söyler ve `rdc backup schedule -m server-1` zamanlamayı günceller. Promote işleminden sonra özgün depo yedeklerini korur; bundan sonra promote edilen veri yedeklenir.

Yapılandırmada özgün depo silindiğinde ya da bir fork yeniden adlandırıldığında fork, zamanlayıcıların hâlâ dışarıda bıraktığı bir özgün depo haline gelebilir. `rdc backup status` böyle bir uygulamanın adını verir ve 1 koduyla çıkar.

rdc 4.0.1 ile dağıtılmış bir zamanlama fork'ları da yedekler. Güncellemeden sonra `rdc backup schedule -m server-1` komutunu, zamanlamayı dağıtan yapılandırmadan bir kez çalıştırın. Çalıştırma önce kapsamda kalan özgün depoları ve dışarıda bırakılan fork'ları yazdırır; `--dry-run` aynısını hiçbir değişiklik yapmadan yazdırır. O zamana kadar yedeklenen fork'ların adları, kimlikleriyle birlikte bir uyarıda belirtilir, çünkü başka bir yapılandırmada bunlardan biri özgün depo olarak kayıtlı olabilir. Daha önce saklanmış anlık görüntüler silinmez.

`--include-forks` kullanmadan önce, yapılandırmayı paylaşan her bilgisayarda rdc'yi güncelleyin: rdc 4.0.1 yapılandırmayı kaydederken bu ayarı atar.

## Bağlama ve dağıtma

Hiçbir makineye bağlı olmayan bir strateji asla dağıtılmaz. Bağlama yalnızca yerel yapılandırmayı değiştirir; bu yüzden bir dağıtıma kadar makineye dokunulmaz.

1. Bağlayın: `rdc backup strategy bind hourly-hot --machine server-1`. `unbind` ile geri alın.
2. Önizleyin: `rdc backup schedule -m server-1 --dry-run`. Her stratejiyi `created`, `updated`, `unchanged` veya `removed` olarak listeler.
3. Dağıtın: `rdc backup schedule -m server-1`. Her strateji veya bağlama değişikliğinden sonra yeniden çalıştırın. Son strateji devre dışı bırakıldıktan veya bağlaması kaldırıldıktan sonra bu komut zamanlayıcıları makineden kaldırır. O zamana kadar çalışmaya devam ederler. Komut önce sorar, çünkü bu işlem o makinedeki tüm zamanlanmış yedekleri durdurur ve başka bir yapılandırmanın zamanlayıcıları da aynı görünebilir. Bir betik bunu `--adopt-origin` ile onaylar.

Dağıtım yalnızca içeriği değişen zamanlamalara dokunur; bu yüzden tekrarı hiçbir şey yapmaz. Değişmek üzere olan bir strateji için bir yedek çalışıyorsa dağıtım, onu iptal etmeyi ya da çalışmayı öldürmeden değişikliği bir sonraki tetiklenmede uygulayan `--force` vermeyi öneren bir ipucuyla durur. `--reset-failed`, başarılı bir dağıtımdan sonra makinenin önceki başarısız çalıştırmalara ilişkin kaydını temizler ve varsayılan olarak kapalıdır; böylece önceki hatalar uyarı sistemi için görünür kalır.

Dağıtım, yeni zamanlayıcıları makinedekilerle karşılaştırır. Daha seyrek yedeklenecek her asıl depoyu, en uzun aralık ya da haftadaki yedek sayısıyla, öncesi ve sonrası olarak bildirir. Bir saat içindeki birkaç yedek tek sayılır. Bir kişiye bilgi verilir ve dağıtım sürer, bir yapay zeka ajanı ise reddedilir. Makinenin kendisinde `systemctl edit` ile ayarlanmış bir zaman yürürlükte kalır ve karşılaştırılmaz.


## Çalıştırma, inceleme ve iptal

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run`, hiçbir zamanlayıcı dağıtılmamış olsa bile bir yedeği hemen başlatır. `status` zamanlayıcıları, son sonuçları ve hedef başına bir satırı gösterir, kendi yedeği durmuş olan her depoyu da adıyla belirtir. Hiçbir zamanlamanın kapsamadığı bir fork isteğe bağlı olarak listelenir ve bulgu sayılmaz. Hepsi üzerinde işlem yapmak için strateji adını atlayın.

## Büyük depoları sık stratejilerin dışında tutma

Büyük, tamamen yeniden üretilebilir bir depo ya da yedeği aralıktan uzun sürecek bir depo, `--include` ile haftalık bir stratejiye aittir; çünkü bir taşma, sırasındaki her zamanlayıcı tetiklenmesini düşürür ([Soğuk anlık görüntüler](/tr/docs/backup-restore-cold)). Yalnızca ham kaynakları yedeklemek çoğunlukla yeterlidir.

## Havuz alanı ve kesintiler

Her çalıştırma, anlıktaki bir veri deposu anlık görüntüsünden çalışır; böylece depolar yazmaya devam ederken veri tutarlıdır. Çalıştırma bitene kadar bu anlık görüntü paylaşılan blokları sabitler; bu yüzden silmeler ve [trim işlemleri](/tr/docs/repositories-storage#reclaim-space-with-trim) daha az alan açar. [Depolama sağlığı raporu](/tr/docs/monitoring#storage-health) ne kadarının sabitlendiğini gösterir. Bir durdurma veya yeniden başlatma aktarımı iptal eder ve sonraki çalıştırma zaten saklanmış hücrelerden devam eder.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/tr/docs/backup-restore)
- [Yedekleme Hedefleri](/tr/docs/backup-destinations)
- [Saklama ve depolama](/tr/docs/backup-restore-retention)
