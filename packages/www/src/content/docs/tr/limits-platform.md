---
title: Desteklenen Sistemler ve Kontrol Noktası Limitleri
description: "Desteklenen işletim sistemleri ve çekirdek gereksinimleri."
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: tr
sourceHash: "3d91bf5fb2f17272"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Desteklenen Sistemler ve Kontrol Noktası Limitleri

Uzak makineler, aşağıdaki CI'da test edilmiş sistemlerden birini ve **6.1 veya daha yeni** bir çekirdeği çalıştırmalıdır. Kurulum, daha eski çekirdekleri net bir hatayla reddeder. Liste [Gereksinimler](/tr/docs/requirements) ile eşleşir.

## Desteklenen işletim sistemleri

| İşletim sistemi | En düşük sürüm | Varsayılan çekirdek |
|---|---|---|
| Ubuntu | 24.04 LTS (önerilir) | 6.8 |
| Debian | 13 (Trixie) | 6.12 |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Çekirdek 6.1, büyük veri depoları için önemli olan depolama iyileştirmeleri getirir ve depoları ayıran ağ yalıtımı için gereklidir. Rocky Linux 10 ve RHEL 10, kendi çekirdekleri Rediacc'ın ihtiyaç duyduğu bir depolama modülü olmadan geldiği için desteklenmez. Oracle Linux 10, Unbreakable Enterprise Kernel'i bu modülü içerdiği için çalışır.

Beş sistemin hepsi, cgroups v2 dahil Rediacc'ın ihtiyaç duyduğu çekirdek özelliklerini sağlar. Landlock gereklidir: sandbox denetimi kullanılabilir olduğunu bildirmediğinde Rediacc depo anahtarı kabuklarını ve aktarımları reddeder. Dört sistem Landlock'u varsayılan olarak etkinleştirir. Oracle Linux 10'da bunun önyükleme `lsm=` listesine eklenmesi gerekir. Bkz. [Gereksinimler](/tr/docs/requirements).

## Kontrol noktası ve geri yükleme limitleri

`--checkpoint` bu sürümde kabul edilmiyor. Uygulama kendi diskinden başlar. Seçeneğin şimdiye kadar neler gerektirdiği [Canlı Taşıma Kuralları](/tr/docs/rules-of-rediacc-criu) sayfasında anlatılıyor.

## İlgili sayfalar

- [Gereksinimler](/tr/docs/requirements)
- [Sınırlar ve Kotalar](/tr/docs/limits)
