---
title: "Veri Depoları"
description: "Şifreli depoları tutan depolama havuzunu boyutlandırın, büyütün ve bir arka uç seçin."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: tr
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Veri Depoları

Veri deposu, bir makinede şifreli depoları tutan depolama havuzudur. `rdc machine setup` varsayılan olarak sunucunun kendi diskinde yerel bir veri deposu oluşturur. Bu arka uç hemen her tek makineli dağıtıma uygundur ve sunucu dışında hiçbir şey gerektirmez.

## Veri deposunu boyutlandırma

`rdc machine setup` üzerindeki `--datastore-size`, kullanılabilir diskin bir yüzdesini (`95%`, varsayılan) ya da `50G` veya `1T` gibi mutlak bir boyutu alır. Depolar `repo create` sırasında ayrıca boyutlandırılır ve çalışırken büyüyebilir; bu yüzden aşırı ayırma gereksizdir.

Bir makinedeki boş alanı denetleyin:

```bash
rdc machine status server-1 --system
```

## Veri deposunu büyütme

Ek bir yerel veri deposu, yani `rdc datastore list` çıktısında görünen bir veri deposu, çevrimdışı yeniden boyutlandırılır. İçindeki depoları durdurun, veri deposunu ayırın, boyutunu değiştirin ve yeniden bağlayın:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Yeniden boyutlandırma yarıda kesilirse aynı komutu yeniden çalıştırın. Komut kalan işi tamamlar.

Ceph üzerindeki bir veri deposu yalnızca büyür ve bağlıyken büyür. Bu komutu veri deposunu tutan makinede çalıştırın:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

`rdc machine setup` komutunun oluşturduğu veri deposu bu listede yer almaz. Onu kullanımdayken, doğrudan makinenin üzerinde genişletin:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Veri deposunun içindeki depo birimleri ayrıca `rdc repo expand` (çalışan) veya `rdc repo resize` (durdurulmuş) ile büyütülür.

## Paylaşılan depolama için Ceph kullanma

Paylaşılan veya ölçek genişleten depolama için bunun yerine veri deposunu harici bir Ceph kümesinde oluşturun. Veri deposu bir Ceph blok imajında (RBD) durur, makineler arasında taşınabilir ve üzerindeki fork'lar yerel bir veri deposundaki kadar hızlıdır.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Seçenek | Açıklama |
|--------|-------------|
| `--backend <type>` | `local` (makinenin kendi diskinde, makinede kalır) veya `rbd` (Ceph, makineler arasında taşınabilir) |
| `--pool <name>` | Ceph havuzu, varsayılan olarak `rbd` |
| `--image <name>` | RBD imaj adı, varsayılan olarak veri deposu adı |
| `--cluster <name>` | Veri deposunu bir Kubernetes kümesine bağlar; bu durumda yalnızca Kubernetes depolarını tutar |

Yapılandırma yalnızca havuz ve imaj adlarını saklar. Ceph anahtar halkaları makinelerde kalır.

## Adlandırılmış bir veri deposunda depo oluşturma

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Bir veri deposunu taşıma veya kullanımdan kaldırma

| Görev | Komut |
|------|---------|
| Durumu gösterme | `rdc datastore status <datastore>` |
| Başka bir makineye bağlama | `rdc datastore attach <datastore> --to <machine>` |
| Artık olmayan bir makineden devralma | `rdc datastore attach <datastore> --to <machine> --force` |
| Makinesinden ayırma | `rdc datastore detach <datastore>` |
| Bir veri deposunu fork'lama | `rdc datastore fork <datastore> --tag <tag>` |
| Silme | `rdc datastore delete <datastore>` |

Ceph üzerindeki bir veri deposu aynı anda tek bir makineye aittir. `--force` eski makineyi dışarıda bırakır ve o makine geri döndüğünde veri deposuna dokunmaz. Bunun için veri deposunu kullanan her makinede güncel bir sürüm gerekir: her birini `rdc machine setup <machine>` ile güncelleyin ve bir kez yeniden başlatın. Eski bir sürüm veri deposunun kime ait olduğunu bilmez ve onu ikinci kez bağlayabilir; bu da veriyi yok eder. Ayrıca tüm veri depoları için tek bir Ceph bağlantısı kullanır; bu yüzden onu birinden dışlamak diğerlerini de durdurur.

Sahip olarak hiçbir makine kayıtlı değilse veri deposunu en son eski bir sürüm kullanmış olabilir ve tek başına `--force` reddedilir. `--old-machine-is-gone` seçeneğini yalnızca o makine kapalı kalacaksa veya eski sürümünü bir daha asla başlatmayacaksa ekleyin. Bir fork, artık olmayan bir makineden devralınamaz: üst veri deposunun yeni bir fork'unu oluşturun.

Her makinenin Ceph anahtarı `mon 'profile rbd'` ve `osd 'profile rbd pool=<pool>'` yetkilerine ihtiyaç duyar. Daha dar bir anahtarla veri deposu yeniden başlatmadan sonra ayrılmış kalır ve `--force` reddedilir.

## İlgili sayfalar

- Üç komutluk başlangıç için [Makine Kurulumu](/tr/docs/setup)
- İki arka ucun nasıl karşılaştırıldığı için [Mimari](/tr/docs/architecture)
- Kümeler ve kalıcı birimler için [Kubernetes](/tr/docs/kubernetes)
- Depo oluşturma ve yeniden boyutlandırma için [Depolar](/tr/docs/repositories)
