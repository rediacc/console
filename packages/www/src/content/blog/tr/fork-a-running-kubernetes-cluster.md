---
title: "Çalışan Bir Kubernetes Kümesini Verisiyle Birlikte Fork'layın"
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
sourceHash: "5c93cc464bff1b4e"
sourceCommit: 93783ca630fde28333ebf98e04f8cd52136233ce
translatedFrom: en
---

> 2026-12-13 güncellemesi: sayılar güncel mimaride yeniden ölçüldü.

> **Özet.** Rediacc artık çalışan bir Kubernetes kümesinin tamamını, verisi dahil, fork'layabilir veya başka bir makineye ya da veri merkezine taşıyabilir. KVM test laboratuvarımızda bir küme fork'u tek düğümde yaklaşık 85 saniye, birden çok düğümde 125 ila 161 saniye sürdü ve üst küme hizmet vermeyi sürdürdü: 4943 sağlık örneğinin 4941'i yanıt verdi (%99,96). Aynı Ceph içindeki bir taşımada geçiş süresi 21,6 saniyeydi, uçtan uca sayıldığında ise 53 ila 56 saniye. Bu sıfır kesinti değildir ve biz de öyle adlandırmayacağız. Kısa ve ölçülmüş bir geçiştir. Bunu başka kimse sunmuyor.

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
| Ceph grup anlık görüntüsü | Kümenin birimlerinin copy-on-write anlık görüntüsü, üst küme hizmet vermeye devam eder | 1,2 ila 8,7 sn |
| Veri deposu fork'u | Bir veri deposunun copy-on-write klonu | 0,3 ila 10,5 sn |
| Tüm küme fork'u | Grup anlık görüntüsü, fork için yeni kimlik, üst küme dokunulmadan kalır | tek düğümde ~85 sn, çok düğümde 125 ila 161 sn |
| Aynı Ceph içinde küme taşıma | Hiç bayt kopyalamadan çitlenmiş yeniden eşleme, ardından hedefte yeniden başlatma | 21,6 sn geçiş, uçtan uca 53 ila 56 sn |

Fork, üst kümeyi çalışır ve dokunulmamış bırakır. Taşıma, küme hizmet vermeye devam ederken önceden kopyalar, sonra durdurur, son farkı gönderir ve hedefte yeniden başlatır. Aynı Ceph üzerinde geçiş süresi, orkestratörün saydığı biçimde 21,6 saniye ölçüldü; düğüm tarafındaki birimlerin geri sökülmesi de pencereye dahil edildiğinde 53 ila 56 saniye. Plan yaparken dürüst olan, uzun olan rakamdır.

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

Yukarıdaki sayılar KVM test laboratuvarımızdan geliyor. Başka donanım ve küme boyutları bunları değiştirir. Kopyalar copy-on-write olduğu için hikâyenin şekli korunur, ama her ekip bir söz vermeden önce kendi donanımında ölçmeli.

## Deneyin

Nesne modeli ve depolama düzeni dahil tam anlatım [Kubernetes belgelerinde](/tr/docs/kubernetes) yer alıyor. Zaten Rediacc kullanan ekipler CLI'yı güncelleyip bir ad alanı fork'uyla başlayabilir. En üst katmana kadar aynı mantıktır.
