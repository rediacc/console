---
title: "Çalışan Bir Kubernetes Kümesini Verisiyle Birlikte Fork'layın"
description: "Çalışan bir Kubernetes kümesinin tamamını verisiyle birlikte prova için kopyalayın ya da kısa bir geçişle başka bir makineye taşıyın. Ölçülen sayılar yazının içinde."
author: Rediacc
publishedDate: 2026-07-07T00:00:00.000Z
updatedDate: 2026-12-17
category: announcement
tags:
  - announcement
  - kubernetes
  - migration
  - disaster-recovery
featured: true
language: tr
audience: "Kubernetes üzerinde durum tutan uygulamalar çalıştıran ve gerçekçi test kopyalarına ya da kümeleri taşımanın bir yoluna ihtiyaç duyan platform ekipleri"
readerProblem: "Bir yükseltmeyi test etmek ya da bir kümeyi taşımak, onu yedeklerden yeniden kurmak demektir; bu saatler sürer ve yine de canlı veriyi kaçırır."
benefit: "Çalışan kümenin verisi dahil tam bir kopyası, tek düğümde yaklaşık 85 saniyede; bu sırada asıl küme hizmet vermeyi sürdürür."
proofSource:
  - packages/www/src/content/blog/en/fork-a-running-kubernetes-cluster.md
  - packages/www/src/content/docs/en/kubernetes.md
  - packages/www/src/content/docs/en/kubernetes-clusters.md
sourceHash: "a063893ce169022a"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> 2026-12-13 güncellemesi: sayılar güncel mimaride yeniden ölçüldü.

> **Özet.** Kubernetes üzerinde durum tutan uygulamalar çalıştıran platform ekipleri, test için canlı ortamın gerçekçi bir kopyasına nadiren sahip olur; bir kümeyi taşımak da çoğu zaman uzun bir durdurma ve geri yükleme anlamına gelir. Rediacc çalışan bir kümenin tamamını, verisi dahil, tek düğümde yaklaşık 85 saniyede fork'lar. Test laboratuvarımızda asıl küme, kopyalanırken 4943 sağlık kontrolünün 4941'ine yanıt verdi (%99,96).

## Sorun

Bir Kubernetes yükseltmesi, bir depolama değişikliği ya da riskli bir dağıtım, gerçek sistem üzerinde bir provayı hak eder. Pratikte prova, zamanla farklılaşmış bir staging kümesinde yapılır: farklı veri, farklı birimler, geçen çeyreğin yapılandırması. Yedeklerden birebir bir kopya kurmak saatler sürer ve kopya ayağa kalktığında çoktan eskimiş olur.

Bir kümeyi başka bir makineye ya da veri merkezine taşımak da aynı biçimdedir. Olağan yol yedek almak, durdurmak, başka bir yerde geri yüklemek ve geride bir şey kalmamış olmasını ummaktır.

## Ne değişir

- **Gerçek küme üzerinde prova.** Tek bir komut aynı uygulamalara, ayarlara ve birim verisine sahip ayrı bir küme oluşturur; asıl küme çalışmayı sürdürür.
- **Kısa ve ölçülmüş bir geçişle taşıma.** İş yükleri kısa bir süre durur ve verileriyle birlikte hedefte yeniden başlar.
- **Tek bir uygulamayla aynı model.** Bir Kubernetes uygulaması, küme içindeki bir ad alanıdır ve her depo gibi fork'lanır. Küme ad alanlarını barındırır; her ad alanı bir depodur.

Tek cümleyle: Rediacc kümenin düğüm disklerini ve tüm kalıcı birimlerini, kopyalayabildiği ya da taşıyabildiği tek bir bütün olarak tutar. Model [Kubernetes belgelerinde](/tr/docs/kubernetes) anlatılıyor.

## Nasıl görünür

```bash
# Clone an entire cluster, including its repos' data, into a new cluster
rdc cluster fork prod --to spare --tag staging

# Move an entire cluster, including its repos' data, to another machine or datacenter
rdc cluster migrate prod --to spare
```

Bu yeni bir Kubernetes değil. Rediacc ekip için k3s çalıştırır ya da kendi kubeconfig dosyasıyla mevcut bir kümeye bağlanır; manifestler değişmeden kalır. Ekibin kendi KVM sunucularında ya da özel VLAN'lı Linode gibi bulutlarda çalışır. Düğüm havuzları depolama ağırlıklı ve hesaplama ağırlıklı düğümleri ayrı tutar, böylece her taraf kendi başına ölçeklenir.

## Kanıt

KVM test laboratuvarımızda uçtan uca ölçüldü:

| İşlem | Sonuç | Ölçülen |
|---|---|---|
| Tüm kümenin fork'u, tek düğüm | Kendi kimliğine sahip ayrı bir küme; asıl küme hizmet vermeyi sürdürür | ~85 sn |
| Tüm kümenin fork'u, birden çok düğüm | Aynısı, düğümler arasında | 125 ila 161 sn |
| Fork sırasında asıl kümedeki sağlık kontrolleri | Yanıtlanan | 4943'te 4941 (%99,96) |
| Aynı Ceph depolamasındaki başka bir makineye küme taşıma | Orkestratörün saydığı kesinti süresi | 21,6 sn |
| Aynı taşıma, baştan sona sayıldığında | Kaynaktaki birimlerin serbest bırakılması dahil | 53 ila 56 sn |

Plan yaparken esas alınması gereken, uzun olan taşıma süresidir.

Velero ve Kasten K10 gibi yedekleme araçları bir kümeyi kopyalayıp başka bir yerde geri yükler; bu bir durdurma ve geri yüklemedir. Cluster API'nin `clusterctl move` komutu kümenin verisini değil, tanımını taşır. Ceph RBD yansıtma, birimleri felaket kurtarma için ikinci bir kümeye kopyalar; kümeyi taşımaz. Küme fork'u ise asıl kümeyi çalışır durumda tutar ve verisini de beraberinde getirir.

## Sınırlar

- **Taşımanın kesintisi vardır.** Geçiş sırasında iş yükleri hedefte yeniden başlar. Bu canlı taşıma değildir ve yukarıdaki kesinti gerçektir.
- **Kopyalar çökme tutarlıdır.** Bir fork ya da taşıma, elektrik kesintisinden sonraki durumun aynısını taşır. Veritabanları elektrik kesintisinden sonra nasıl toparlanıyorsa öyle toparlanır; bu yüzden temiz kapanma gerektiren bir uygulama önce durdurulmalı ya da yazmalarını diske boşaltmalıdır.
- **Laboratuvar sayıları laboratuvar sayılarıdır.** Başka donanım ve küme boyutları bunları değiştirir. Kimseye bir zaman aralığı vaat etmeden önce ekibin kendi donanımında ölçün.
- **Aynı depolamadaki taşımalar hızlı olan durumdur.** 21,6 sn değeri, aynı Ceph depolamasını paylaşan makineler arasındaki bir taşıma içindir.

## Sonraki adım

Tam anlatım [Kubernetes belgelerinde](/tr/docs/kubernetes) yer alıyor. Zaten Rediacc kullanan ekipler CLI'yı güncelleyip bir ad alanı fork'uyla başlayabilir.
