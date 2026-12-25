---
title: Depolama ve Şifreleme
description: Depoların müşterinin yapılandırmasında tutulan bir anahtarla bekleyen veri olarak nasıl şifrelendiği, iki veri deposu arka ucu ve Kubernetes depoları
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: tr
sourceHash: "391171aa807ad2e8"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Depolama ve şifreleme

Her iki depolama arka ucunda da her depo, bekleyen veri olarak kendi anahtarıyla şifrelenir ve anahtar müşterinin yapılandırmasında tutulur. Depolar makine başına bir veri deposunda durur. Bu sayfa şifrelemenin neyi koruduğunu, iki veri deposu arka ucunu ve Kubernetes depolarını kapsar. Genel tasarım için bkz. [Mimari](/en/docs/architecture).

Depolar, sunucunun veri deposunda (varsayılan `/mnt/rediacc`) saklanır. Her depo:

1. Disk anahtarı adı verilen, rastgele üretilmiş bir parolaya sahiptir.
2. Bir bütün olarak şifrelenir: uygulama verileri, Docker imajları ve birimleri dahil.
3. Yalnızca bağlıyken ve yalnızca kendi disk anahtarıyla kilidi açılır.

Disk anahtarı CLI yapılandırmasında saklanır ve sunucuda **asla** tutulmaz; bu yüzden onsuz veri, sunucuda root yetkisine sahip biri ya da disklerinin bir kopyasını elinde tutan biri tarafından bile okunamaz. Otomatik başlatma etkinse ikincil bir anahtar sunucuda kalır ve depo açılışta bağlanır. Bkz. [Otomatik başlatma](/tr/docs/services-autostart).

## Depolama arka uçları

Arka uç, veri deposu oluşturulurken bir kez seçilir.

| Arka uç | Veri nerede durur | Fork'lar |
|---|---|---|
| **Yerel** (varsayılan) | Makinenin kendi diskindeki bir veri deposu | Boyut ne olursa olsun saniyeler içinde hazır, ek disk yalnızca fork değiştikçe kullanılır |
| **Ceph RBD** | Harici bir Ceph kümesindeki bir imaj | Aynısı; ayrıca `rdc datastore fork` ile bütün bir veri deposu tek seferde fork'lanabilir |

Her iki arka uç da aynı depo modelini sunar; bu yüzden `repo` komutları, yedekler ve fork'lar aynı davranır. Ceph ile kiracılar Ceph kümesi içinde birbirinden yalıtılır. Her iki arka uçta da her depo kendi anahtarıyla şifrelenir. Altlarındaki Ceph birimi ikinci kez şifrelenmez. Her arka ucu başlatmak için [Makine Kurulumu](/en/docs/setup), veri deposu komutları için [Sunucu Başvurusu](/en/docs/server-reference) sayfasına bakın.

## Kubernetes depoları

Bir makine **kümelere** de ev sahipliği yapabilir. Küme kapsayıcıdır, Kubernetes deposu ise onun içindeki bir ad alanıdır.

- Bir küme, durumu ve verileri dahil, tek bir birim olarak fork'lanır ve taşınır.
- Kubernetes deposu, `<repo>` ad alanı ile ona ait birimlerdir. Her deponun kalıcı birimleri diğerlerinden bağımsız olarak fork'lanır.
- `KUBECONFIG`, Docker depoları için `DOCKER_HOST`'un enjekte edildiği gibi enjekte edilir.

`rdc cluster fork` verisi dahil bir kümenin tamamını klonlar, `rdc cluster migrate` ise kısa bir geçişle onu aynı Ceph depolamasındaki başka bir makineye taşır. Model, komutlar ve ölçülen geçiş süreleri için bkz. [Kubernetes](/tr/docs/kubernetes).

## İlgili sayfalar

- [Mimari](/en/docs/architecture)
- [Makine Kurulumu](/en/docs/setup)
- [Kubernetes](/en/docs/kubernetes)
