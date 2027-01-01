---
title: "İzleme: Depolama Sağlığı ve Scrub"
description: "Kota, paylaşılan ve geri kazanılabilir alan için depolama sağlığı raporunu okuyun ve haftalık veri deposu bütünlük scrub'ını denetleyin."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: tr
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# İzleme: depolama sağlığı ve scrub

Bir depo diskte yalnızca tuttuğu veri kadar yer kaplar ve fork'lar değişmeyen verileri üst depoyla paylaşır. Depolama sağlığı raporu, her deponun havuza gerçekte neye mal olduğunu gösterir; haftalık scrub ise sessiz bozulmayı algılar.

## Depolama sağlığı raporu

```bash
rdc machine status server-1 --storage-health
```

| Sütun | Anlamı |
|---|---|
| Quota | Deponun büyüyebileceği en büyük boyut |
| Allocated | Deponun şu anda havuzda kapladığı alan |
| Unique | Yalnızca bu depoya ait veri |
| Shared | Fork'lar ve diğer ilişkili depolarla paylaşılan veri |
| Reclaimable | Artık kullanılmayan ayrılmış alan; [`rdc repo trim`](/tr/docs/repositories-storage#reclaim-space-with-trim) onu geri verir. Bağlı değilken `-` |
| Discards | Depo içinde boşaltılan alanın havuza geri dönüp dönmediği |
| Divergence | Deponun yalnızca kendisine özgü payı |
| Frag | Parçalanma puanı; yalnızca bilgi amaçlı |

Kota ve ayırma kasıtlı olarak farklıdır. 20 GB kotalı ve 6 GB depolayan bir depo havuza yaklaşık 6 GB'a mal olur; bu yüzden toplam kota havuz boyutunu aşabilir.

Tablonun altında bir havuz özeti, doluluk düzeyini ve yedek anlık görüntülerinin ne kadar alanı sabitlediğini gösterir. Bir yedek çalışırken anlık görüntüsü paylaşılan verilere başvurmaya devam eder; bu yüzden silmeler ve trim işlemleri döngü bitene kadar daha az alan açar. Yarıda kalan yedeklerden eski anlık görüntüler otomatik olarak ya da `rdc machine prune` ile kaldırılır. İkinci bir özet sanal boyutu, benzersiz veriyi, paylaşılan veriyi ve verimliliği verir. Tek bir üst depodan çok fork olduğunda yüzde 100'e yakın verimlilik normaldir.

Tarama 5 ila 15 saniye sürer.

### Parçalanma hakkında

Frag sütunu veritabanı ve konteyner iş yüklerinde yüksek okunur ve SSD'lerde okuma hızını öngörmez. Bilerek bir birleştirme (defragment) komutu yoktur: birleştirme, fork'ların ve anlık görüntülerin veri paylaşmasını durdurur ve havuz kullanımını şişirebilir.

## Haftalık scrub

Her makine, veri deposu üzerinde haftalık bir bütünlük scrub'ı çalıştırır: Pazar günü makine saatiyle 02:00'de, bir saate kadar rastgele gecikmeyle ve boşta G/Ç önceliğinde. SSD'de 100 GB başına yaklaşık 8 dakika bekleyin. Bu zamanlama, Rediacc ajanı kurulduğunda veya güncellendiğinde otomatik olarak ayarlanır.

Son sonuç, `rdc machine status server-1 --system --output json` çıktısında `scrub_status` olarak görünür.

| Durum | Anlamı |
|---|---|
| `ok` | Son scrub hata bulmadı |
| `never_run` | Scrub zamanlandı ancak henüz çalışmadı |
| `overdue` | Son scrub 14 günden uzun süre önceydi |
| `errors_found` | Sağlama toplamı uyuşmazlıkları; bkz. `total_errors` ve `uncorrectable` |
| `failed` | Scrub bir hatayla çıktı |

Düzeltilemez bloklar onarılamaz; çünkü tek diskli bir veri deposu ikinci bir kopya tutmaz. Etkilenen depoyu en son yedekten geri yükleyin ([Yedekleme ve geri yükleme](/tr/docs/backup-restore)).

### Hemen scrub çalıştırma

Bir elektrik kesintisinden veya disk taşımasından sonra:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Komut, scrub bitince sona erer ve sonuç yazdırmaz. Sonucu `scrub_status` alanında okuyun.

## İlgili sayfalar

- [İzleme](/tr/docs/monitoring)
- [Depolar](/tr/docs/repositories)
- [Sınırlar](/tr/docs/limits)
