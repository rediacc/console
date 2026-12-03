---
title: Depolama ve Şifreleme
description: Depoların LUKS ile nasıl şifrelendiği, iki veri deposu arka ucu ve Kubernetes depoları
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: tr
sourceHash: "ba59d5b5e6625120"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Depolama ve şifreleme

Depolar, makine başına bir veri deposunda tutulan, LUKS ile şifrelenmiş disk imajlarıdır. Bu sayfa şifreleme modelini, iki veri deposu arka ucunu ve Kubernetes depolarını kapsar. Genel tasarım için bkz. [Mimari](/en/docs/architecture).

## LUKS şifreleme

Depolar, sunucunun veri deposunda (varsayılan `/mnt/rediacc`) saklanır. Her depo:

1. Kimlik bilgisi adı verilen, rastgele üretilmiş bir şifreleme parolasına sahiptir.
2. Tek bir imaj dosyasıdır: `{datastore}/repos/{guid}.img`.
3. Erişildiğinde `cryptsetup` ile açılır.

Kimlik bilgisi CLI yapılandırmasında saklanır ve sunucuda **asla** tutulmaz; bu yüzden onsuz veri okunamaz. Otomatik başlatma etkinse ikincil bir anahtar dosyası sunucuda kalır ve depo açılışta bağlanır.

## Depolama arka uçları

Arka uç, `datastore init` sırasında bir kez seçilir.

| Arka uç | Baytlar nerede durur | Fork nasıl çalışır |
|---|---|---|
| **Yerel** (varsayılan) | Makinenin diskinde, içinde LUKS imajları bulunan döngü destekli bir BTRFS dosya sistemi | Tek bir `cp --reflink=always` |
| **Ceph RBD** | Harici bir Ceph kümesinden, üzerinde düz BTRFS bulunan bir RBD imajı | RBD anlık görüntüsü, koruma ve klonlama |

Her iki arka uç da aynı depo modelini sunar; bu yüzden `repo` komutları, yedekler ve fork'lar aynı davranır. Ceph ile veri deposu katmanında LUKS kullanılmaz ve kiracı başına yalıtım RADOS ad alanlarından gelir. Her arka ucu başlatmak için [Makine Kurulumu](/en/docs/setup), veri deposu komutları için [Sunucu Başvurusu](/en/docs/server-reference) sayfasına bakın.

## Kubernetes depoları

Bir makine **kümelere** de ev sahipliği yapabilir. Küme kapsayıcıdır, Kubernetes deposu ise onun içindeki bir ad alanıdır.

- Her düğümün küme durumu, yazarken kopyalanan (copy-on-write) bir imaj dosyasında durur; böylece bir küme, imaj kümesi olarak fork'lanır ve taşınır.
- Kubernetes deposu, `<repo>` ad alanı ile ona ait birimlerdir. Kalıcı birimler ayrı copy-on-write birimleridir; bu da depo başına fork'ları bağımsız tutar.
- `KUBECONFIG`, Docker depoları için `DOCKER_HOST`'un enjekte edildiği gibi enjekte edilir.

`rdc cluster fork` verisi dahil bir kümenin tamamını klonlar, `rdc cluster migrate` ise kısa bir geçişle onu başka bir makineye veya veri merkezine taşır. Model, komutlar ve ölçülen geçiş süreleri için bkz. [Kubernetes](/en/docs/kubernetes).

## İlgili sayfalar

- [Mimari](/en/docs/architecture)
- [Makine Kurulumu](/en/docs/setup)
- [Kubernetes](/en/docs/kubernetes)
