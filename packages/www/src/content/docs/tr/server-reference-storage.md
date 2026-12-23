---
title: "Sunucu Başvurusu: Depolama"
description: "Bir sunucudaki veri deposu arka uçları: yerel disk veya Ceph, her birinde fork'ların maliyeti ve küme düğümleri için dağıtım komutu."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: tr
sourceHash: "3ed9b29927eeda57"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Sunucu Başvurusu: Depolama

Bir veri deposu, bir makinenin depolarını tutar. Ya yerel olarak makinenin kendi diskindedir (varsayılan budur) ya da harici bir Ceph kümesi tarafından desteklenir. Arka uç, veri deposu oluşturulurken seçilir. Depo komutları ikisinde de aynı davranır. Komutlara genel bakış için bkz. [Sunucu Başvurusu: komutlar](/en/docs/server-reference-commands).

## Veri deposunu başlatma

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Seçenekler ile taşıma ve emekliye ayırma komutları [Makine Kurulumu: veri deposu](/en/docs/setup-datastore) sayfasındadır.

## Fork'ların nasıl farklılaştığı

- **Yerel:** her depo `rdc repo fork` ile kendi başına fork edilir.
- **Ceph:** depolar aynı şekilde fork edilir; ayrıca bütün bir veri deposu `rdc datastore fork {datastore} --tag {tag}` ile tek seferde fork edilebilir.

İkisinde de fork, değişmeyen veriyi kaynağıyla paylaşır; bu yüzden boyutu ne olursa olsun saniyeler içinde hazır olur ve yalnızca değiştikçe ek disk alanı kullanır. Model için bkz. [Mimari](/en/docs/architecture).

Her iki arka uçta da her depo kendi anahtarıyla şifrelenir. Altlarındaki Ceph birimi ikinci kez şifrelenmez. Ceph arka ucunda düğüm belleği Ceph kümesinin kendi ayarlarını izler. İkinci bir makine aynı veri deposunu salt okunur olarak bağlayabilir; bu, çoğunlukla okuma yapan ölçek genişletmeye uygundur.

## openSUSE Leap üzerinde Ceph paketleri

openSUSE Leap 16.0 üzerinde Rediacc, üst akış OBS deposundan sabitlenmiş bir `ceph-common` ve `cephadm` derlemesi kurar. OBS yalnızca en son derlemesini tutar; bu yüzden sabitlenen, OBS yeniden derlediğinde kaybolur. Bir kopyadan kurmak için `/etc/rediacc/ceph-zypper-mirror` dosyasının ilk satırına bir URL koyun:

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
