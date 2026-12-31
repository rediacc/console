---
title: "Kubernetes"
description: "Kubernetes'i Docker ile aynı depo modeliyle çalıştırın: bir depo bir ad alanıdır ve çalışan bir küme verisiyle birlikte fork'lanabilir veya taşınabilir."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: tr
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes kümeleri Docker depolarıyla aynı modeli izler. Küme adlandırılmış bir makine kümesidir, depo onun içindeki bir ad alanıdır ve fork'lar veriyi anında kopyalar. Çalışan bir küme, verisi dahil, kısa bir geçişle fork'lanabilir veya aynı Ceph depolamasındaki başka bir makineye taşınabilir. İş yükleri hedefte yeniden başlar; bu yüzden bu ölçülmüş bir geçiştir, kesintisiz değildir. Başka bir Ceph depolamasındaki bir kümeye taşıma deneyseldir: komut bunu destekler, ancak baştan sona çalıştığı kanıtlanmamıştır.

Küme, Rediacc tarafından kurulan ve yönetilen [k3s](https://k3s.io/) çalıştırır.

## Kavramlar

| Kavram | Docker deposu | Kubernetes deposu |
|---|---|---|
| Çalışma ortamı | Yalıtılmış Docker daemon'u | Bir kümedeki ad alanı |
| Ortam değişkeni | `DOCKER_HOST` | `KUBECONFIG` |
| Dağıtımı yapan | Rediaccfile içindeki `renet compose` | `manifests/` içindeki dosyalar, `rdc repo up` tarafından uygulanır |
| Fork | Deponun kopyası | Ad alanının ve birimlerinin kopyası |
| Tüm yerin kopyası | Uygulanmaz | `rdc cluster fork`, `rdc cluster migrate` |

Küme düğümleri `<cluster>-<pool>-<n>` adlı sıradan makineler olarak kaydedilir. Durum ve terminal komutları bunlar üzerinde değişmeden çalışır. Bir depolama alanına yedekleme yalnızca Docker depolarını kapsar: kümedeki depolar dahil değildir.

## Kümede depo oluşturma

Deponun evi çalışma ortamına karar verir. Tür bayrağı yoktur.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Çoğu depo komutu bir Kubernetes deposunu kabul eder ve yerleşimini kendisi çözer: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` ve diğerleri. `kubectl`'i doğrudan kullanmak için:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Bir kümeye dağıtım

`rdc repo up`, deponun `manifests/` klasöründeki her dosyayı deponun ad alanına uygular, ardından Rediaccfile'ın `up()` işlevini çalıştırır. Alt klasörler okunmaz. Rediaccfile'ın bildirimler için bir komuta ihtiyacı yoktur:

```bash
up() { :; }
down() { :; }
```

Her iki işlevde de `KUBECONFIG` ayarlanır, `DOCKER_HOST` ayarlanmaz. `renet compose` içeren bir Rediaccfile bir kümede reddedilir; bu yüzden tek bir Rediaccfile hem bir makineye hem de bir kümeye hizmet edemez. Rediacc bir compose dosyasını bildirimlere dönüştürmez.

## Depoyu fork'lama

```bash
rdc repo fork orders --tag joseph
```

Bu, aynı kümede `orders-joseph` ad alanını oluşturur, her birimi kopyalar ve iş yüklerini dağıtır. Cloudflare token'ı varsa fork URL'si, üst deponun joker sertifikası altında hemen canlıdır. Fork'lar her zaman veriyi kopyalar ve veri boyutu ne olursa olsun saniyeler sürer. URL'ler için bkz. [Ağ İletişimi](/tr/docs/networking).

## Tüm kümeyi fork'lama veya taşıma

Tüm küme işlemleri, tüm depolarıyla birlikte yerin tamamı üzerinde çalışır:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopya, bir güç döngüsü gibi çökme tutarlıdır. Varsayılan olarak bir küme fork'u yazmaları geçici bir bindirmede tutar (`--writes local`). Kalıcı bir klon için `--writes ceph` verin. İki küme tek bir ana makineyi paylaşamayacağından bir fork'un hedefi farklı bir küme olmalıdır.

## İlgili sayfalar

- [Kubernetes kümeleri](/tr/docs/kubernetes-clusters): tanımlama, sağlama, ölçekleme ve anlık görüntü alma
- [Kubernetes platformu](/tr/docs/kubernetes-platform): depolama, dağıtım, kayıt defteri ve URL'ler
- [Ağ İletişimi](/tr/docs/networking)
- [Mimari](/tr/docs/architecture)
