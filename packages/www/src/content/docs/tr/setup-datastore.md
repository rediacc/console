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
sourceHash: "52f6f62f6b96fb4b"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Veri Depoları

Veri deposu, bir makinedeki depo imajlarını tutan depolama havuzudur. `rdc machine setup` varsayılan olarak yerel bir veri deposu oluşturur: sunucunun kendi diskinde dosya destekli bir BTRFS dosya sistemi. Bu arka uç hemen her tek makineli dağıtıma uygundur ve sunucu dışında hiçbir şey gerektirmez.

## Veri deposunu boyutlandırma

`rdc machine setup` üzerindeki `--datastore-size`, kullanılabilir diskin bir yüzdesini (`95%`, varsayılan) ya da `50G` veya `1T` gibi mutlak bir boyutu alır. Depolar `repo create` sırasında ayrıca boyutlandırılır ve çalışırken büyüyebilir; bu yüzden aşırı ayırma gereksizdir.

Bir makinedeki boş alanı denetleyin:

```bash
rdc machine status server-1 --system
```

## Veri deposunu büyütme

`rdc datastore list` çıktısındaki veri deposunun adını vererek çevrimiçi yeniden boyutlandırın:

```bash
rdc datastore resize ds-server-1 --size 200G
```

Veri deposunun içindeki depo birimleri ayrıca `rdc repo expand` (çalışan) veya `rdc repo resize` (durdurulmuş) ile büyütülür.

## Paylaşılan depolama için Ceph kullanma

Paylaşılan veya ölçek genişleten depolama için bunun yerine veri deposunu harici bir Ceph kümesinde oluşturun. Veri deposu, üzerinde BTRFS bulunan bir RBD imajında durur ve fork'lar BTRFS reflink'leri yerine RBD copy-on-write klonlarını kullanır.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Seçenek | Açıklama |
|--------|-------------|
| `--backend <type>` | `local` (dosya destekli, makinede kalır) veya `rbd` (Ceph, makineler arasında taşınabilir) |
| `--pool <name>` | Ceph havuzu, varsayılan olarak `rbd` |
| `--image <name>` | RBD imaj adı, varsayılan olarak veri deposu adı |
| `--cluster <name>` | Veri deposunu bir Kubernetes kümesine bağlar; bu durumda yalnızca Kubernetes depolarını tutar |

Yapılandırma yalnızca havuz ve imaj adlarını saklar. Ceph anahtar halkaları makinelerde kalır.

## Adlandırılmış bir veri deposunda depo oluşturma

```bash
rdc repo create my-app -m server-1 --datastore ds-server-1 --size 10G
```

## Bir veri deposunu taşıma veya kullanımdan kaldırma

| Görev | Komut |
|------|---------|
| Durumu gösterme | `rdc datastore status <datastore>` |
| Başka bir makineye bağlama | `rdc datastore attach <datastore> --to <machine>` |
| Makinesinden ayırma | `rdc datastore detach <datastore>` |
| Bir veri deposunu fork'lama | `rdc datastore fork <datastore> --tag <tag>` |
| Silme | `rdc datastore delete <datastore>` |

## İlgili sayfalar

- Üç komutluk başlangıç için [Makine Kurulumu](/en/docs/setup)
- İki arka ucun nasıl karşılaştırıldığı için [Mimari](/en/docs/architecture)
- Kümeler ve kalıcı birimler için [Kubernetes](/en/docs/kubernetes)
- Depo oluşturma ve yeniden boyutlandırma için [Depolar](/en/docs/repositories)
