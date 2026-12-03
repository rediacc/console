---
title: Sınırlar ve Kotalar
description: >-
  Rediacc depoları, servisleri, ağ iletişimi ve depolama için geçerli olan
  limitler, üst sınırlar ve kotalar başvurusu.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: tr
sourceHash: "4a1b5b7646a2f200"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Sınırlar ve Kotalar

Bu sayfa, bir dağıtımı şekillendiren limitleri toplar. Üçü kesindir ve donanımla birlikte değişmez: depo başına 61 servis, en az Linux 6.1 çekirdeği ve alan adı başına sertifikalar için Let's Encrypt üst sınırı. Geri kalan her şey esnektir ve makineyle birlikte büyür. Plana bağlı sayılar (depo boyutu, kullanıcılar, depolar, barındırılan yedek depolama) [fiyatlandırma sayfasındadır](/en/pricing).

## Depo başına servisler

Bir depo aynı anda en fazla **61 servis** çalıştırır. Her servis kendi özel IP adresini alır ve bir deponun adres bloğu 61 yuva tutar. Üst sınıra ulaşmak genellikle bir mimari sorununa işaret eder: yan araçları ve izleme ajanlarını ayrı bir depoya taşıyın veya bağımsız süreç sayısını azaltın.

## Depolar ve fork'lar

Makine başına depo sayısı için kesin bir üst sınır yoktur. Disk, RAM ve CPU belirler:

| Kaynak | Etki |
|---|---|
| Disk | Her depo şifreli bir disk imajıdır ve tüm imajlar veri deposu havuzuna sığmalıdır |
| RAM | Çalışan her depo kendi Docker daemon'unu ve konteynerlerini başlatır |
| CPU | Paralel başlatma, yedekleme ve fork işlemleri geçici yük ekler |

32 GB RAM ve 500 GB depolamalı makineler yaygın olarak 100 veya daha fazla depo çalıştırır. Fork'larda da sınır yoktur. Fork, kendi depolaması, adresleri ve Docker daemon'u olan bir copy-on-write klondur ve diski yalnızca oluşturulduktan sonra yazılan veriler için kullanır.

## Veri deposu ve depo boyutu

Veri deposu, makine kurulumunda oluşturulan sabit boyutlu bir havuzdur. Kendiliğinden asla büyümez.

- Önerilen asgari değer 50 GB'tır ve üst sınır disktir.
- Tüm depoların bağlantısını kestikten sonra havuzu `rdc datastore resize` ile yeniden boyutlandırın.
- Havuz BTRFS kullanır ve **Linux çekirdeği 6.1 veya daha yenisini** gerektirir.

Her deponun oluşturulurken ayarlanan, varsayılan olarak 10 GB olan bir en büyük boyutu vardır. Elle `rdc repo resize` ile değiştirin ya da makinenin onu açıkça belirtilen bir tavana kadar çevrimiçi büyütmesi için [otomatik bir boyut politikası](/en/docs/repositories-storage#automatic-size-policy) ayarlayın. Yalnızca depolar kendiliğinden büyür, havuz asla büyümez. Seyrek imajlar yalnızca yazılanı kaplar ve [`repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim) boşalan alanı havuza geri verir. Kotalar toplamda havuzdan fazla olabilir; bu yüzden [depolama sağlığı raporunu](/en/docs/monitoring#storage-health) izleyin.

## CLI

| Limit | Değer |
|---|---|
| Makine başına eşzamanlı `rdc` komutları | Sınırsız; her biri kendi SSH bağlantısını açar |
| Paralel depo başlatmaları (`repo up --all`) | Varsayılan 3, `--concurrency` ile ayarlanır |
| `rdc` oturum süresi | Zaman aşımı yok |

## İlgili sayfalar

- [Bağlantı noktaları, rotalar ve sertifikalar](/en/docs/limits-networking)
- [Yedek limitleri ve kotası](/en/docs/limits-backups)
- [Desteklenen sistemler ve kontrol noktası limitleri](/en/docs/limits-platform)
- [Gereksinimler](/en/docs/requirements)
