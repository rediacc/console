---
title: "Depo kaynak limitleri"
description: "Bir deponun belleğini, CPU'sunu, disk G/Ç'sini ve süreç sayısını sınırlayın ve ona bir RAM birimi verin."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: tr
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Depo kaynak limitleri

Bir depoda varsayılan olarak bellek, CPU veya G/Ç limiti yoktur; bu yüzden yoğun bir depo, ana makineden ve üzerindeki diğer her depodan kaynak alabilir. Bir limit depoyu bir bütün olarak sınırlar: konteynerlerini, Rediaccfile `up()` ve `down()` işlevlerini ve RAM birimini.

## Limit ayarlama

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Bayrak | Anlamı |
|---|---|
| `--memory-max` | Bellek üst sınırı (`10G`). Üst sınırda, deponun konteynerlerinden biri OOM ile öldürülür ve deponun dışındaki hiçbir şey öldürülmez |
| `--memory-high` | Üst sınırın altındaki kısma noktası; bunun üzerinde bellek daha sert geri alınır |
| `--cpu-max` | Çekirdek (`4`, `2.5`) veya yüzde (`250%`) cinsinden CPU üst sınırı |
| `--io-max` | Disk üst sınırı: `rbps=`, `wbps=` (saniyede bayt), `riops=`, `wiops=` (saniyede işlem) değerlerinin herhangi bir alt kümesi |
| `--pids-max` | Süreç üst sınırı |
| `--ram-volume` | RAM biriminin boyutu (aşağıya bakın) |
| `--clear-limits` | Her limiti ve RAM birimini kaldırır |
| `--force` | Deponun mevcut kullanımının altında bir bellek üst sınırına izin verir |

- `max` değeri tek bir limiti kaldırır; örneğin `--memory-max max` veya `--io-max wbps=max`.
- Bir değişiklik, yeniden başlatma olmadan çalışan depoya uygulanır.
- Üst sınıra ulaşıldığında yalnızca en büyük süreci tutan konteyner öldürülür. Diğer konteynerler ve diğer tüm depolar çalışmaya devam eder.
- `rdc machine status`, üst sınıra karşı bellek kullanımını, OOM ölümlerini ve RAM birimini gösterir ve bellek üst sınırı olmayan her depoyu adlandırır.

## Limitleri kim değiştirebilir

Deponun konteynerleri, Rediaccfile'ı ve terminal oturumları limitlerini ne okuyabilir ne değiştirebilir. Grand bir deponun limitlerini değiştiren bir yapay zekâ ajanı, bir yol izninde olduğu gibi `REDIACC_ALLOW_GRAND_REPO` gerektirir. Bir fork hiçbir şey gerektirmez.

Bir fork, üst deposunun limitlerini ve RAM birimini devralır; bu yüzden limitli bir deponun fork'u asla limitsiz çalışmaz.

## RAM birimi

`--ram-volume 8G`, depoya bağlama noktasının içinde `.ram` konumunda bir RAM diski verir. Konteynerler onun içindeki bir yolu, `./.ram/data:/var/lib/data` gibi herhangi bir depo yolu gibi bağlar.

Sayfaları bellek üst sınırına sayılır; bu yüzden üst sınır birim boyutunun en az 1 GB üzerinde kalmalıdır. `--memory-max 10G --ram-volume 8G` kabul edilir, `--memory-max 8G --ram-volume 8G` reddedilir.

| Olay | Nelerin kaybolduğu |
|---|---|
| `repo down --unmount`, planlı yeniden başlatma | `down()` işlevinin kaydetmediği her şey |
| Çökme, elektrik kaybı, plansız yeniden başlatma | Son `down()` işleminden bu yana her şey |
| Yedek veya fork | Birim imajın parçası değildir. Bir fork'un `up()` işlevi üst deponun son kaydından geri yükler |

Birim bağlıyken `up()` ve `down()`, `REDIACC_RAM_DIR` alır. Desen: `up()` içinde, kaydedilmiş veriyi `$REDIACC_RAM_DIR` içine yalnızca `$REDIACC_RAM_DIR/.restored` eksikse geri yükleyin, ardından bu işaretçiyi oluşturun. `down()` içinde servisleri durdurun, ardından veriyi depodaki kaydedilmiş bir dizine kopyalayın.

## Fork çıkışı

`--egress <policy>`, bir fork'un ağda nelere ulaşabileceğini belirler: `none`, `registry`, `open` veya virgülle ayrılmış bir ana makine listesi. `--egress-shells bound|exempt`, terminal ve VS Code kabuklarının bu politikayı izleyip izlemeyeceğini seçer.

## İlgili sayfalar

- [Depolar](/en/docs/repositories)
- [Depolama ve boyutlandırma](/en/docs/repositories-storage)
- [Servisler](/en/docs/services)
