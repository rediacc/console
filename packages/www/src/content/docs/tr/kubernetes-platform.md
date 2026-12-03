---
title: "Kubernetes Platformu"
description: "Rediacc kümeleri için depolama, desteklenen dağıtımlar, imaj kayıt defteri, servis URL'leri ve paketlenmiş üçüncü taraf yazılımlar."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: tr
sourceHash: "aadc7f5875e60126"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Kubernetes Platformu

Bu sayfa, bir Rediacc kümesinin iş yüklerinin altında sağladıklarını anlatır: depolama, Kubernetes dağıtımı, imaj çekmeleri ve servis URL'leri. Komutlar için bkz. [Kubernetes](/en/docs/kubernetes) ve [Kubernetes kümeleri](/en/docs/kubernetes-clusters).

## Depolama

Kalıcı birimler ayrı copy-on-write birimleridir; böylece her depo diğerlerinden bağımsız fork'lanır. İki arka uç vardır:

- **Ceph.** Birimler Ceph blok imajlarıdır. Ceph havuzu Kubernetes'in dışında renet tarafından sağlanır ve her küme ile her fork yalıtım için kendi ad alanını alır. Ceph ayrıca düz Docker depolarını destekler ve bir küme fork'u Kubernetes'in altındaki imajları klonlar.
- **Yerel.** Ceph olmadan her birim, makinenin veri deposunda küçük bir copy-on-write imaj dosyasıdır ve fork sırasında klonlanır.

Veri deposu komutları için bkz. [Sunucu Başvurusu](/en/docs/server-reference-storage).

## Dağıtım

| Dağıtım | Durum |
|---|---|
| k3s | Varsayılan, gömülü ve renet tarafından kurulur. Paketlenmiş Traefik'i ve yük dengeleyicisi, Rediacc vekil sunucusu lehine devre dışıdır. |
| Harici | Bir kubeconfig getirin. Sağlık denetimleri ve kubeconfig erişimi çalışır, yaşam döngüsü komutları ise uygulanmadıklarını bildirir. |

Küme fork'u ve taşıması, durumunu gömemeyen bir dağıtımda çalışmayı net bir hatayla reddeder.

## İmaj kayıt defteri

Kontrol düğümlerindeki isteğe bağlı bir pull-through önbelleği, üst akış hız sınırlarından ve reddedilen çekmelerden kaçınır. docker.io, ghcr.io ve quay.io'yu önbelleğe alır. Bir eşler arası ayna, düğümlerin zaten çekilmiş imajları paylaşmasını sağlar ve `rdc cluster create --embedded-registry` ile etkinleştirilir. Kayıt defteri yalnızca bir önbelleğtir; fork'lar ve taşımalar kümenin zaten tuttuğu imajları taşır.

## Servis URL'leri

Kubernetes depo URL'leri ad alanını en soldaki etikete, kümeyi ikinci etikete koyar:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Ad alanları ve fork'lar, üst deponun joker sertifikasını ve DNS kaydını devralır; bu yüzden fork URL'leri hemen canlıdır. Yönlendirici, `rediacc.*` değerleriyle açıklanmış servisleri, yani Docker etiketlerinin Kubernetes karşılığını keşfeder. Bkz. [Ağ İletişimi](/en/docs/networking).

## Üçüncü taraf yazılım

Rediacc, aralarında k3s'in bulunduğu birkaç üçüncü taraf ikili dosyası ile gelir. Sürümlerini, lisanslarını ve kaynak URL'lerini yazdırın:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## İlgili sayfalar

- [Kubernetes](/en/docs/kubernetes)
- [Kubernetes kümeleri](/en/docs/kubernetes-clusters)
- [Mimari](/en/docs/architecture)
