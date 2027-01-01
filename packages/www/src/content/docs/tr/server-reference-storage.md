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
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Sunucu Başvurusu: Depolama

Bir veri deposu, bir makinenin depolarını tutar. Ya yerel olarak makinenin kendi diskindedir (varsayılan budur) ya da harici bir Ceph kümesi tarafından desteklenir. Arka uç, veri deposu oluşturulurken seçilir. Depo komutları ikisinde de aynı davranır. Komutlara genel bakış için bkz. [Sunucu Başvurusu: komutlar](/tr/docs/server-reference-commands).

## Veri deposunu başlatma

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Seçenekler ile taşıma ve emekliye ayırma komutları [Makine Kurulumu: veri deposu](/tr/docs/setup-datastore) sayfasındadır.

## Fork'ların nasıl farklılaştığı

- **Yerel:** her depo `rdc repo fork` ile kendi başına fork edilir.
- **Ceph:** depolar aynı şekilde fork edilir; ayrıca bütün bir veri deposu `rdc datastore fork {datastore} --tag {tag}` ile tek seferde fork edilebilir.

İkisinde de fork, değişmeyen veriyi kaynağıyla paylaşır; bu yüzden boyutu ne olursa olsun saniyeler içinde hazır olur ve yalnızca değiştikçe ek disk alanı kullanır. Model için bkz. [Mimari](/tr/docs/architecture).

Her iki arka uçta da her depo kendi anahtarıyla şifrelenir. Altlarındaki Ceph birimi ikinci kez şifrelenmez. Ceph arka ucunda düğüm belleği Ceph kümesinin kendi ayarlarını izler. İkinci bir makine aynı veri deposunu salt okunur olarak bağlayabilir; bu, çoğunlukla okuma yapan ölçek genişletmeye uygundur.

## openSUSE Leap üzerinde Ceph paketleri

openSUSE Leap 16.0 üzerinde Rediacc, üst akış OBS deposundan sabitlenmiş bir `ceph-common` ve `cephadm` derlemesi kurar. OBS yalnızca en son derlemesini tutar; bu yüzden sabitlenen, OBS yeniden derlediğinde kaybolur. Bir kopyadan kurmak için `/etc/rediacc/ceph-zypper-mirror` dosyasının ilk satırına bir URL koyun:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

İmza denetimleri açık kaldığı için ayna OBS deposunu değiştirilmeden sunmalıdır. Yeniden imzalanmış bir depo reddedilir. `REDIACC_CEPH_ZYPPER_MIRROR` ortam değişkeni dosyayı geçersiz kılar ve geçersiz bir değer bir günlük satırıyla yok sayılır.

## Küme düğümleri

Bir küme düğümünde hiçbir şey yazmak gerekmez. `rdc repo up`, deponun `manifests/` klasöründeki dosyaları deponun ad alanına uygular. `kubectl` kullanmak için onu iş istasyonunda kümenin kubeconfig dosyasıyla çalıştırın:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Kullanıcı iş akışı [Kubernetes](/tr/docs/kubernetes) sayfasındadır ve `rdc cluster` ile depo komutlarıyla yürütülür.

## İlgili sayfalar

- [Sunucu Başvurusu](/tr/docs/server-reference)
- [Kubernetes platformu](/tr/docs/kubernetes-platform)
- [Makine Kurulumu](/tr/docs/setup)
