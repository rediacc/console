---
title: "Çalışan Bir Kubernetes Kümesini 46 Saniyede Fork'layın"
description: "Rediacc artık çalışan bir Kubernetes kümesini verisiyle birlikte fork'layabiliyor veya başka bir makineye ya da veri merkezine kısa bir geçişle taşıyabiliyor. Ölçülen sayılar yazının içinde."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
category: announcement
tags:
  - announcement
  - kubernetes
  - ceph
  - k3s
featured: true
language: tr
sourceHash: "938672617cc75eef"
sourceCommit: c8a8908f7412252e302fe5280980c35d5cae82da
translatedFrom: en
---

> **Özet.** Rediacc artık çalışan bir Kubernetes kümesinin tamamını, verisi dahil, fork'layabilir veya başka bir makineye ya da veri merkezine taşıyabilir. KVM test laboratuvarımızda 2 düğümlü bir kümenin fork'u yaklaşık 46 saniye sürdü. Makineler arası bir taşımada geçiş süresi yaklaşık 16 saniyeydi. Bu sıfır kesinti değildir ve biz de öyle adlandırmayacağız. Kısa ve ölçülmüş bir geçiştir. Bunu başka kimse sunmuyor.

## Şimdiye kadarki tek dosya hikâyesi

Rediacc'in hep tek bir temel hüneri oldu. Tüm sisteminiz tek bir dosyada yaşar: uygulamalar, veritabanları ve ayarlar bir arada. Dosyayı kopyalarsınız, ikinci bir sisteminiz olur. Dosyayı taşırsınız, sistem de onunla taşınır.

Bugüne kadar bu hikâye tek bir makinede bitiyordu. Depo, tek bir sunucudaki Docker dağıtımıydı. İsterseniz dikey taşınabilirlik diyelim.

## Neler çıktı

Bugün aynı hikâye bir kat yukarıda çalışıyor. Rediacc artık bir kümeyi dosyalar kümesi olarak tutabiliyor: düğüm imajları ve her kalıcı birim. Yani çalışan kümenin tamamı, tek bir deponun her zaman olduğu gibi, fork'lanabilir veya taşınabilir.

Kafamızdaki model değişmiyor. Bir Kubernetes uygulaması, kümenin içindeki bir ad alanından ibarettir. Onu da her depo gibi fork'larsınız. Küme kaptır, ad alanı depodur.

## Öne çıkan: tüm kümeyi fork'lamak veya taşımak

```bash
# Tüm bir kümeyi, depolarının verisiyle birlikte yeni bir kümeye klonla
rdc cluster fork prod --to spare --tag staging

# Tüm bir kümeyi, depolarının verisiyle birlikte başka bir makineye veya veri merkezine taşı
rdc cluster migrate prod --to spare
```

KVM test laboratuvarında baştan sona ölçülen dürüst sayılar:

| İşlem | Ne yapar | Ölçülen |
|---|---|---|
| Ad alanı fork'u | Bir deponun ad alanını ve PV'lerini yerinde klonlar | ~1 ila 5 sn |
| Tek imaj RBD fork'u | Ceph tabanlı tek bir PV'nin copy-on-write klonu | ~5 sn |
| 2 düğümlü tüm küme fork'u | Boşaltma, kontrol düzlemi ve ajan için reflink, kimliği yeni IP'lere göre yeniden yazma, üst küme dokunulmadan kalır | ~46 sn |
| Makineler arası küme taşıma | Sıcak ön kopyalama ve durdur-yeniden başlat geçişi | ~16 sn geçiş |

Fork, üst kümeyi çalışır ve dokunulmamış bırakır. Taşıma, küme hizmet vermeye devam ederken önceden kopyalar, sonra durdurur, son farkı gönderir ve hedefte yeniden başlatır. Geçiş, işte o 16 saniyedir.

## Bunu neden başkası sunmuyor

İddiayı ortaya atmadan önce kontrol ettik.

- Velero ve Kasten K10 bir kümeyi yedekler ve başka bir yerde geri yükler. Bu durdurup geri yüklemedir. İyi araçlar, ama farklı bir iş.
- Cluster API'nin `clusterctl move` komutu kümenin tanımını taşır. Şekil taşınır, veri taşınmaz.
- Ceph RBD yansıtma, birimleri ikinci bir kümeye asenkron olarak kopyalar. Verinin felaket kurtarmasıdır, kümenin taşınması değil.

Hiçbiri çalışan bir kümeyi verisiyle fork'lamaz. Bu sürümün kapattığı boşluk tam olarak budur.

## Kubernetes'iniz sizde kalsın

Bu yeni bir Kubernetes değil. Rediacc sizin için k3s çalıştırır ya da kendi kubeconfig'inizle elinizdeki bir kümeye bağlanır. Birimler ceph-csi RBD üzerinde çalışır. Manifestleriniz sizin kalır.

Sağlama, sağlayıcıdan bağımsızdır. Kendi KVM sunucularınızda ya da özel VLAN'lı Linode gibi bulutlarda çalışır. Düğüm havuzları, disk ağırlıklı Ceph düğümlerini işlemci ağırlıklı Kubernetes düğümlerinden ayırır; böylece her taraf kendi koşullarında ölçeklenir.

## Kısıtlar, açıkça

Kayda geçmesini istediğimiz üç şey var.

Taşıma geçişi sırasında iş yükleri hedefte yeniden başlar. Bu canlı taşıma değildir ve öyle satmıyoruz.

Varsayılan tutarlılık çökme tutarlılığıdır: elektrik kesintisiyle aynı anlambilim. İş yükünün dosya sistemleri kopyalama sırasında dondurulursa uygulama tutarlı kopyalar da mümkündür.

Yukarıdaki sayılar KVM test laboratuvarımızdaki 2 düğümlü bir kümeden geliyor. Sizin donanımınız ve küme boyutunuz bunları değiştirir. Kopyalar copy-on-write olduğu için hikâyenin şekli korunur, ama kendi ekibinize bir söz vermeden önce kendi donanımınızda ölçün.

## Deneyin

Nesne modeli ve depolama düzeni dahil tam anlatım [Kubernetes belgelerinde](/tr/docs/kubernetes) yer alıyor. Zaten Rediacc kullanıyorsanız CLI'yı güncelleyin ve bir ad alanı fork'uyla başlayın. Birkaç saniye sürer ve en üst katmana kadar aynı mantıktır.
