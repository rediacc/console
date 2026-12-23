---
title: "Temizleme"
description: "Disk alanını geri kazanmak ve durumu tutarlı tutmak için yetim veri deposu yapıtlarını, bilinmeyen depo imajlarını ve yerel yapılandırma kalıntılarını kaldırın."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: tr
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Temizleme

Temizleme, artık canlı bir kaynakla eşleşmeyen durumu kaldırır. İki komut iki kapsamı kapsar ve biri diğeri olmadan çalışır. İkisi de varsayılan olarak değişiklikleri uygular; bu yüzden önce `--dry-run` çalıştırın.

| Komut | Temizlediği |
|---|---|
| `rdc machine prune <machine>` | Makinedeki veri deposu yapıtları ve isteğe bağlı olarak yetim veya bilinmeyen depo imajları |
| `rdc config prune` | Yerel yapılandırmadaki kalıntılar: sertifika önbelleği, süresi dolmuş arşivler, sarkan başvurular |

Parça deposundaki anlık görüntüler burada temizlenmez. Sunucu bunları bir [saklama politikası](/en/docs/backup-restore-retention) altında temizler. Canlı depoların içindeki alanı geri kazanmak için [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) kullanın.

## Makine temizliği

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Temel çalıştırma, silinen depoların geride bıraktıklarını temizler: boş bağlama dizinleri, eski kilit dosyaları, sonlandırılmış yedek çalıştırmalarından kalan anlık görüntüler, yetim VS Code sandbox'ları, yetim güvenlik duvarı zincirleri ve artık etkin olmayan depoların yetim SSH `authorized_keys` girdileri. Bazı kategoriler diğerlerini açığa çıkarır; bu yüzden ikinci bir çalıştırma art arda gelenleri yakalar. Temiz bir veri deposu, deneme çalıştırmasını `No orphaned resources found. Datastore is clean.` ile bitirir.

### Depo imajlarını silme

İsteğe bağlı iki bayrak ayrıca depo imajlarını siler. İkisi de önce denetler: makinede bağlı veya çalışan bir depo bildirilir ve atlanır; `--force-delete-mounted` bunu geçersiz kılar.

- `--orphaned-repos` kabadır. `~/.config/rediacc/` içindeki tüm yapılandırma dosyalarında bulunmayan her imajı siler; başka araçlarla yapılan fork'lar dahil.
- `--prune-unknown` cerrahidir ve rutin temizlik için seçimdir. Yalnızca hiçbir yapılandırmada olmayan ve makinenin durum aynasında fork işareti taşımayan imajları siler.

### Aşama 3: `--prune-unknown` (cerrahi)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Durum aynası var olmadan önce oluşturulan ve o zamandan beri yeniden bağlanmayan depolar, ne olurlarsa olsunlar `rdc repo list -m` çıktısında `unknown` olarak görünür. Silmeden önce deneme çalıştırmasını gözden geçirin.

## Yapılandırma temizliği

`rdc config prune` yalnızca yerel yapılandırma dosyası üzerinde, SSH olmadan çalışır. Üç kovayı temizler:

1. Deposu, makinesi veya GUID'i artık yapılandırmada olmayan **sertifika önbelleği girdileri**.
2. 90 günden uzun süre önce silinmiş **süresi dolmuş arşivlenmiş depolar**. Daha yeni girdiler korunur ve kalan günlerle bildirilir, çünkü her biri deposunun yedeklerini açan disk anahtarını içerir.
3. **Sarkan başvurular**: artık var olmayan bir stratejiye bağlı bir makine ve artık var olmayan bir depoyu adlandıran strateji filtreleri.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Bayrak | Etki |
|------|--------|
| `--purge-archived` | Ek süreye bakmadan arşivlenmiş her depoyu disk anahtarıyla birlikte siler. Bu depoların yedekleri artık açılamaz. Önce sorar, ajanlar reddedilir |
| `--orphan-repos` | Hiçbir makineye yerleştirilmemiş depo girdilerini kaldırır. Kimlik bilgileri kalıcı olarak kaybolur; bu yüzden önce `rdc config reconcile` çalıştırın |
| `--gone-machine-repos` | Artık yapılandırmada olmayan bir makineye yerleştirilmiş girdileri arşivler. Yalnızca bu kovayı seçer |

Etkin kaynaklara, kimlik bilgilerine, hesap bloğuna ve bilinen ana makinelere asla dokunulmaz.

## Taşıma: durum aynası geri doldurma

`--prune-unknown` arkasındaki ayna, fork sırasında ve her depo durumu kaydında yazılır; bu yüzden hiç yeniden bağlanmamış eski bir deponun aynası yoktur. Geri doldurma makinede bir operatör işidir: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Güvenlik

- **Birden fazla yapılandırma.** `--orphaned-repos` her yapılandırma dosyasını okur; bu yüzden `production.json` içindeki bir depo, `staging.json` karşısında yapılan bir temizlikte korunur. Eski bir yapılandırma bu korumayı kaybeder.
- **Arşivlenmiş girdiler.** `--archive-config` ile kaldırılan bir depo 90 gün boyunca `rdc repo admin archive restore <guid>` ile geri yüklenebilir. Yedekleri de bu süre boyunca saklanır. Sonrasında her iki temizleme komutu da girdiyi siler.
- **İmajlar için ek süre.** `rdc machine prune --orphaned-repos`, arşivlenmiş bir deponun imajını makinede 7 gün bırakır. `--grace-days`, `defaults.pruneGraceDays` değerinden, o da 7'den önceliklidir. Varsayılanı `rdc config field set --pointer /defaults/pruneGraceDays --new 14` ile ayarlayın. Bu, 90 günü kısaltmaz.

## İlgili sayfalar

- [Saklama ve depolama](/en/docs/backup-restore-retention)
- [Depolar](/en/docs/repositories)
- [Yedek İndirme](/en/docs/backup-download)
