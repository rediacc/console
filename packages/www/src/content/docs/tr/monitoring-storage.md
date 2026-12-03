---
title: "İzleme: Depolama Sağlığı ve Scrub"
description: "Kota, paylaşılan ve geri kazanılabilir alan için depolama sağlığı raporunu okuyun ve haftalık BTRFS scrub'ını denetleyin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: tr
sourceHash: "6f258ffac35d97e0"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# İzleme: depolama sağlığı ve scrub

Depolar seyrek BTRFS imajlarıdır ve fork'lar blokları üst depoyla paylaşır. Depolama sağlığı raporu, her deponun havuza gerçekte neye mal olduğunu gösterir; haftalık scrub ise sessiz bozulmayı algılar.

## Depolama sağlığı raporu

```bash
rdc machine status server-1 --storage-health
```

| Sütun | Anlamı |
|---|---|
| Quota | Deponun büyüyebileceği en büyük boyut |
| Allocated | İmajın şu anda havuzda kapladığı alan |
| Unique | Yalnızca bu depoya ait veri |
| Shared | Reflink'ler aracılığıyla diğer depolarla yeniden kullanılan bloklar |
| Reclaimable | Artık kullanılmayan ayrılmış alan; [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) onu geri verir. Bağlı değilken `-` |
| Discards | Şifreli birimin discard'ları geçirip geçirmediği |
| Divergence | İmajın bu depoya özgü payı |
| Frag | GB başına extent sayısı; yalnızca bilgi amaçlı |

Kota ve ayırma kasıtlı olarak farklıdır. 20 GB kotalı ve 6 GB depolayan bir depo havuza yaklaşık 6 GB'a mal olur; bu yüzden toplam kota havuz boyutunu aşabilir.

Tablonun altında bir havuz özeti, doluluk düzeyini ve yedek anlık görüntülerinin ne kadar alanı sabitlediğini gösterir. Bir yedek çalışırken anlık görüntüsü paylaşılan bloklara başvurmaya devam eder; bu yüzden silmeler ve trim işlemleri döngü bitene kadar daha az alan açar. Yarıda kalan yedeklerden eski anlık görüntüler otomatik olarak ya da `rdc machine prune` ile kaldırılır. İkinci bir özet sanal boyutu, benzersiz veriyi, paylaşılan veriyi ve verimliliği verir. Tek bir üst depodan çok fork olduğunda yüzde 100'e yakın verimlilik normaldir.

Tarama 5 ila 15 saniye sürer.

### Parçalanma hakkında

Frag sütunu copy-on-write imajının extent'lerini sayar; bu yüzden veritabanı ve konteyner iş yüklerinde yüksek okunur ve SSD'lerde okuma hızını öngörmez. Bilerek bir birleştirme (defragment) komutu yoktur: birleştirme fork'ların ve anlık görüntülerin paylaşımını bozar ve havuz kullanımını şişirebilir. Bkz. [kıyaslama](/en/blog/i-benchmarked-btrfs-fragmentation).

## Haftalık scrub

Her makine haftalık bir BTRFS scrub çalıştırır: Pazar günü makine saatiyle 02:00'de, bir saate kadar rastgele gecikmeyle ve boşta G/Ç önceliğinde. SSD'de 100 GB başına yaklaşık 8 dakika bekleyin. Zamanlayıcı, bir renet yükseltmesinden sonra otomatik olarak kurulur.

Son sonuç, `rdc machine status server-1 --system --output json` çıktısında `scrub_status` olarak görünür.

| Durum | Anlamı |
|---|---|
| `ok` | Son scrub hata bulmadı |
| `never_run` | Zamanlayıcı yeni kuruldu |
| `overdue` | Son scrub 14 günden uzun süre önceydi |
| `errors_found` | Sağlama toplamı uyuşmazlıkları; bkz. `total_errors` ve `uncorrectable` |
| `failed` | Scrub bir hatayla çıktı |

Düzeltilemez bloklar onarılamaz; çünkü tek diskli BTRFS ikinci bir kopya tutmaz. Etkilenen depoyu en son yedekten geri yükleyin ([Yedekleme ve geri yükleme](/en/docs/backup-restore)).

### Hemen scrub çalıştırma

Bir elektrik kesintisinden veya disk taşımasından sonra:

```bash
rdc term connect server-1 -c "sudo renet maintenance scrub --datastore /mnt/rediacc"
```

## İlgili sayfalar

- [İzleme](/en/docs/monitoring)
- [Depolar](/en/docs/repositories)
- [Sınırlar](/en/docs/limits)
