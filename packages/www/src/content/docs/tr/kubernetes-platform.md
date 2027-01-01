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
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes Platformu

Bu sayfa, bir Rediacc kümesinin iş yüklerinin altında sağladıklarını anlatır: depolama, Kubernetes dağıtımı, imaj çekmeleri ve servis URL'leri. Komutlar için bkz. [Kubernetes](/tr/docs/kubernetes) ve [Kubernetes kümeleri](/tr/docs/kubernetes-clusters).

## Depolama

Her deponun kalıcı birimleri diğerlerinden bağımsız fork'lanır ve bir fork değişmeyen veriyi kaynağıyla paylaşır; bu yüzden saniyeler içinde hazır olur. İki arka uç vardır:

- **Ceph.** Birimler Ceph blok imajlarıdır. Rediacc, Ceph havuzunu Kubernetes'in dışında sağlar ve her küme ile her fork yalıtım için kendi ad alanını alır. Ceph ayrıca düz Docker depolarını destekler.
- **Yerel.** Ceph olmadan her birim makinenin veri deposunda bulunur.

Veri deposu komutları için bkz. [Sunucu Başvurusu](/tr/docs/server-reference-storage).

## Dağıtım

| Dağıtım | Durum |
|---|---|
| k3s | Varsayılan, gömülü ve Rediacc tarafından kurulur. Paketlenmiş Traefik'i ve yük dengeleyicisi, Rediacc vekil sunucusu lehine devre dışıdır. |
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

Cloudflare token'ı ile tek bir joker sertifika ve tek bir DNS kaydı tüm kümeyi kapsar. Ad alanları ve fork'lar, üst deponun joker sertifikasını ve DNS kaydını devralır; bu yüzden fork URL'leri hemen canlıdır. Token olmadan her adres [kendi sertifikasını](/tr/docs/networking-tls) alır. Yönlendirici, `rediacc.*` değerleriyle açıklanmış servisleri, yani Docker etiketlerinin Kubernetes karşılığını keşfeder. Bkz. [Ağ İletişimi](/tr/docs/networking).

## Üçüncü taraf yazılım

Rediacc, aralarında k3s'in bulunduğu birkaç üçüncü taraf ikili dosyası ile gelir. Sürümlerini, lisanslarını ve kaynak URL'lerini yazdırın:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## İlgili sayfalar

- [Kubernetes](/tr/docs/kubernetes)
- [Kubernetes kümeleri](/tr/docs/kubernetes-clusters)
- [Mimari](/tr/docs/architecture)
