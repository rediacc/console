---
title: Desteklenen Sistemler ve Kontrol Noktası Limitleri
description: Desteklenen işletim sistemleri, çekirdek gereksinimleri ve kontrol noktası ile geri yüklemenin kısıtları.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: tr
sourceHash: "625953f7f6fd8c99"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Desteklenen Sistemler ve Kontrol Noktası Limitleri

Uzak makineler, aşağıdaki CI'da test edilmiş sistemlerden birini ve **6.1 veya daha yeni** bir çekirdeği çalıştırmalıdır. Kurulum, daha eski çekirdekleri net bir hatayla reddeder. Liste [Gereksinimler](/en/docs/requirements) ile eşleşir.

## Desteklenen işletim sistemleri

| İşletim sistemi | En düşük sürüm | Varsayılan çekirdek |
|---|---|---|
| Ubuntu | 24.04 LTS (önerilir) | 6.8 |
| Debian | 13 (Trixie); 12 de çalışır | 6.12 (Debian 12'de 6.1) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Çekirdek 6.1, büyük veri depoları için önemli olan BTRFS iyileştirmeleri getirir ve depoları ayıran ağ yalıtımı için gereklidir. Rocky Linux 10 ve RHEL 10, kendi çekirdekleri `btrfs` modülü olmadan geldiği için desteklenmez. Oracle Linux 10, Unbreakable Enterprise Kernel'i onu koruduğu için çalışır.

Beş sistemin hepsi BTRFS, cgroups v2 ve eBPF cgroup kancaları sağlar. Landlock gereklidir: sandbox denetimi kullanılabilir olduğunu bildirmediğinde Rediacc depo anahtarı kabuklarını ve aktarımları reddeder. Dört sistem Landlock'u varsayılan olarak etkinleştirir. Oracle Linux 10'da bunun önyükleme `lsm=` listesine eklenmesi gerekir. Bkz. [Gereksinimler](/en/docs/requirements).

## Kontrol noktası ve geri yükleme limitleri

CRIU ile canlı taşımanın şu kısıtları vardır:

- **İsteğe bağlı.** Yalnızca `rediacc.checkpoint=true` etiketli konteynerler kontrol noktasına alınır. Veritabanları ve durumsuz servisler geri yüklemede sıfırdan başlar.
- **Çekirdek.** Her iki makinede de Linux 6.1 veya daha yenisi.
- **Ana makine ağı.** Özel ağ yapılandırmalarındaki konteynerler kontrol noktasına alınamaz.
- **Bellek.** Kontrol noktası, sürecin yerleşik belleği kadar büyüktür. 4 GB önbelleğe alan bir süreç 4 GB'lık bir kontrol noktası üretir.
- **TCP bağlantıları.** Etkin bağlantılar korunmaz. Geri yüklenen süreç kapalı soketler görür ve yeniden bağlanmalıdır.
- **Aynı makinede canlı fork.** `rdc repo fork <name> --tag <tag> --checkpoint` ve ardından `rdc repo up`, üst depo çalışırken çalışır. Geri yüklenen süreçler üst deponun adreslerinden fork'un kendi adreslerine yönlendirilir ve geri yüklenen bir TCP bağlantısının ilk yeniden kullanımı yine de başarısız olur.

## İlgili sayfalar

- [Gereksinimler](/en/docs/requirements)
- [Sınırlar ve Kotalar](/en/docs/limits)
