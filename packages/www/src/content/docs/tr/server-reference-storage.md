---
title: "Sunucu Başvurusu: Depolama"
description: "Bir sunucudaki veri deposu arka uçları: yerel BTRFS veya Ceph RBD, her birinde fork'ların nasıl çalıştığı ve küme düğümleri için renet kube."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: tr
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Sunucu Başvurusu: Depolama

Bir veri deposu, bir makinenin depolarını tutar. Ya yerel olarak makinenin diskindeki, varsayılan olan bir BTRFS dosya sistemidir ya da bir RBD imajı aracılığıyla harici bir Ceph kümesi tarafından desteklenir. Arka uç, veri deposu başlatılırken seçilir. Depo komutları ikisinde de aynı davranır. Komutlara genel bakış için bkz. [Sunucu Başvurusu: komutlar](/en/docs/server-reference-commands).

## Veri deposunu başlatma

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Fork'ların nasıl farklılaştığı

- **Yerel:** fork, depo imajının bir BTRFS reflink'idir.
- **Ceph:** fork, korunan ve klonlanan bir RBD anlık görüntüsüdür. Veri deposu düzeyinde `renet datastore fork --parent {image} --tag {tag}` ile bir tane oluşturun.

İkisi de copy-on-write'tır ve veri boyutundan bağımsız olarak sabit zamanlıdır. Model için bkz. [Mimari](/en/docs/architecture).

Ceph arka ucunda imaj başına şifreleme katmanı yoktur; bu yüzden düğüm belleği Ceph daemon ayarını izler. İkinci bir istemci, aynı imajı yerel bir copy-on-write bindirmesiyle salt okunur eşleyebilir; bu, çoğunlukla okuma yapan ölçek genişletmeye uygundur.

## openSUSE Leap üzerinde Ceph paketleri

openSUSE Leap 16.0 üzerinde `renet ceph install`, üst akış OBS deposundan sabitlenmiş bir `ceph-common` ve `cephadm` derlemesi kurar. OBS yalnızca en son derlemesini tutar; bu yüzden sabitlenen, OBS yeniden derlediğinde kaybolur. Bir kopyadan kurmak için `/etc/rediacc/ceph-zypper-mirror` dosyasının ilk satırına bir URL koyun:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

İmza denetimleri açık kaldığı için ayna OBS deposunu değiştirilmeden sunmalıdır. Yeniden imzalanmış bir depo reddedilir. `REDIACC_CEPH_ZYPPER_MIRROR` ortam değişkeni dosyayı geçersiz kılar ve geçersiz bir değer bir günlük satırıyla yok sayılır.

## Küme düğümleri

Bir küme düğümünde `renet kube`, `renet compose` karşılığıdır. `KUBECONFIG` ayarlar ve bir Rediaccfile'ın `up()` işlevinden bildirimleri veya Helm şemalarını uygular:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Kullanıcı iş akışı [Kubernetes](/en/docs/kubernetes) sayfasındadır ve `rdc cluster` ile depo komutlarıyla yürütülür.

## İlgili sayfalar

- [Sunucu Başvurusu](/en/docs/server-reference)
- [Kubernetes platformu](/en/docs/kubernetes-platform)
- [Makine Kurulumu](/en/docs/setup)
