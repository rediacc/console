---
title: "Yedek Anlık Görüntüleri"
description: "Parça depolama anlık görüntülerinin nasıl çalıştığı, kotaya neye mal olduğu ve neyi vaat etmedikleri."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: tr
sourceHash: "93eb3b20ceede45c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Yedek Anlık Görüntüleri

Anlık görüntü, bir deponun belirli bir andaki eksiksiz, şifreli kopyasıdır. Yedek deposunun zaten tuttuğu veri asla ikinci kez yüklenmez. Aşağıdaki özellikler bundan çıkar.

## Özellikler

- **Yalnızca değişiklikler maliyetlidir.** İlk çalıştırma yazılmış tüm veriyi yükler. Sonraki çalıştırmalar yalnızca değişen ve deponun henüz tutmadığı veriyi yükler.
- **Aynı veri bir kez saklanır.** Anlık görüntüler değişmeyen verilerini paylaşır; bir depo ve [fork'ları](/en/docs/tutorial-forking) de öyle.
- **Geri yüklemeler yaşla yavaşlamaz.** Her anlık görüntü, bir artış zincirini yeniden oynatmadan doğrudan geri yüklenir. Hiç yazılmamış alan boş kalır; bu yüzden geri yükleme yalnızca verinin ihtiyaç duyduğu kadar disk kullanır.
- **Her anlık görüntü tek başına durur.** Tam bir yedeğin saklanması gerekmez ve bozuk bir artım sonrakileri geçersiz kılmaz.
- **Doğrulama, saklanan her parçayı sağlama toplamına karşı denetler.** Bkz. [Doğrulama ve onarım](/en/docs/backup-restore-verify).
- **Yarıda kesilen çalıştırma devam eder.** Zaten ulaşmış veri yeniden gönderilmez.

## Komutlar

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Seçenek | Etki |
|--------|--------|
| `--dry-run` | Yalnızca planlar. Yine de lisans ve bir hesap sunucusu gerekir |
| `--cold` | Dondurma çevresinde konteynerleri durdurur. Bkz. [Soğuk anlık görüntüler](/en/docs/backup-restore-cold). `--dry-run` ile birleştirilemez |
| `--reseed` | Yerel çapaya güvenmez ve tüm envanteri yükler. Kotayı yeniden ücretlendirir |
| `--accept-identity-change` | Deponun şifreleme kimliği değiştikten veya depo küçüldükten sonra imajı yeni temel olarak alır. Zamanlanmış bir çalıştırma bunu asla taşımaz |
| `--bwlimit <rate>` | Yükleme sınırı, varsayılan olarak sınırsız |
| `--read-bwlimit <rate>` | İmajın diskten okunmasına sınır (varsayılan `50M`, `0` = sınırsız) |
| `--parallelism <n>` | Aynı anda yüklenen parça sayısı (varsayılan 4) |
| `--hash-parallelism <n>` | Özetleme işçileri (varsayılan 1, `0` = CPU başına bir, en fazla 16) |
| `--cpu-limit <percent>` | CPU tavanı, 1-100 (varsayılan 50) |

## Maliyet

Kota, tekilleştirmeden sonraki fiziksel benzersiz saklanan baytları sayar; bu yüzden yavaş değişen bir deponun otuz anlık görüntüsü bire yakın maliyetlidir. `rdc backup usage` saklanan baytları kotaya karşı gösterir. Plan hakları [fiyatlandırma sayfasındadır](/en/pricing). Ücretsiz lisanslı bir makinenin barındırılan yedeği yoktur ve yedekleme komutları onu bir yükseltme mesajıyla reddeder.

## Bir anlık görüntünün vaat etmedikleri

- **Aynı anda tek depo.** Birbirine bağlı iki depo koordine bir çift olarak yakalanmaz.
- **Sürekli çoğaltma değildir.** Son anlık görüntüden sonraki yazmalar kaybolabilir.
- **Sertifikalı WORM değildir.** Hücreler yalnızca oluşturma modunda yazılır, bir makinenin grant'i silemez ve silme, saklama kapsamında sunucu tarafında gerçekleşir. Bu, ele geçirilmiş bir makinenin yedeklerini yok etmesini engeller, ancak bir uyumluluk sertifikası değildir.

## İlgili sayfalar

- [Yedekleme ve Geri Yükleme](/en/docs/backup-restore)
- [Yedekleme Hedefleri](/en/docs/backup-destinations)
- [Saklama ve depolama](/en/docs/backup-restore-retention)
