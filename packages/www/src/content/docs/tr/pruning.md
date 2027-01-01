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
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Temizleme

Temizleme, artık canlı bir kaynakla eşleşmeyen durumu kaldırır. İki komut iki kapsamı kapsar ve biri diğeri olmadan çalışır. İkisi de varsayılan olarak değişiklikleri uygular; bu yüzden önce `--dry-run` çalıştırın. Deneme çalıştırması ne makineye ne de yapılandırmaya bir şey yazar.

| Komut | Temizlediği |
|---|---|
| `rdc machine prune <machine>` | Makinedeki veri deposu yapıtları ve isteğe bağlı olarak yetim veya bilinmeyen depo imajları |
| `rdc config prune` | Yerel yapılandırmadaki kalıntılar: sertifika önbelleği, süresi dolmuş arşivler, sarkan başvurular |

Parça deposundaki anlık görüntüler burada temizlenmez. Sunucu bunları bir [saklama politikası](/tr/docs/backup-restore-retention) altında temizler. Canlı depoların içindeki alanı geri kazanmak için [`rdc repo trim`](/tr/docs/repositories-storage#reclaim-space-with-trim) kullanın.

## Makine temizliği

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Temel çalıştırma, silinen depoların geride bıraktıklarını temizler: boş bağlama dizinleri, eski kilit dosyaları, sonlandırılmış yedek çalıştırmalarından kalan anlık görüntüler, yetim VS Code sandbox'ları, yetim güvenlik duvarı zincirleri ve artık etkin olmayan depoların yetim SSH `authorized_keys` girdileri. Bazı kategoriler diğerlerini açığa çıkarır; bu yüzden ikinci bir çalıştırma art arda gelenleri yakalar. Temiz bir veri deposu, deneme çalıştırmasını `No orphaned resources found. Datastore is clean.` ile bitirir.

### Depo imajlarını silme

İsteğe bağlı iki bayrak ayrıca depo imajlarını siler. İkisi de önce denetler: makinede bağlı veya çalışan bir depo bildirilir ve atlanır; `--force-delete-mounted` bunu geçersiz kılar.

- `--orphaned-repos` kabadır. `~/.config/rediacc/` içindeki hiçbir yapılandırma dosyasının adını vermediği her imajı siler; başka araçlarla yapılan fork'lar dahil.
- `--prune-unknown` cerrahidir ve rutin temizlik için seçimdir. Yalnızca bu yapılandırma dosyalarının hiçbirinde bulunmayan ve makinenin durum aynasında fork işareti taşımayan imajları siler.

Bir yapılandırmanın adını verdiği imaj asla silinmez; yapılandırmada kayıtlı bir fork'un türediği imaj da silinmez. Böyle bir üst imajı kaldırmak için önce fork'larını silin: çalıştırma onların adlarını verir. Silinmiş bir deponun imajı yalnızca deponun silindiği makinede kaldırılır. Başka bir makinede, `--force` veya `--grace-days` ne derse desin, yerinde kalır ve çalıştırma onu orada silen komutun adını verir: `rdc repo admin orphan delete <guid>@<machine>`. Arşivlenmiş girdi deponun nerede silindiğini belirtmiyorsa da aynısı geçerlidir. `--force` yalnızca arşivlenmiş imajların ek süresini sona erdirir. Hiçbir soruyu atlamaz. Hesap sunucusunda saklanan bir yapılandırmanın hem sunucudaki kopyası hem de yerel dosyası okunur; bu yüzden henüz yüklenmemiş yerel bir değişiklik de sayılır. Okunamayan bir yapılandırma, `--force` ile bile çalıştırmanın reddedilmesine yol açar ve komut sıfırdan farklı bir kodla çıkar.

Her silmeden hemen önce makine ve tüm yapılandırmalar yeniden okunur. Bu arada bağlanan, geri yüklenen veya kaydedilen bir imaj atlanır ve çalıştırma nedenini belirtir. Bir yapılandırma işlemin ortasında artık okunamaz hale gelirse çalıştırma durur, neyi sildiğini ve neyi bıraktığını JSON çıktısında da bildirir ve 1 koduyla çıkar.

Web konsolunda ve `rdc serve` üzerinden bir çalıştırma yalnızca tek bir yapılandırmayı okur. O yapılandırmanın kendisinin arşivlediği imajları listeler ve hiçbirini silmez. Onları silmek için komutu bir bilgisayarda `rdc` ile çalıştırın.

### Bilinmeyen imajları `--prune-unknown` ile silme

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Durum aynası var olmadan önce oluşturulan ve o zamandan beri yeniden bağlanmayan depolar, ne olurlarsa olsunlar `rdc repo list -m` çıktısında `unknown` olarak görünür. Silmeden önce deneme çalıştırmasını gözden geçirin.

Bir fork'u `rdc repo up` ile başlatmak onun fork olduğunu kaydeder ve `--prune-unknown`, kayıtlı bir fork'u asla silmez. Yalnızca bir yapılandırmanın adlandırdığı bir depo bu şekilde başlatılabilir. Asıl bir depo ancak bu bilgisayarın okuyabildiği bir yapılandırmayla korunur. Listedeki bir imaj başka bir bilgisayardaki bir yapılandırmaya aitse komutu burada `--dry-run` olmadan çalıştırmayın: çalıştırma o imajı silebilir.

Çalıştırma, her imajın GUID'ini, boyutunu ve yaşını, ayrıca okuduğu yapılandırmaları listeler. Başka bilgisayarlardaki yapılandırmalar bunların arasında değildir; bu yüzden onlardan birinin kullandığı bir imaj listede olabilir.

### Push işlemlerinin sakladıklarını kaldırma

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Başka bir makineye yapılan push, imajın bir kopyasını iki makinede de tutar; böylece sonraki push yalnızca farkı gönderir. `--push-bases` bu kopyaları listeler ve başka hiçbir şeyi kaldırmaz. Yalnızca kesin olarak böyle olan bir kopya kaldırılır: makinede veya bir yapılandırmada o push işleminin kaydı vardır. Birinin uygulama olarak açtığı kopya ve çalıştırmanın emin olmadığı her şey yerinde kalır. Önce boşalacak alanı listeler ve sorar. Bu uygulamaların sonraki push işlemi imajın tamamını bir kez gönderir. Bir yapay zekâ ve web konsolunda yapılan bir çalıştırma yalnızca listeyi alır. Silinen bir depo, iki makinedeki kopyalarını da beraberinde götürür ve bir makinenin hangilerini sakladığını söyler. Bunları daha sonra `--push-bases` kaldırır.

## Yapılandırma temizliği

`rdc config prune` yalnızca yerel yapılandırma dosyası üzerinde, SSH olmadan çalışır. Üç kovayı temizler:

1. Deposu, makinesi veya GUID'i artık yapılandırmada olmayan **sertifika önbelleği girdileri**.
2. Yapılandırmadaki başka bir girdide aynı disk anahtarı varsa, 90 günden uzun süre önce silinmiş **süresi dolmuş arşivlenmiş depolar**. Bir disk anahtarının tek kopyasını içeren girdi ne kadar eski olursa olsun kalır ve komut onun adını bildirir. Daha yeni girdiler kalan günlerle bildirilir.
3. **Sarkan başvurular**: artık var olmayan bir stratejiye bağlı bir makine ve artık var olmayan bir depoyu adlandıran strateji filtreleri. Bir yedek stratejisinin `--include` listesindeki bir depo yalnızca silinmişse ya da bir soru sorulduktan sonra listeden çıkarılır, çünkü adı değiştirilen bir uygulama yedeğini kaybederdi. Yeni adı kesin olarak belliyse liste bu adı izler. Bir listedeki son ad her zaman kalır, çünkü boş bir liste tüm özgün depolar anlamına gelir.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Bayrak | Etki |
|------|--------|
| `--purge-archived` | Ne kadar eski olduğuna bakmadan arşivlenmiş her depoyu disk anahtarıyla birlikte siler. Bu depoların yedekleri artık açılamaz. Komut her birini listeler, bir anahtarın tek kopyalarını işaretler ve bir kişiden kayıt sayısını yazmasını ister. Ajanlar reddedilir |
| `--orphan-repos` | Hiçbir makineye yerleştirilmemiş depo girdilerini arşive taşır. Her biri disk anahtarını ve depo gizli değerlerini korur. Bir yapay zekâ bunu yalnızca bir kişinin onayıyla yapar. Önce `rdc config reconcile` çalıştırın |
| `--gone-machine-repos` | Artık yapılandırmada olmayan bir makineye yerleştirilmiş girdileri arşivler. Yalnızca bu kovayı seçer |

Etkin kaynaklara, kimlik bilgilerine, hesap bloğuna ve bilinen ana makinelere asla dokunulmaz.

## Güvenlik

- **Birden fazla yapılandırma.** Her iki bayrak da bilgisayardaki her yapılandırma dosyasını okur; bu yüzden `production.json` içindeki bir depo, `staging.json` karşısında yapılan bir temizlikte korunur. Eski bir yapılandırma bu korumayı kaybeder.
- **Arşivlenmiş girdiler.** `--archive-config` ile kaldırılan bir depo `rdc repo admin archive restore <guid>` ile geri yüklenebilir. 90 gün sonra her iki temizleme komutu da girdiyi siler; ancak girdi disk anahtarının tek kopyasını içeriyorsa silmez. Böyle bir girdi yalnızca bir kişi onu `rdc repo admin archive purge <guid>` ile kalıcı olarak sildiğinde kaybolur.
- **İmajlar için ek süre.** `--force` verilmedikçe her iki bayrak da arşivlenmiş bir deponun imajını, deponun silindiği makinede 7 gün bırakır. `--grace-days`, `defaults.pruneGraceDays` değerinden, o da 7'den önceliklidir. Varsayılanı `rdc config field set --pointer /defaults/pruneGraceDays --new 14` ile ayarlayın. Bu, 90 günü kısaltmaz. Bilgisayarın ve makinenin saatleri farklıysa daha geride olan saat esas alınır.
- **Bütün makineler ve veri depoları.** `rdc machine deprovision` ve `rdc datastore delete`, içindeki bir imajın adı mevcut yapılandırmada yoksa, silinmiş bir uygulama hâlâ orada saklanıyorsa ya da imajlar listelenemiyorsa reddedilir. `--force` bunu değiştirmez. Artık var olmayan veya yanıt vermeyen bir makine yapılandırmadan `rdc machine remove` ile çıkarılır; bu komut hiçbir şeyi yok etmez.

## İlgili sayfalar

- [Saklama ve depolama](/tr/docs/backup-restore-retention)
- [Depolar](/tr/docs/repositories)
- [Yedek İndirme](/tr/docs/backup-download)
